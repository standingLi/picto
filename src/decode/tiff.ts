import UTIF from 'utif'
import type { DecodedImage } from '../types/edits'
import { cameraFromExif } from './cameraInfo'

export async function decodeTiff(buffer: ArrayBuffer, name: string): Promise<DecodedImage> {
  const ifds = UTIF.decode(buffer)
  if (!ifds.length) throw new Error('No TIFF pages found')
  const page = ifds[0]
  UTIF.decodeImage(buffer, page)
  const rgba = UTIF.toRGBA8(page)
  const width = page.width as number
  const height = page.height as number
  const camera = await cameraFromExif(buffer)
  const data = new Float32Array(rgba.length)
  for (let i = 0; i < rgba.length; i++) data[i] = rgba[i] / 255
  return {
    width,
    height,
    data,
    bits: 8,
    name,
    source: 'tiff',
    camera,
  }
}
