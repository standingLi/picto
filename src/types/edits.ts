import type { CropRect } from '../editor/crop'
import { FULL_CROP } from '../editor/crop'
import type { RotateDeg } from '../editor/rotate'

export type HueBand =
  | 'reds'
  | 'oranges'
  | 'yellows'
  | 'greens'
  | 'aquas'
  | 'blues'
  | 'purples'
  | 'magentas'

export interface CurvePoint {
  x: number
  y: number
}

export interface HslBand {
  hue: number
  sat: number
  lum: number
}

export interface ColorWheel {
  hue: number
  sat: number
}

export interface ColorGrading {
  shadows: ColorWheel
  midtones: ColorWheel
  highlights: ColorWheel
  global: ColorWheel
  /** Per-region luminance (−100…100). */
  shadowsLum: number
  midtonesLum: number
  highlightsLum: number
  globalLum: number
  balance: number
  blending: number
}

export type HslState = Record<HueBand, HslBand>

export type CurveChannel = 'rgb' | 'red' | 'green' | 'blue'

export interface EditParams {
  exposure: number
  contrast: number
  highlights: number
  shadows: number
  whites: number
  blacks: number
  /** Relative WB (−100…100); Kelvin ≈ 5500 + temp×45. */
  temp: number
  tint: number
  vibrance: number
  saturation: number
  /** Master / RGB tone curve. */
  curve: CurvePoint[]
  curveRed: CurvePoint[]
  curveGreen: CurvePoint[]
  curveBlue: CurvePoint[]
  hsl: HslState
  colorGrading: ColorGrading
  /** 3D LUT mix amount 0–100 (LUT data lives in editor store). */
  lutStrength: number
  /** Normalized crop in image UV (top-left origin). Full frame is 0,0,1,1. */
  crop: CropRect
  /** Clockwise quarter-turn of the photo. */
  rotate: RotateDeg
  /** Fine straighten in degrees, clockwise (−45…45). */
  straighten: number
}

export const HUE_BANDS: HueBand[] = [
  'reds',
  'oranges',
  'yellows',
  'greens',
  'aquas',
  'blues',
  'purples',
  'magentas',
]

export const HUE_BAND_LABELS: Record<HueBand, string> = {
  reds: 'Reds',
  oranges: 'Oranges',
  yellows: 'Yellows',
  greens: 'Greens',
  aquas: 'Aquas',
  blues: 'Blues',
  purples: 'Purples',
  magentas: 'Magentas',
}

function defaultHsl(): HslState {
  return Object.fromEntries(
    HUE_BANDS.map((band) => [band, { hue: 0, sat: 0, lum: 0 }]),
  ) as HslState
}

export function defaultCurve(): CurvePoint[] {
  return [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.25 },
    { x: 0.5, y: 0.5 },
    { x: 0.75, y: 0.75 },
    { x: 1, y: 1 },
  ]
}

export function createDefaultEdits(): EditParams {
  const linear = defaultCurve()
  return {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    temp: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    curve: linear.map((p) => ({ ...p })),
    curveRed: linear.map((p) => ({ ...p })),
    curveGreen: linear.map((p) => ({ ...p })),
    curveBlue: linear.map((p) => ({ ...p })),
    hsl: defaultHsl(),
    colorGrading: {
      shadows: { hue: 0, sat: 0 },
      midtones: { hue: 0, sat: 0 },
      highlights: { hue: 0, sat: 0 },
      global: { hue: 0, sat: 0 },
      shadowsLum: 0,
      midtonesLum: 0,
      highlightsLum: 0,
      globalLum: 0,
      balance: 0,
      blending: 50,
    },
    lutStrength: 100,
    crop: { ...FULL_CROP },
    rotate: 0,
    straighten: 0,
  }
}

/** Shooting / EXIF fields shown in the chrome. */
export interface CameraInfo {
  make?: string
  model?: string
  lens?: string
  iso?: number
  /** Shutter speed in seconds */
  shutter?: number
  /** f-number */
  aperture?: number
  /** Focal length in mm */
  focalLength?: number
  /** ISO date string when available */
  date?: string
  exposureBias?: number
}

export interface DecodedImage {
  width: number
  height: number
  /**
   * RGBA float pixels in display-referred ~sRGB encoding.
   * Values are normally 0–1; highlight-recovered RAWs may exceed 1.
   */
  data: Float32Array
  /** Source bit depth before float conversion */
  bits: 8 | 16
  name: string
  source: 'raster' | 'tiff' | 'raw'
  camera?: CameraInfo
}

export type LoadProgress = {
  stage: 'idle' | 'reading' | 'decoding' | 'uploading' | 'ready' | 'error'
  message: string
  percent: number
}
