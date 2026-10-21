import { clampCrop, FULL_CROP, type CropRect } from './crop'

export type RotateDeg = 0 | 90 | 180 | 270

export function normalizeRotate(deg: number): RotateDeg {
  const stepped = Math.round(deg / 90) * 90
  const wrapped = ((stepped % 360) + 360) % 360
  return wrapped as RotateDeg
}

export function orientedSize(
  imgW: number,
  imgH: number,
  rotate: RotateDeg,
): { width: number; height: number } {
  return rotate === 90 || rotate === 270
    ? { width: imgH, height: imgW }
    : { width: imgW, height: imgH }
}

export function outputPixelSize(
  imgW: number,
  imgH: number,
  crop: CropRect,
  rotate: RotateDeg,
): { width: number; height: number } {
  const orient = orientedSize(imgW, imgH, rotate)
  const c = clampCrop(crop)
  return {
    width: Math.max(1, Math.round(orient.width * c.w)),
    height: Math.max(1, Math.round(orient.height * c.h)),
  }
}

export function remapCropRotateCw(crop: CropRect): CropRect {
  const c = clampCrop(crop)
  return clampCrop({ x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w })
}

/** Apply `quarterTurns` clockwise 90° steps and keep the crop on the same pixels. */
export function stepRotation(
  rotate: RotateDeg,
  crop: CropRect,
  quarterTurns: number,
): { rotate: RotateDeg; crop: CropRect } {
  const steps = ((Math.round(quarterTurns) % 4) + 4) % 4
  let next = rotate
  let nextCrop = clampCrop(crop)
  for (let i = 0; i < steps; i++) {
    next = normalizeRotate(next + 90)
    nextCrop = remapCropRotateCw(nextCrop)
  }
  return { rotate: next, crop: nextCrop }
}

export function setRotate(
  current: RotateDeg,
  next: RotateDeg,
  crop: CropRect,
): { rotate: RotateDeg; crop: CropRect } {
  const steps = (((next - current) / 90) % 4 + 4) % 4
  return stepRotation(current, crop, steps)
}

export function invertRotateUv(
  u: number,
  v: number,
  rotate: RotateDeg,
): { u: number; v: number } {
  if (rotate === 90) return { u: v, v: 1 - u }
  if (rotate === 180) return { u: 1 - u, v: 1 - v }
  if (rotate === 270) return { u: 1 - v, v: u }
  return { u, v }
}

/** Map a canvas UV (0–1 in the current output) back to source-image UV. */
export function outputUvToSource(
  u: number,
  v: number,
  crop: CropRect,
  rotate: RotateDeg,
  straighten: number,
  orientW: number,
  orientH: number,
  applyCrop: boolean,
): { u: number; v: number } | null {
  const c = applyCrop ? clampCrop(crop) : FULL_CROP
  const dispU = c.x + u * c.w
  const dispV = c.y + v * c.h
  let ou = dispU
  let ov = dispV
  if (Math.abs(straighten) > 1e-4) {
    const rad = (straighten * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const x = (ou - 0.5) * orientW
    const y = (ov - 0.5) * orientH
    ou = (x * cos - y * sin) / Math.max(1e-6, orientW) + 0.5
    ov = (x * sin + y * cos) / Math.max(1e-6, orientH) + 0.5
  }
  if (ou < 0 || ou > 1 || ov < 0 || ov > 1) return null
  const src = invertRotateUv(ou, ov, rotate)
  if (src.u < 0 || src.u > 1 || src.v < 0 || src.v > 1) return null
  return src
}

export function isIdentityRotate(rotate: RotateDeg | undefined, straighten = 0): boolean {
  return (rotate ?? 0) === 0 && Math.abs(straighten) < 1e-4
}
