import { useEffect, useState } from 'react'
import { useEditorStore } from '../../state/editsStore'
import {
  DEFAULT_HSL_RANGES,
  HUE_BANDS,
  HUE_BAND_LABELS,
  type HslBand,
  type HueBand,
} from '../../types/edits'
import { CollapsibleSection } from '../CollapsibleSection'
import { SliderControl } from '../SliderControl'

export function HslPanel({
  onDetailChange,
}: {
  onDetailChange?: (open: boolean) => void
}) {
  const hsl = useEditorStore((s) => s.edits.hsl)
  const patchEdits = useEditorStore((s) => s.patchEdits)
  const [band, setBand] = useState<HueBand>('reds')
  const [rangeOpen, setRangeOpen] = useState(false)
  const current = {
    ...hsl[band],
    center: hsl[band].center ?? DEFAULT_HSL_RANGES[band].center,
    width: hsl[band].width ?? DEFAULT_HSL_RANGES[band].width,
    softness: hsl[band].softness ?? 100,
  }

  useEffect(() => {
    onDetailChange?.(rangeOpen)
    return () => onDetailChange?.(false)
  }, [onDetailChange, rangeOpen])

  const update = (key: keyof HslBand, value: number) => {
    patchEdits((prev) => ({
      ...prev,
      hsl: {
        ...prev.hsl,
        [band]: { ...prev.hsl[band], [key]: value },
      },
    }))
  }

  if (rangeOpen) {
    return (
      <HslRangePanel
        band={band}
        value={current}
        onChange={update}
        onClose={() => setRangeOpen(false)}
      />
    )
  }

  return (
    <div className="panel-body">
      <CollapsibleSection title="HSL / Color Mixer">
        <div className="band-grid">
          {HUE_BANDS.map((b) => (
            <button
              key={b}
              type="button"
              className={`band-chip band-chip--${b}${band === b ? ' is-active' : ''}`}
              onClick={() => setBand(b)}
            >
              <span className="band-chip__dot" aria-hidden="true" />
              {HUE_BAND_LABELS[b]}
            </button>
          ))}
        </div>
        <div className="hsl-band-tools">
          <span>{HUE_BAND_LABELS[band]} target range</span>
          <button
            type="button"
            className="btn btn--icon"
            onClick={() => setRangeOpen(true)}
            title={`Configure ${HUE_BAND_LABELS[band]} range`}
            aria-label={`Configure ${HUE_BAND_LABELS[band]} range`}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 5h10M3 11h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="6.25" cy="5" r="1.6" fill="currentColor" />
              <circle cx="10.25" cy="11" r="1.6" fill="currentColor" />
            </svg>
          </button>
        </div>
        <SliderControl
          label="Hue"
          value={current.hue}
          min={-100}
          max={100}
          onChange={(v) => update('hue', v)}
        />
        <SliderControl
          label="Saturation"
          value={current.sat}
          min={-100}
          max={100}
          onChange={(v) => update('sat', v)}
        />
        <SliderControl
          label="Luminance"
          value={current.lum}
          min={-100}
          max={100}
          onChange={(v) => update('lum', v)}
        />
      </CollapsibleSection>
    </div>
  )
}

function HslRangePanel({
  band,
  value,
  onChange,
  onClose,
}: {
  band: HueBand
  value: HslBand
  onChange: (key: keyof HslBand, value: number) => void
  onClose: () => void
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const center = ((value.center % 360) + 360) % 360
  const half = value.width / 2
  const start = (center - half + 360) % 360
  const end = (center + half) % 360
  const segments = start <= end
    ? [{ left: start / 3.6, width: (end - start) / 3.6 }]
    : [
        { left: start / 3.6, width: (360 - start) / 3.6 },
        { left: 0, width: end / 3.6 },
      ]

  const reset = () => {
    onChange('center', DEFAULT_HSL_RANGES[band].center)
    onChange('width', DEFAULT_HSL_RANGES[band].width)
    onChange('softness', 100)
  }

  return (
    <div className="panel-body hsl-range-panel">
      <div className="hsl-range-panel__head">
        <div>
          <h2>{HUE_BAND_LABELS[band]} range</h2>
          <p className="hint">Choose which colors this band affects.</p>
        </div>
        <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="hsl-range-visual" aria-label="Selected hue range preview">
        {segments.map((segment, index) => (
          <span
            key={index}
            style={{
              left: `${segment.left}%`,
              width: `${segment.width}%`,
              opacity: 0.35 + value.softness * 0.0045,
            }}
          />
        ))}
        <i style={{ left: `${center / 3.6}%` }} />
      </div>
      <div className="hsl-range-visual__labels" aria-hidden="true">
        <span>Red</span>
        <span>Green</span>
        <span>Blue</span>
        <span>Red</span>
      </div>
      <SliderControl
        label="Center"
        value={center}
        min={0}
        max={359}
        format={(next) => `${Math.round(next)}°`}
        onChange={(next) => onChange('center', next)}
      />
      <SliderControl
        label="Width"
        value={value.width}
        min={10}
        max={180}
        format={(next) => `${Math.round(next)}°`}
        onChange={(next) => onChange('width', next)}
      />
      <SliderControl
        label="Softness"
        value={value.softness}
        min={0}
        max={100}
        format={(next) => `${Math.round(next)}%`}
        onChange={(next) => onChange('softness', next)}
      />
      <div className="hsl-range-panel__actions">
        <button type="button" className="btn btn--ghost" onClick={reset}>Reset</button>
        <button type="button" className="btn btn--primary" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
