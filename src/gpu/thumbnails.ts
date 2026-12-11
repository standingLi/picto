import type { EditorSnapshot } from '../state/editsStore'
import type { DecodedImage } from '../types/edits'
import { GpuRenderer } from './renderer'

const THUMB_WIDTH = 112
const THUMB_HEIGHT = 72
/** Thumbnails only need a small source; never upload the full-resolution image. */
const SOURCE_MAX_EDGE = 512
/** Samples per axis when shrinking, so downscaling stays cheap on huge RAWs. */
const SAMPLES = 4

type Source = { data: Float32Array; width: number; height: number }

const sourceCache = new WeakMap<DecodedImage, Source>()
/**
 * Keyed by snapshot object: a history entry that gets a new snapshot (merged edits)
 * gets a new thumbnail, and entries that are dropped free their cache slot.
 */
const thumbnailCache = new WeakMap<EditorSnapshot, string>()

function downscale(image: DecodedImage): Source {
  const cached = sourceCache.get(image)
  if (cached) return cached
  const { width, height, data } = image
  const scale = Math.min(1, SOURCE_MAX_EDGE / Math.max(width, height))
  if (scale === 1) {
    const source = { data, width, height }
    sourceCache.set(image, source)
    return source
  }
  const outW = Math.max(1, Math.round(width * scale))
  const outH = Math.max(1, Math.round(height * scale))
  const out = new Float32Array(outW * outH * 4)
  for (let oy = 0; oy < outH; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      let r = 0
      let g = 0
      let b = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        const y = Math.min(height - 1, Math.floor(((oy + (sy + 0.5) / SAMPLES) * height) / outH))
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = Math.min(width - 1, Math.floor(((ox + (sx + 0.5) / SAMPLES) * width) / outW))
          const i = (y * width + x) * 4
          r += data[i]!
          g += data[i + 1]!
          b += data[i + 2]!
        }
      }
      const o = (oy * outW + ox) * 4
      const n = SAMPLES * SAMPLES
      out[o] = r / n
      out[o + 1] = g / n
      out[o + 2] = b / n
      out[o + 3] = 1
    }
  }
  const source = { data: out, width: outW, height: outH }
  sourceCache.set(image, source)
  return source
}

export function getThumbnail(snapshot: EditorSnapshot): string | undefined {
  return thumbnailCache.get(snapshot)
}

/**
 * Render any snapshots that have no thumbnail yet. Uses one short-lived WebGL context
 * that is explicitly released, so it never pushes the main viewport's context out.
 * Returns true if anything new was rendered.
 */
export function renderMissingThumbnails(image: DecodedImage, snapshots: EditorSnapshot[]): boolean {
  const missing = snapshots.filter((snapshot) => !thumbnailCache.has(snapshot))
  if (missing.length === 0) return false

  const canvas = document.createElement('canvas')
  let renderer: GpuRenderer | null = null
  try {
    renderer = new GpuRenderer(canvas)
    const source = downscale(image)
    renderer.setImage(source.data, source.width, source.height)
    for (const snapshot of missing) {
      renderer.setCubeLut(snapshot.cubeLut)
      renderer.setSliderTune(snapshot.sliderTune)
      renderer.render(snapshot.edits, { width: THUMB_WIDTH, height: THUMB_HEIGHT })
      thumbnailCache.set(snapshot, canvas.toDataURL('image/jpeg', 0.8))
    }
    return true
  } catch {
    // Keep history controls usable when WebGL thumbnail generation is unavailable.
    return false
  } finally {
    renderer?.disposeAndReleaseContext()
  }
}
