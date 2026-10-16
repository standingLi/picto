import LibRaw from 'libraw-wasm'
import { cameraFromLibRaw } from './cameraInfo'
import type { DecodedImage, LoadProgress } from '../types/edits'

type LumaStats = { p50: number; p70: number; p99: number }

/** Hard limits on the single baseline gain (stops ≈ log2(gain)). */
const MIN_GAIN = 1 / 2 ** 1.5 // −1.5 EV
const MAX_GAIN = 2 ** 2.5 // +2.5 EV
/** Don’t force midtones brighter than this when matching a dark preview. */
const MATCH_EPS = 1.02

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))
  return sorted[idx] ?? 0
}

function sampleRgbaLuma(rgba: Float32Array, maxSamples = 24_000): LumaStats {
  const n = rgba.length / 4
  const step = Math.max(1, Math.floor(n / maxSamples))
  const samples: number[] = []
  for (let i = 0; i < n; i += step) {
    const o = i * 4
    samples.push(0.2126 * rgba[o] + 0.7152 * rgba[o + 1] + 0.0722 * rgba[o + 2])
  }
  samples.sort((a, b) => a - b)
  return {
    p50: percentile(samples, 0.5),
    p70: percentile(samples, 0.7),
    p99: percentile(samples, 0.99),
  }
}

function sampleGrayLuma(gray: Float32Array, maxSamples = 24_000): LumaStats {
  const n = gray.length
  const step = Math.max(1, Math.floor(n / maxSamples))
  const samples: number[] = []
  for (let i = 0; i < n; i += step) samples.push(gray[i])
  samples.sort((a, b) => a - b)
  return {
    p50: percentile(samples, 0.5),
    p70: percentile(samples, 0.7),
    p99: percentile(samples, 0.99),
  }
}

function midAnchor(s: LumaStats): number {
  // Bias slightly toward upper-mids — closer to how “default” previews feel
  return 0.55 * s.p50 + 0.45 * s.p70
}

function applyGain(rgba: Float32Array, gain: number): void {
  if (Math.abs(gain - 1) < 1e-4) return
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] *= gain
    rgba[i + 1] *= gain
    rgba[i + 2] *= gain
  }
}

/**
 * One gain so demosaiced RAW midtones match the embedded camera/JPEG preview.
 *
 * Do **not** cap to the JPEG’s highlight envelope — that SDR preview is already
 * crushed to ≤1. Allow recovered highlights to sit above 1.0; the display map
 * clips them to paper white.
 */
function matchGainToPreview(raw: LumaStats, preview: LumaStats): number {
  const rawMid = midAnchor(raw)
  const prevMid = midAnchor(preview)
  if (!(rawMid > 1e-5) || !(prevMid > 1e-5)) return 1

  const gain = prevMid / rawMid
  return Math.min(MAX_GAIN, Math.max(MIN_GAIN, gain))
}

async function lumaFromJpegBytes(bytes: Uint8Array): Promise<LumaStats | null> {
  // Copy — LibRaw may transfer/detach the underlying buffer
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: 'image/jpeg' })
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(blob)
  } catch {
    return null
  }
  try {
    const w = bitmap.width
    const h = bitmap.height
    if (w < 8 || h < 8) return null
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    const { data } = ctx.getImageData(0, 0, w, h)
    const gray = new Float32Array(w * h)
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
    }
    return sampleGrayLuma(gray)
  } finally {
    bitmap.close()
  }
}

function lumaFromBitmapThumb(
  data: Uint8Array,
  width: number,
  height: number,
): LumaStats | null {
  if (width < 8 || height < 8) return null
  const px = width * height
  // LibRaw bitmap thumbs are typically 3-channel RGB
  if (data.length < px * 3) return null
  const gray = new Float32Array(px)
  const stride = data.length >= px * 4 ? 4 : 3
  for (let i = 0, p = 0; p < px; i += stride, p++) {
    gray[p] = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
  }
  return sampleGrayLuma(gray)
}

async function previewLumaFromLibRaw(raw: LibRaw): Promise<LumaStats | null> {
  try {
    const thumb = await raw.thumbnailData()
    if (!thumb?.data?.length || !thumb.width || !thumb.height) return null
    if (thumb.format === 'jpeg') return lumaFromJpegBytes(thumb.data)
    if (thumb.format === 'bitmap') return lumaFromBitmapThumb(thumb.data, thumb.width, thumb.height)
    // Unknown: try JPEG magic
    if (thumb.data[0] === 0xff && thumb.data[1] === 0xd8) return lumaFromJpegBytes(thumb.data)
    return lumaFromBitmapThumb(thumb.data, thumb.width, thumb.height)
  } catch {
    return null
  }
}

function packToRgba(
  width: number,
  height: number,
  colors: number,
  data: Uint8Array | Uint16Array,
): Float32Array {
  const rgba = new Float32Array(width * height * 4)
  if (data instanceof Uint16Array) {
    const scale = 1 / 65535
    if (colors === 3) {
      for (let i = 0, j = 0; i < width * height; i++, j += 3) {
        const o = i * 4
        rgba[o] = data[j] * scale
        rgba[o + 1] = data[j + 1] * scale
        rgba[o + 2] = data[j + 2] * scale
        rgba[o + 3] = 1
      }
    } else if (colors === 4) {
      for (let i = 0; i < width * height; i++) {
        const j = i * 4
        rgba[j] = data[j] * scale
        rgba[j + 1] = data[j + 1] * scale
        rgba[j + 2] = data[j + 2] * scale
        rgba[j + 3] = 1
      }
    } else {
      throw new Error(`Unsupported channel count: ${colors}`)
    }
  } else if (data instanceof Uint8Array) {
    const scale = 1 / 255
    if (colors === 3) {
      for (let i = 0, j = 0; i < width * height; i++, j += 3) {
        const o = i * 4
        rgba[o] = data[j] * scale
        rgba[o + 1] = data[j + 1] * scale
        rgba[o + 2] = data[j + 2] * scale
        rgba[o + 3] = 1
      }
    } else if (colors === 4) {
      for (let i = 0; i < data.length; i++) {
        rgba[i] = i % 4 === 3 ? 1 : data[i] * scale
      }
    } else {
      throw new Error(`Unsupported channel count: ${colors}`)
    }
  } else {
    throw new Error('Unexpected pixel buffer type from LibRaw')
  }
  return rgba
}

/**
 * Fallback when no embedded preview: single mild auto stretch (not stacked with anything).
 * Targets a reasonable midtone without the old double-bright path.
 */
function fallbackAutoBright(rgba: Float32Array): void {
  const s = sampleRgbaLuma(rgba)
  if (!(s.p50 > 1e-5)) return
  const targetMid = 0.36
  let gain = targetMid / midAnchor(s)
  // Keep a little specular room above paper white for the Highlights slider
  if (s.p99 > 1e-5) gain = Math.min(gain, 2.0 / s.p99)
  gain = Math.min(MAX_GAIN, Math.max(1, gain))
  if (gain < MATCH_EPS) return
  applyGain(rgba, gain)
}

/** LibRaw’s WASM needs SharedArrayBuffer. Probe it — don’t trust `crossOriginIsolated`
 * (WKWebView often reports false even when SAB works after the XPC flag). */
export function canDecodeRawFull(): boolean {
  try {
    return typeof SharedArrayBuffer === 'function' && new SharedArrayBuffer(4).byteLength === 4
  } catch {
    return false
  }
}

/**
 * Decode a camera RAW buffer via libraw-wasm.
 *
 * Brightness baseline = match embedded JPEG/bitmap preview (what macOS/cameras show),
 * as a single gain. Exposure slider remains real stops from that baseline.
 */
export async function decodeRawBuffer(
  buffer: ArrayBuffer,
  name: string,
  onProgress: (p: LoadProgress) => void,
): Promise<DecodedImage> {

  const halfSize = buffer.byteLength > 8_000_000
  const raw = new LibRaw()

  try {
    onProgress({ stage: 'decoding', message: 'Opening RAW…', percent: 15 })
    await raw.open(new Uint8Array(buffer), {
      halfSize,
      useCameraWb: true,
      useCameraMatrix: 1,
      outputColor: 1, // sRGB
      outputBps: 16,
      // Scene levels — brightness comes from thumbnail match, not LibRaw auto-bright
      noAutoBright: true,
      bright: 1.0,
      userQual: 3,
      highlight: 2,
    })

    onProgress({ stage: 'decoding', message: 'Reading metadata…', percent: 35 })
    const meta = await raw.metadata(true)
    const camera = meta ? cameraFromLibRaw(meta) : undefined

    onProgress({ stage: 'decoding', message: 'Reading preview…', percent: 45 })
    const previewStats = await previewLumaFromLibRaw(raw)

    onProgress({ stage: 'decoding', message: 'Demosaicing (16-bit)…', percent: 55 })
    const image = await raw.imageData()
    if (!image) throw new Error('LibRaw returned no image data')

    onProgress({ stage: 'decoding', message: 'Matching preview…', percent: 85 })
    const rgba = packToRgba(image.width, image.height, image.colors, image.data)

    if (previewStats) {
      const rawStats = sampleRgbaLuma(rgba)
      const gain = matchGainToPreview(rawStats, previewStats)
      if (gain > MATCH_EPS || gain < 1 / MATCH_EPS) {
        applyGain(rgba, gain)
      }
    } else {
      fallbackAutoBright(rgba)
    }

    onProgress({ stage: 'uploading', message: 'Uploading to GPU…', percent: 92 })
    return {
      width: image.width,
      height: image.height,
      data: rgba,
      bits: 16,
      name,
      source: 'raw',
      camera,
    }
  } finally {
    raw.dispose()
  }
}
