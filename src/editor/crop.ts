export type CropRect = {
  x: number
  y: number
  w: number
  h: number
}

export type CropHandle = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

export type CropAspectId = 'free' | 'original' | '1:1' | '4:5' | '4:3' | '3:2' | '16:9'

export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 }

export const CROP_ASPECTS: { id: CropAspectId; label: string; ratio: number | 'original' | null }[] =
  [
    { id: 'free', label: 'Free', ratio: null },
    { id: 'original', label: 'Original', ratio: 'original' },
    { id: '1:1', label: '1:1', ratio: 1 },
    { id: '4:5', label: '4:5', ratio: 4 / 5 },
    { id: '4:3', label: '4:3', ratio: 4 / 3 },
    { id: '3:2', label: '3:2', ratio: 3 / 2 },
    { id: '16:9', label: '16:9', ratio: 16 / 9 },
  ]

const MIN_FRAC = 0.04

export function cloneCrop(c: CropRect): CropRect {
  return { x: c.x, y: c.y, w: c.w, h: c.h }
}

export function isFullCrop(c: CropRect | undefined): boolean {
  if (!c) return true
  return c.x <= 1e-6 && c.y <= 1e-6 && c.w >= 1 - 1e-6 && c.h >= 1 - 1e-6
}

export function clampCrop(c: CropRect, minW = MIN_FRAC, minH = MIN_FRAC): CropRect {
  let { x, y, w, h } = c
  w = Math.min(1, Math.max(minW, w))
  h = Math.min(1, Math.max(minH, h))
  x = Math.min(1 - w, Math.max(0, x))
  y = Math.min(1 - h, Math.max(0, y))
  return { x, y, w, h }
}

/** Pixel size of the cropped image (at least 1×1). */
export function cropPixelSize(imgW: number, imgH: number, crop: CropRect): { width: number; height: number } {
  const c = clampCrop(crop)
  return {
    width: Math.max(1, Math.round(imgW * c.w)),
    height: Math.max(1, Math.round(imgH * c.h)),
  }
}

/** Size used to letterbox the preview. */
export function displaySize(
  imgW: number,
  imgH: number,
  crop: CropRect,
  cropMode: boolean,
  rotate: 0 | 90 | 180 | 270 = 0,
): { width: number; height: number } {
  const width = rotate === 90 || rotate === 270 ? imgH : imgW
  const height = rotate === 90 || rotate === 270 ? imgW : imgH
  if (cropMode) return { width, height }
  return cropPixelSize(width, height, crop)
}

/** Target crop.w / crop.h in UV for a pixel aspect (width/height). */
export function uvAspectForRatio(
  pixelRatio: number | 'original',
  imgW: number,
  imgH: number,
): number {
  const imageAspect = imgW / Math.max(1, imgH)
  if (pixelRatio === 'original') return 1
  return pixelRatio / imageAspect
}

export function pixelRatioForAspect(
  id: CropAspectId,
  imgW: number,
  imgH: number,
): number | null {
  const spec = CROP_ASPECTS.find((a) => a.id === id)
  if (!spec || spec.ratio == null) return null
  if (spec.ratio === 'original') return imgW / Math.max(1, imgH)
  return spec.ratio
}

function fitAspectInRect(rect: CropRect, uvAspect: number, minW: number, minH: number): CropRect {
  const avail = rect.w / Math.max(1e-6, rect.h)
  let w: number
  let h: number
  if (avail > uvAspect) {
    h = rect.h
    w = h * uvAspect
  } else {
    w = rect.w
    h = w / uvAspect
  }
  w = Math.min(rect.w, Math.max(minW, w))
  h = Math.min(rect.h, Math.max(minH, h))
  return clampCrop(
    {
      x: rect.x + (rect.w - w) / 2,
      y: rect.y + (rect.h - h) / 2,
      w,
      h,
    },
    minW,
    minH,
  )
}

/** Largest rect of this aspect that fits inside `inside` (defaults to the current crop). */
export function applyCropAspect(
  crop: CropRect,
  id: CropAspectId,
  imgW: number,
  imgH: number,
): CropRect {
  const pixel = pixelRatioForAspect(id, imgW, imgH)
  if (pixel == null) return clampCrop(crop)
  const uvAspect = uvAspectForRatio(id === 'original' ? 'original' : pixel, imgW, imgH)
  const minW = MIN_FRAC
  const minH = MIN_FRAC / Math.max(uvAspect, 1e-6)
  return fitAspectInRect(clampCrop(crop), uvAspect, minW, minH)
}

export function dragCrop(
  start: CropRect,
  handle: CropHandle | 'move',
  du: number,
  dv: number,
  uvAspect: number | null,
  minW = MIN_FRAC,
  minH = MIN_FRAC,
): CropRect {
  if (handle === 'move') {
    return clampCrop({ ...start, x: start.x + du, y: start.y + dv }, minW, minH)
  }

  const right0 = start.x + start.w
  const bottom0 = start.y + start.h
  let x = start.x
  let y = start.y
  let w = start.w
  let h = start.h

  if (handle.includes('w')) {
    const nx = Math.min(right0 - minW, Math.max(0, start.x + du))
    w = right0 - nx
    x = nx
  }
  if (handle.includes('e')) {
    w = Math.min(1 - start.x, Math.max(minW, start.w + du))
    x = start.x
  }
  if (handle.includes('n')) {
    const ny = Math.min(bottom0 - minH, Math.max(0, start.y + dv))
    h = bottom0 - ny
    y = ny
  }
  if (handle.includes('s')) {
    h = Math.min(1 - start.y, Math.max(minH, start.h + dv))
    y = start.y
  }

  if (uvAspect == null) return clampCrop({ x, y, w, h }, minW, minH)

  const minWAsp = Math.max(minW, minH * uvAspect)
  const minHAsp = Math.max(minH, minW / uvAspect)
  const corner = handle.length === 2
  if (corner) {
    const fixX = handle.includes('w') ? right0 : start.x
    const fixY = handle.includes('n') ? bottom0 : start.y
    const x2 = handle.includes('e') ? start.x + w : x
    const y2 = handle.includes('s') ? start.y + h : y
    let nw = Math.max(minWAsp, Math.abs(x2 - fixX))
    let nh = Math.max(minHAsp, Math.abs(y2 - fixY))
    if (nw / nh > uvAspect) nh = nw / uvAspect
    else nw = nh * uvAspect
    const maxW = handle.includes('w') ? fixX : 1 - fixX
    const maxH = handle.includes('n') ? fixY : 1 - fixY
    const fit = Math.min(1, maxW / nw, maxH / nh)
    nw *= fit
    nh = nw / uvAspect
    x = handle.includes('w') ? fixX - nw : fixX
    y = handle.includes('n') ? fixY - nh : fixY
    w = nw
    h = nh
  } else if (handle === 'e' || handle === 'w') {
    const fixX = handle === 'w' ? right0 : start.x
    const maxW = handle === 'w' ? fixX : 1 - fixX
    w = Math.min(maxW, Math.max(minWAsp, w))
    h = w / uvAspect
    if (h > 1) {
      h = 1
      w = h * uvAspect
    }
    x = handle === 'w' ? fixX - w : fixX
    y = Math.min(1 - h, Math.max(0, start.y + (start.h - h) / 2))
  } else {
    const fixY = handle === 'n' ? bottom0 : start.y
    const maxH = handle === 'n' ? fixY : 1 - fixY
    h = Math.min(maxH, Math.max(minHAsp, h))
    w = h * uvAspect
    if (w > 1) {
      w = 1
      h = w / uvAspect
    }
    y = handle === 'n' ? fixY - h : fixY
    x = Math.min(1 - w, Math.max(0, start.x + (start.w - w) / 2))
  }

  return clampCrop({ x, y, w, h }, minWAsp, minHAsp)
}
