/** Kelvin ↔ slider helpers and eyedropper white-balance solve. */

export const WB_KELVIN_MIN = 2000
export const WB_KELVIN_MAX = 10000
export const WB_KELVIN_NEUTRAL = 5500

/** Map relative temp (−100…100) ↔ Kelvin (approx ACR-style range). */
export function tempToKelvin(temp: number): number {
  return Math.round(
    Math.min(WB_KELVIN_MAX, Math.max(WB_KELVIN_MIN, WB_KELVIN_NEUTRAL + temp * 45)),
  )
}

export function kelvinToTemp(kelvin: number): number {
  const k = Math.min(WB_KELVIN_MAX, Math.max(WB_KELVIN_MIN, kelvin))
  return Math.min(100, Math.max(-100, (k - WB_KELVIN_NEUTRAL) / 45))
}

/** Tanner Helland daylight approximation → linear-ish RGB (0–1). */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const temp = Math.min(40000, Math.max(1000, kelvin)) / 100
  let r: number
  let g: number
  let b: number

  if (temp <= 66) {
    r = 255
    g = 99.4708025861 * Math.log(temp) - 161.1195681661
  } else {
    r = 329.698727446 * (temp - 60) ** -0.1332047592
    g = 288.1221695283 * (temp - 60) ** -0.0755148492
  }

  if (temp >= 66) {
    b = 255
  } else if (temp <= 19) {
    b = 0
  } else {
    b = 138.5177312231 * Math.log(temp - 10) - 305.0447927307
  }

  return [
    Math.min(1, Math.max(0, r / 255)),
    Math.min(1, Math.max(0, g / 255)),
    Math.min(1, Math.max(0, b / 255)),
  ]
}

function wbGains(kelvin: number, tint: number): [number, number, number] {
  const ref = kelvinToRgb(WB_KELVIN_NEUTRAL)
  const tgt = kelvinToRgb(kelvin)
  let r = ref[0] / Math.max(tgt[0], 1e-4)
  let g = ref[1] / Math.max(tgt[1], 1e-4)
  let b = ref[2] / Math.max(tgt[2], 1e-4)
  const n = tint / 100
  g *= 1 - n * 0.25
  r *= 1 + n * 0.12
  b *= 1 + n * 0.12
  return [r, g, b]
}

/**
 * Solve temp/tint so source RGB becomes neutral gray under our WB model.
 * `r,g,b` are display-referred ~sRGB samples from the source image.
 */
export function eyedropperToTempTint(
  r: number,
  g: number,
  b: number,
): { temp: number; tint: number } {
  const rr = Math.max(r, 1e-4)
  const gg = Math.max(g, 1e-4)
  const bb = Math.max(b, 1e-4)
  const gray = (rr + gg + bb) / 3
  const wantR = gray / rr
  const wantG = gray / gg
  const wantB = gray / bb

  let bestK = WB_KELVIN_NEUTRAL
  let bestErr = Infinity
  for (let k = WB_KELVIN_MIN; k <= WB_KELVIN_MAX; k += 25) {
    const [gr, , gb] = wbGains(k, 0)
    const scale = (wantR + wantB) / Math.max(gr + gb, 1e-4)
    const err = (gr * scale - wantR) ** 2 + (gb * scale - wantB) ** 2
    if (err < bestErr) {
      bestErr = err
      bestK = k
    }
  }

  // Tint from green residual after Kelvin fit
  const [gr, ggain, gb] = wbGains(bestK, 0)
  const scale = (wantR + wantB) / Math.max(gr + gb, 1e-4)
  const predG = ggain * scale
  let tint = 0
  if (predG > 1e-4) {
    // g *= 1 - tint/100 * 0.25  → tint from wantG / predG
    const ratio = wantG / predG
    tint = ((1 - ratio) / 0.25) * 100
  }
  tint = Math.min(100, Math.max(-100, tint))

  return { temp: kelvinToTemp(bestK), tint }
}
