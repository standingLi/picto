/** Per-slider GPU math knobs. Values match the current shader defaults. */

export const SLIDER_TUNE_IDS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks',
  'temp',
  'tint',
  'vibrance',
  'saturation',
] as const

export type SliderTuneId = (typeof SLIDER_TUNE_IDS)[number]

export type TuneKnob = {
  key: string
  label: string
  hint: string
  min: number
  max: number
  step: number
}

export type SliderTuneState = {
  exposure: { scale: number }
  contrast: { pivot: number; strength: number }
  highlights: {
    zoneLo: number
    zoneHi: number
    falloff: number
    boostEv: number
    recoverEv: number
    peakLo: number
    peakEv: number
    bleed: number
  }
  shadows: { loBias: number; hiBias: number; falloff: number; strPos: number; strNeg: number }
  whites: { zoneLo: number; zoneHi: number; falloff: number; amount: number }
  blacks: { loBias: number; hiBias: number; falloff: number; strPos: number; strNeg: number }
  temp: { kelvinScale: number }
  tint: { green: number }
  vibrance: { strength: number; floor: number }
  saturation: { scale: number }
}

export const DEFAULT_SLIDER_TUNE: SliderTuneState = {
  exposure: { scale: 1 },
  contrast: { pivot: 0.5, strength: 1.15 },
  highlights: {
    zoneLo: 0.36,
    zoneHi: 0.96,
    falloff: 1.45,
    boostEv: 2,
    recoverEv: 2.8,
    peakLo: 0.68,
    peakEv: 1.6,
    bleed: 1,
  },
  shadows: { loBias: 0, hiBias: 0, falloff: 1.15, strPos: 2.325, strNeg: 2.025 },
  whites: { zoneLo: 0.65, zoneHi: 1, falloff: 2.1, amount: 0.24 },
  blacks: { loBias: 0, hiBias: 0, falloff: 1.05, strPos: 3.225, strNeg: 2.475 },
  temp: { kelvinScale: 45 },
  tint: { green: 0.25 },
  vibrance: { strength: 0.55, floor: 0.2 },
  saturation: { scale: 1 },
}

export const SLIDER_TUNE_KNOBS: Record<SliderTuneId, TuneKnob[]> = {
  exposure: [
    {
      key: 'scale',
      label: 'Scale',
      hint: 'Multiplies the Exposure slider. 1 is one stop per unit; 2 makes the same drag twice as strong.',
      min: 0.25,
      max: 2,
      step: 0.01,
    },
  ],
  contrast: [
    {
      key: 'pivot',
      label: 'Pivot',
      hint: 'Luminance that stays put. Below this, contrast darkens; above it, contrast brightens.',
      min: 0.15,
      max: 0.85,
      step: 0.01,
    },
    {
      key: 'strength',
      label: 'Curve',
      hint: 'How steep the S-curve is at a given Contrast value. Higher = punchier mids.',
      min: 0.4,
      max: 2.4,
      step: 0.01,
    },
  ],
  highlights: [
    {
      key: 'zoneLo',
      label: 'Zone start',
      hint: 'Display luma where Highlights begins to act. Lower includes more of the midtones.',
      min: 0.05,
      max: 0.8,
      step: 0.01,
    },
    {
      key: 'zoneHi',
      label: 'Zone end',
      hint: 'Luma where Highlights is fully on. Raise this to protect the upper mids.',
      min: 0.4,
      max: 1.2,
      step: 0.01,
    },
    {
      key: 'falloff',
      label: 'Falloff',
      hint: 'How quickly the mask ramps from start to end. Higher hugs the brightest pixels more tightly.',
      min: 0.4,
      max: 3,
      step: 0.01,
    },
    {
      key: 'boostEv',
      label: 'Boost EV',
      hint: 'Stops of gain when Highlights is pushed positive.',
      min: 0.4,
      max: 4,
      step: 0.05,
    },
    {
      key: 'recoverEv',
      label: 'Recover EV',
      hint: 'Stops of pull-down on the main highlight zone when Highlights is negative.',
      min: 0.4,
      max: 5,
      step: 0.05,
    },
    {
      key: 'peakLo',
      label: 'Peak start',
      hint: 'Where extra recovery kicks in on specular peaks and superwhites.',
      min: 0.4,
      max: 1.1,
      step: 0.01,
    },
    {
      key: 'peakEv',
      label: 'Peak EV',
      hint: 'Extra stops of recovery on those peaks, on top of Recover EV.',
      min: 0,
      max: 4,
      step: 0.05,
    },
    {
      key: 'bleed',
      label: 'Chroma bleed',
      hint: 'How much color collapses toward gray when recovering highlights, so they don’t go neon.',
      min: 0,
      max: 1.5,
      step: 0.01,
    },
  ],
  shadows: [
    {
      key: 'loBias',
      label: 'Zone shift',
      hint: 'Slides the shadow zone up or down from the image-adaptive floor.',
      min: -0.25,
      max: 0.25,
      step: 0.01,
    },
    {
      key: 'hiBias',
      label: 'Zone width',
      hint: 'Widens or narrows how far into the mids Shadows reaches.',
      min: -0.35,
      max: 0.35,
      step: 0.01,
    },
    {
      key: 'falloff',
      label: 'Falloff',
      hint: 'Softness of the shadow mask. Higher keeps the effect in deeper shadows.',
      min: 0.4,
      max: 3,
      step: 0.01,
    },
    {
      key: 'strPos',
      label: 'Lift +',
      hint: 'Stops of lift when Shadows is pushed positive (open up).',
      min: 0.4,
      max: 5,
      step: 0.025,
    },
    {
      key: 'strNeg',
      label: 'Lift −',
      hint: 'Stops of crush when Shadows is pulled negative.',
      min: 0.4,
      max: 5,
      step: 0.025,
    },
  ],
  whites: [
    {
      key: 'zoneLo',
      label: 'Zone start',
      hint: 'Where Whites begins. Lower also moves near-white midtones.',
      min: 0.3,
      max: 0.95,
      step: 0.01,
    },
    {
      key: 'zoneHi',
      label: 'Zone end',
      hint: 'Luma where Whites is fully applied (paper white / clipping).',
      min: 0.7,
      max: 1.2,
      step: 0.01,
    },
    {
      key: 'falloff',
      label: 'Falloff',
      hint: 'How tightly Whites hugs the top of the range. Higher is more of a clip control.',
      min: 0.6,
      max: 4,
      step: 0.05,
    },
    {
      key: 'amount',
      label: 'Amount',
      hint: 'How far a full Whites throw moves those pixels in display luma.',
      min: 0.05,
      max: 0.6,
      step: 0.01,
    },
  ],
  blacks: [
    {
      key: 'loBias',
      label: 'Zone shift',
      hint: 'Slides the black toe up or down from the image-adaptive floor.',
      min: -0.2,
      max: 0.2,
      step: 0.01,
    },
    {
      key: 'hiBias',
      label: 'Zone width',
      hint: 'How far the toe reaches out of pure black into the lower shadows.',
      min: -0.25,
      max: 0.25,
      step: 0.01,
    },
    {
      key: 'falloff',
      label: 'Falloff',
      hint: 'Softness of the black mask. Higher keeps the effect in the deepest toe.',
      min: 0.4,
      max: 3,
      step: 0.01,
    },
    {
      key: 'strPos',
      label: 'Lift +',
      hint: 'Stops of lift when Blacks is pushed positive (raise the floor).',
      min: 0.4,
      max: 6,
      step: 0.025,
    },
    {
      key: 'strNeg',
      label: 'Lift −',
      hint: 'Stops of crush when Blacks is pulled negative (deeper floor).',
      min: 0.4,
      max: 6,
      step: 0.025,
    },
  ],
  temp: [
    {
      key: 'kelvinScale',
      label: 'Kelvin / unit',
      hint: 'How many Kelvin each Temp unit is worth. Default 45 ≈ ACR-style (−100…100 → ~1000–10,000 K).',
      min: 10,
      max: 90,
      step: 1,
    },
  ],
  tint: [
    {
      key: 'green',
      label: 'Green gain',
      hint: 'How hard Tint leans the green channel versus magenta. Higher is a stronger cast.',
      min: 0.05,
      max: 0.6,
      step: 0.01,
    },
  ],
  vibrance: [
    {
      key: 'strength',
      label: 'Strength',
      hint: 'How far Vibrance pushes already-saturated colors toward 100% sat.',
      min: 0.15,
      max: 1.2,
      step: 0.01,
    },
    {
      key: 'floor',
      label: 'Sat floor',
      hint: 'Saturation below this is mostly left alone, so skin and neutrals stay quieter.',
      min: 0,
      max: 0.6,
      step: 0.01,
    },
  ],
  saturation: [
    {
      key: 'scale',
      label: 'Scale',
      hint: 'Multiplies the Saturation slider. At 1, −100 is true grayscale.',
      min: 0.25,
      max: 2,
      step: 0.01,
    },
  ],
}

export const SLIDER_TUNE_LABELS: Record<SliderTuneId, string> = {
  exposure: 'Exposure',
  contrast: 'Contrast',
  highlights: 'Highlights',
  shadows: 'Shadows',
  whites: 'Whites',
  blacks: 'Blacks',
  temp: 'Temp',
  tint: 'Tint',
  vibrance: 'Vibrance',
  saturation: 'Saturation',
}

export const SLIDER_TUNE_BLURBS: Record<SliderTuneId, string> = {
  exposure:
    'Global linear gain in stops. These knobs change how hard the Exposure slider throws, not the value you see on it.',
  contrast:
    'An S-curve around a pivot in display luma. Use this to decide which tones stay put and how hard the curve bends.',
  highlights:
    'A luminance mask on the upper range, with extra recovery on peaks. Chroma bleed keeps pulled highlights from going neon.',
  shadows:
    'Lifts or crushes the lower range using an image-adaptive zone. Bias knobs move that zone; lift knobs set the strength.',
  whites:
    'A tight control on the very top of the tone scale — closer to a clip/paper-white trim than Highlights.',
  blacks:
    'The toe: deepest blacks, separate from Shadows. Adaptive to the file, then shaped by these knobs.',
  temp:
    'White-balance temperature. The slider is relative (−100…100); this sets how that maps to Kelvin around 5500 K.',
  tint:
    'Green–magenta axis. This gain is how strongly Tint scales green versus red/blue.',
  vibrance:
    'Saturation that prefers colors which are already somewhat rich, leaving low-sat areas calmer than Saturation does.',
  saturation:
    'Uniform mix toward or away from luminance. Independent of Vibrance, and applied last so −100 can still go black-and-white.',
}

export function createDefaultSliderTune(): SliderTuneState {
  return structuredClone(DEFAULT_SLIDER_TUNE)
}

export function isSliderTuneDirty(id: SliderTuneId, tune: SliderTuneState): boolean {
  const cur = tune[id] as Record<string, number>
  const def = DEFAULT_SLIDER_TUNE[id] as Record<string, number>
  return Object.keys(def).some((k) => Math.abs((cur[k] ?? 0) - (def[k] ?? 0)) > 1e-4)
}
