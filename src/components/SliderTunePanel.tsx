import { useEffect } from 'react'
import {
  DEFAULT_SLIDER_TUNE,
  isSliderTuneDirty,
  SLIDER_TUNE_KNOBS,
  SLIDER_TUNE_LABELS,
  type SliderTuneId,
} from '../editor/sliderTune'
import { useEditorStore } from '../state/editsStore'
import type { EditParams } from '../types/edits'
import { SliderControl } from './SliderControl'

type PanelProps = {
  activeId: SliderTuneId
  onClose: () => void
}

export function SliderTunePanel({ activeId, onClose }: PanelProps) {
  const sliderTune = useEditorStore((s) => s.sliderTune)
  const edits = useEditorStore((s) => s.edits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const setField = useEditorStore((s) => s.setSliderTuneField)
  const reset = useEditorStore((s) => s.resetSliderTune)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const knobs = SLIDER_TUNE_KNOBS[activeId]
  const values = sliderTune[activeId] as Record<string, number>
  const dirty = isSliderTuneDirty(activeId, sliderTune)

  return (
    <div className="panel-body slider-tune-panel" aria-labelledby="slider-tune-title">
      <div className="slider-tune-panel__head">
        <div>
          <h2 id="slider-tune-title">{SLIDER_TUNE_LABELS[activeId]}</h2>
          <p className="hint">Optional range and response controls.</p>
        </div>
        <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <SliderControl
        className="slider--tune-primary"
        label={`${SLIDER_TUNE_LABELS[activeId]} amount`}
        value={edits[activeId]}
        min={PRIMARY_SLIDER_CONFIG[activeId].min}
        max={PRIMARY_SLIDER_CONFIG[activeId].max}
        step={PRIMARY_SLIDER_CONFIG[activeId].step}
        format={PRIMARY_SLIDER_CONFIG[activeId].format}
        onChange={(next) => setEdits({ [activeId]: next } as Partial<EditParams>)}
      />
      <TuneVisualization
        id={activeId}
        values={values}
        amount={edits[activeId]}
      />
      {knobs.map((knob) => {
        const value = values[knob.key] ?? 0
        const def = DEFAULT_SLIDER_TUNE[activeId] as Record<string, number>
        return (
          <SliderControl
            key={knob.key}
            className="slider--tune"
            label={knob.label}
            hint={<span className="slider--tune__hint">{knob.hint}</span>}
            min={knob.min}
            max={knob.max}
            step={knob.step}
            value={value}
            format={formatTune}
            resetValue={def[knob.key] ?? 0}
            onChange={(next) => setField(activeId, knob.key, next)}
          />
        )
      })}
      <div className="slider-tune-panel__actions">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={!dirty}
          onClick={() => reset(activeId)}
        >
          Reset
        </button>
        <button type="button" className="btn btn--primary" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}

function formatTune(v: number): string {
  const a = Math.abs(v)
  if (a >= 10) return String(Math.round(v))
  return v.toFixed(2)
}

function TuneVisualization({
  id,
  values,
  amount,
}: {
  id: SliderTuneId
  values: Record<string, number>
  amount: number
}) {
  if (id === 'highlights' || id === 'whites') {
    return (
      <ZoneVisualization
        title="Affected tonal range"
        lo={values.zoneLo}
        hi={values.zoneHi}
        falloff={values.falloff}
        direction="high"
      />
    )
  }

  if (id === 'shadows' || id === 'blacks') {
    const base = id === 'blacks' ? { lo: 0.03, hi: 0.22 } : { lo: 0.08, hi: 0.52 }
    return (
      <ZoneVisualization
        title="Adaptive tonal range"
        subtitle="Preview shifts with the image"
        lo={base.lo + values.loBias}
        hi={base.hi + values.hiBias}
        falloff={values.falloff}
        direction="low"
      />
    )
  }

  if (id === 'exposure') {
    const previewAmount = Math.abs(amount) < 0.001 ? 1 : amount
    const gain = 2 ** (previewAmount * values.scale)
    return (
      <CurveVisualization
        title="Luminance response"
        subtitle={Math.abs(amount) < 0.001 ? 'Previewing at +1 EV' : undefined}
        map={(x) => Math.min(1, x * gain)}
      />
    )
  }

  if (id === 'contrast') {
    const previewAmount = Math.abs(amount) < 0.001 ? 25 : amount
    const pivot = Math.min(0.92, Math.max(0.08, values.pivot))
    const gamma = 2 ** (Math.max(-1, Math.min(1, previewAmount / 50)) * values.strength)
    return (
      <CurveVisualization
        title="Tone curve"
        subtitle={Math.abs(amount) < 0.001 ? 'Previewing at +25' : undefined}
        marker={pivot}
        map={(x) =>
          x <= pivot
            ? pivot * (Math.max(x / pivot, 0) ** gamma)
            : 1 - (1 - pivot) * (Math.max((1 - x) / (1 - pivot), 0) ** gamma)
        }
      />
    )
  }

  if (id === 'vibrance') {
    const previewAmount = Math.abs(amount) < 0.001 ? 50 : amount
    const strength = Math.max(-1, Math.min(1, previewAmount / 100))
    return (
      <CurveVisualization
        title="Saturation response"
        subtitle={Math.abs(amount) < 0.001 ? 'Previewing at +50' : undefined}
        colorful
        marker={values.floor}
        map={(x) => {
          const weight = smoothstep(values.floor, 1, x)
          return strength < 0
            ? x / (1 + -strength * 2 * weight)
            : x + (1 - x) * strength * weight * values.strength
        }}
      />
    )
  }

  if (id === 'saturation') {
    const previewAmount = Math.abs(amount) < 0.001 ? 50 : amount
    const scale = 1 + (previewAmount / 100) * values.scale
    return (
      <CurveVisualization
        title="Saturation response"
        subtitle={Math.abs(amount) < 0.001 ? 'Previewing at +50' : undefined}
        colorful
        map={(x) => Math.min(1, Math.max(0, x * scale))}
      />
    )
  }

  return (
    <div className={`tune-visual tune-visual--${id}`}>
      <div className="tune-visual__title">Response direction</div>
      <div className="tune-visual__color-axis" aria-hidden="true">
        <span />
        <i style={{ left: `${Math.min(100, Math.max(0, 50 + amount / 2))}%` }} />
      </div>
    </div>
  )
}

function ZoneVisualization({
  title,
  subtitle,
  lo,
  hi,
  falloff,
  direction,
}: {
  title: string
  subtitle?: string
  lo: number
  hi: number
  falloff: number
  direction: 'low' | 'high'
}) {
  const start = Math.min(1, Math.max(0, lo))
  const end = Math.min(1, Math.max(start + 0.02, hi))
  const samples = Array.from({ length: 41 }, (_, index) => {
    const x = index / 40
    const ramp = direction === 'high'
      ? smoothstep(start, end, x)
      : 1 - smoothstep(start, end, x)
    return Math.max(0, Math.min(1, ramp ** Math.max(0.2, falloff)))
  })
  const area = [
    'M 0 64',
    ...samples.map((weight, index) => `L ${(index / 40) * 260} ${64 - weight * 34}`),
    'L 260 64 Z',
  ].join(' ')

  return (
    <div className="tune-visual">
      <div className="tune-visual__title">
        <span>{title}</span>
        {subtitle ? <small>{subtitle}</small> : null}
      </div>
      <svg viewBox="0 0 260 72" role="img" aria-label={`${title} preview`}>
        <defs>
          <linearGradient id={`tone-ramp-${direction}`} x1="0" x2="1">
            <stop offset="0" stopColor="#050505" />
            <stop offset="0.5" stopColor="#777" />
            <stop offset="1" stopColor="#f5f5f5" />
          </linearGradient>
        </defs>
        <rect width="260" height="72" rx="7" fill={`url(#tone-ramp-${direction})`} />
        <path d={area} fill="rgba(77,159,255,.42)" />
        <line x1={start * 260} x2={start * 260} y1="0" y2="72" className="tune-visual__marker" />
        <line x1={end * 260} x2={end * 260} y1="0" y2="72" className="tune-visual__marker" />
        <text x="8" y="18">Shadows</text>
        <text x="130" y="18" textAnchor="middle">Midtones</text>
        <text x="252" y="18" textAnchor="end">Highlights</text>
      </svg>
    </div>
  )
}

function CurveVisualization({
  title,
  subtitle,
  map,
  marker,
  colorful = false,
}: {
  title: string
  subtitle?: string
  map: (input: number) => number
  marker?: number
  colorful?: boolean
}) {
  const points = Array.from({ length: 41 }, (_, index) => {
    const x = index / 40
    const y = Math.min(1, Math.max(0, map(x)))
    return `${8 + x * 244},${72 - y * 60}`
  }).join(' ')

  return (
    <div className="tune-visual">
      <div className="tune-visual__title">
        <span>{title}</span>
        {subtitle ? <small>{subtitle}</small> : null}
      </div>
      <svg
        className={colorful ? 'is-colorful' : ''}
        viewBox="0 0 260 80"
        role="img"
        aria-label={`${title} preview`}
      >
        <line x1="8" y1="72" x2="252" y2="12" className="tune-visual__reference" />
        {marker !== undefined ? (
          <line
            x1={8 + Math.min(1, Math.max(0, marker)) * 244}
            x2={8 + Math.min(1, Math.max(0, marker)) * 244}
            y1="8"
            y2="72"
            className="tune-visual__marker"
          />
        ) : null}
        <polyline points={points} className="tune-visual__curve" />
        <text x="8" y="77">Low</text>
        <text x="252" y="77" textAnchor="end">High</text>
      </svg>
    </div>
  )
}

function smoothstep(edge0: number, edge1: number, value: number) {
  if (edge1 <= edge0) return value < edge0 ? 0 : 1
  const x = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return x * x * (3 - 2 * x)
}

const PRIMARY_SLIDER_CONFIG: Record<
  SliderTuneId,
  {
    min: number
    max: number
    step: number
    format?: (value: number) => string
  }
> = {
  exposure: {
    min: -5,
    max: 5,
    step: 0.01,
    format: (value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`,
  },
  contrast: { min: -50, max: 50, step: 1 },
  highlights: { min: -100, max: 100, step: 1 },
  shadows: { min: -100, max: 100, step: 1 },
  whites: { min: -100, max: 100, step: 1 },
  blacks: { min: -100, max: 100, step: 1 },
  temp: { min: -100, max: 100, step: 1 },
  tint: { min: -100, max: 100, step: 1 },
  vibrance: { min: -100, max: 100, step: 1 },
  saturation: { min: -100, max: 100, step: 1 },
}
