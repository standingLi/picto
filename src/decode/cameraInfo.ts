import exifr from 'exifr'
import type { CameraInfo } from '../types/edits'

function clean(s: unknown): string | undefined {
  if (typeof s !== 'string') return undefined
  const t = s.replace(/\0/g, '').trim()
  return t || undefined
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
  if (typeof v === 'string') {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) return n
  }
  return undefined
}

/** Deduplicate make when model already starts with it (e.g. "Canon" + "Canon EOS R5"). */
function cameraLabel(make?: string, model?: string): string | undefined {
  const m = clean(make)
  const mod = clean(model)
  if (!m && !mod) return undefined
  if (!m) return mod
  if (!mod) return m
  if (mod.toLowerCase().startsWith(m.toLowerCase())) return mod
  return `${m} ${mod}`
}

export function cameraFromLibRaw(meta: {
  camera_make?: string
  camera_model?: string
  iso_speed?: number
  shutter?: number
  aperture?: number
  focal_len?: number
  timestamp?: Date | string | number
  lens?: {
    Lens?: string
    LensMake?: string
    makernotes?: { Lens?: string }
  }
}): CameraInfo | undefined {
  const iso = num(meta.iso_speed)
  const shutter = num(meta.shutter)
  const aperture = num(meta.aperture)
  const focalLength = num(meta.focal_len)
  const make = clean(meta.camera_make)
  const model = clean(meta.camera_model)
  const lensName = clean(meta.lens?.Lens) ?? clean(meta.lens?.makernotes?.Lens)
  const lensMake = clean(meta.lens?.LensMake)
  const lens =
    lensName && lensMake && !lensName.toLowerCase().startsWith(lensMake.toLowerCase())
      ? `${lensMake} ${lensName}`
      : lensName
  let date: string | undefined
  if (meta.timestamp instanceof Date && !Number.isNaN(meta.timestamp.getTime())) {
    date = meta.timestamp.toISOString()
  } else if (typeof meta.timestamp === 'number' && meta.timestamp > 0) {
    date = new Date(meta.timestamp * 1000).toISOString()
  }

  const info: CameraInfo = { make, model, lens, iso, shutter, aperture, focalLength, date }
  if (!info.make && !info.model && !info.iso && !info.aperture && !info.shutter) return undefined
  return info
}

export async function cameraFromExif(buffer: ArrayBuffer): Promise<CameraInfo | undefined> {
  try {
    const exif = await exifr.parse(buffer, {
      pick: [
        'Make',
        'Model',
        'ISO',
        'ISOSpeedRatings',
        'PhotographicSensitivity',
        'FNumber',
        'ApertureValue',
        'ExposureTime',
        'ShutterSpeedValue',
        'FocalLength',
        'FocalLengthIn35mmFormat',
        'LensModel',
        'Lens',
        'DateTimeOriginal',
        'CreateDate',
        'ExposureCompensation',
      ],
    })
    if (!exif) return undefined

    const iso =
      num(exif.ISO) ?? num(exif.ISOSpeedRatings) ?? num(exif.PhotographicSensitivity)
    const aperture = num(exif.FNumber) ?? num(exif.ApertureValue)
    let shutter = num(exif.ExposureTime)
    if (!shutter && typeof exif.ShutterSpeedValue === 'number') {
      // APEX shutter speed → seconds
      shutter = Math.pow(2, -exif.ShutterSpeedValue)
    }
    const focalLength = num(exif.FocalLength) ?? num(exif.FocalLengthIn35mmFormat)
    const make = clean(exif.Make)
    const model = clean(exif.Model)
    const lens = clean(exif.LensModel) ?? clean(exif.Lens)
    let date: string | undefined
    const rawDate = exif.DateTimeOriginal ?? exif.CreateDate
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      date = rawDate.toISOString()
    } else if (typeof rawDate === 'string') {
      date = rawDate
    }
    const exposureBias = typeof exif.ExposureCompensation === 'number' ? exif.ExposureCompensation : undefined

    const info: CameraInfo = { make, model, lens, iso, shutter, aperture, focalLength, date, exposureBias }
    if (!info.make && !info.model && !info.iso && !info.aperture && !info.shutter) return undefined
    return info
  } catch {
    return undefined
  }
}

export function formatShutter(seconds: number): string {
  if (!(seconds > 0)) return ''
  if (seconds >= 1) {
    const s = Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1)
    return `${s}s`
  }
  const denom = Math.max(1, Math.round(1 / seconds))
  return `1/${denom}`
}

export function formatAperture(f: number): string {
  if (!(f > 0)) return ''
  const v = f >= 10 ? f.toFixed(0) : f.toFixed(1)
  return `ƒ/${v}`
}

/** Compact one-line summary for the chrome. */
export function formatCameraSummary(c: CameraInfo): string {
  const parts: string[] = []
  const cam = cameraLabel(c.make, c.model)
  if (cam) parts.push(cam)
  if (c.iso) parts.push(`ISO ${Math.round(c.iso)}`)
  if (c.aperture) parts.push(formatAperture(c.aperture))
  if (c.shutter) parts.push(formatShutter(c.shutter))
  if (c.focalLength) parts.push(`${Math.round(c.focalLength * 10) / 10}mm`)
  return parts.join(' · ')
}

/** Longer tooltip with lens + date. */
export function formatCameraTooltip(c: CameraInfo): string {
  const lines: string[] = []
  const cam = cameraLabel(c.make, c.model)
  if (cam) lines.push(cam)
  if (c.lens) lines.push(c.lens)
  const exposure: string[] = []
  if (c.iso) exposure.push(`ISO ${Math.round(c.iso)}`)
  if (c.aperture) exposure.push(formatAperture(c.aperture))
  if (c.shutter) exposure.push(formatShutter(c.shutter))
  if (c.focalLength) exposure.push(`${Math.round(c.focalLength * 10) / 10}mm`)
  if (c.exposureBias != null && c.exposureBias !== 0) {
    const sign = c.exposureBias > 0 ? '+' : ''
    exposure.push(`${sign}${c.exposureBias.toFixed(1)} EV`)
  }
  if (exposure.length) lines.push(exposure.join(' · '))
  if (c.date) {
    try {
      const d = new Date(c.date)
      if (!Number.isNaN(d.getTime())) {
        lines.push(
          d.toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
        )
      } else {
        lines.push(c.date)
      }
    } catch {
      lines.push(c.date)
    }
  }
  return lines.join('\n')
}
