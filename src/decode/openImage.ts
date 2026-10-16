import exifr from 'exifr'
import type { DecodedImage, LoadProgress } from '../types/edits'
import { cameraFromExif } from './cameraInfo'
import { decodeTiff } from './tiff'
import { canDecodeRawFull, decodeRawBuffer } from './rawWorker'

const RAW_EXT = new Set([
  'cr2',
  'cr3',
  'nef',
  'arw',
  'dng',
  'orf',
  'rw2',
  'pef',
  'srw',
  'raf',
  'x3f',
  'raw',
])

const RASTER_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'])
const TIFF_EXT = new Set(['tif', 'tiff'])

export const ACCEPT_ATTR = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.tif',
  '.tiff',
  '.cr2',
  '.cr3',
  '.nef',
  '.arw',
  '.dng',
  '.orf',
  '.rw2',
  '.pef',
  '.srw',
  '.raf',
  '.x3f',
  '.raw',
].join(',')

export function formatLabel(image: Pick<DecodedImage, 'source'>): string {
  switch (image.source) {
    case 'raw':
      return 'RAW'
    case 'tiff':
      return 'TIFF'
    default:
      return 'Raster'
  }
}

function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

async function decodeRaster(
  file: File,
  name: string,
  buffer: ArrayBuffer,
): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  ctx.drawImage(bitmap, 0, 0)
  const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  const camera = await cameraFromExif(buffer)
  const data = new Float32Array(imageData.data.length)
  for (let i = 0; i < imageData.data.length; i++) data[i] = imageData.data[i] / 255
  return {
    width: imageData.width,
    height: imageData.height,
    data,
    bits: 8,
    name,
    source: 'raster',
    camera,
  }
}

/** When LibRaw can’t run (no SharedArrayBuffer), use the camera JPEG stuffed in the RAW. */
async function decodeRawEmbeddedPreview(
  buffer: ArrayBuffer,
  name: string,
  onProgress: (p: LoadProgress) => void,
): Promise<DecodedImage> {
  onProgress({ stage: 'decoding', message: 'Reading embedded preview…', percent: 40 })
  const thumb = await exifr.thumbnail(buffer)
  if (!thumb) {
    throw new Error('Couldn’t decode this RAW — no demosaic engine and no embedded preview.')
  }
  const src = thumb instanceof Uint8Array ? thumb : new Uint8Array(thumb)
  const bytes = new Uint8Array(src.byteLength)
  bytes.set(src)
  const preview = new File([bytes], name, { type: 'image/jpeg' })
  onProgress({ stage: 'decoding', message: 'Decoding preview…', percent: 55 })
  const image = await decodeRaster(preview, name, buffer)
  onProgress({ stage: 'uploading', message: 'Uploading to GPU…', percent: 90 })
  return image
}

async function decodeRawOrPreview(
  buffer: ArrayBuffer,
  name: string,
  onProgress: (p: LoadProgress) => void,
): Promise<DecodedImage> {
  if (canDecodeRawFull()) {
    try {
      return await decodeRawBuffer(buffer, name, onProgress)
    } catch {
      /* WKWebView sometimes reports SAB then fails pthread init — still show the JPEG. */
    }
  }
  return decodeRawEmbeddedPreview(buffer, name, onProgress)
}

export async function openImageFile(
  file: File,
  onProgress: (p: LoadProgress) => void,
): Promise<DecodedImage> {
  const name = file.name
  const ext = extOf(name)

  onProgress({ stage: 'reading', message: `Reading ${name}…`, percent: 5 })
  const buffer = await file.arrayBuffer()

  if (TIFF_EXT.has(ext)) {
    onProgress({ stage: 'decoding', message: 'Decoding TIFF…', percent: 40 })
    const image = await decodeTiff(buffer, name)
    onProgress({ stage: 'uploading', message: 'Uploading to GPU…', percent: 90 })
    return image
  }

  if (RAW_EXT.has(ext)) {
    return decodeRawOrPreview(buffer, name, onProgress)
  }

  if (RASTER_EXT.has(ext) || file.type.startsWith('image/')) {
    onProgress({ stage: 'decoding', message: 'Decoding image…', percent: 40 })
    const image = await decodeRaster(file, name, buffer)
    onProgress({ stage: 'uploading', message: 'Uploading to GPU…', percent: 90 })
    return image
  }

  const head = new Uint8Array(buffer.slice(0, 16))
  const isTiffMagic =
    (head[0] === 0x49 && head[1] === 0x49) || (head[0] === 0x4d && head[1] === 0x4d)
  if (isTiffMagic) {
    try {
      return await decodeRawOrPreview(buffer, name, onProgress)
    } catch {
      onProgress({ stage: 'decoding', message: 'Decoding TIFF…', percent: 40 })
      return decodeTiff(buffer, name)
    }
  }

  throw new Error(
    `Unsupported format (.${ext || 'unknown'}). Use JPEG, PNG, TIFF, or camera RAW (CR2, NEF, ARW, DNG, …).`,
  )
}
