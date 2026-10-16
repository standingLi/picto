import { useEffect } from 'react'
import {
  DEFAULT_SLIDER_TUNE,
  isSliderTuneDirty,
  SLIDER_TUNE_BLURBS,
  SLIDER_TUNE_IDS,
  SLIDER_TUNE_KNOBS,
  SLIDER_TUNE_LABELS,
  type SliderTuneId,
} from '../editor/sliderTune'
import { useEditorStore } from '../state/editsStore'

type ModalProps = {
  open: boolean
  activeId: SliderTuneId
  onSelect: (id: SliderTuneId) => void
  onClose: () => void
}

export function SliderTuneModal({ open, activeId, onSelect, onClose }: ModalProps) {
  const sliderTune = useEditorStore((s) => s.sliderTune)
  const setField = useEditorStore((s) => s.setSliderTuneField)
  const reset = useEditorStore((s) => s.resetSliderTune)
  const resetAll = useEditorStore((s) => s.resetAllSliderTunes)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const knobs = SLIDER_TUNE_KNOBS[activeId]
  const values = sliderTune[activeId] as Record<string, number>
  const dirty = isSliderTuneDirty(activeId, sliderTune)
  const anyDirty = SLIDER_TUNE_IDS.some((id) => isSliderTuneDirty(id, sliderTune))

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal--tune"
        role="dialog"
        aria-modal="true"
        aria-labelledby="slider-tune-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal--tune__head">
          <div className="modal--tune__head-copy">
            <h2 id="slider-tune-title">Advanced</h2>
            <p className="hint">Math and zones for every Basic slider.</p>
          </div>
          <div className="modal--tune__head-actions">
            <button
              type="button"
              className="btn btn--icon"
              disabled={!anyDirty}
              onClick={() => resetAll()}
              title="Reset all"
              aria-label="Reset all"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3.2 8a4.8 4.8 0 1 1 .9 2.85"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M3 5.2V8.4h3.2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="btn btn--icon"
              onClick={onClose}
              title="Close"
              aria-label="Close"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path
                  d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
        <div className="modal--tune__split">
          <div className="modal--tune__nav" role="tablist" aria-label="Sliders">
            {SLIDER_TUNE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === activeId}
                className={`modal--tune__tab${id === activeId ? ' is-active' : ''}${
                  isSliderTuneDirty(id, sliderTune) ? ' is-dirty' : ''
                }`}
                onClick={() => onSelect(id)}
              >
                {SLIDER_TUNE_LABELS[id]}
              </button>
            ))}
          </div>
          <div className="modal--tune__body">
            <div className="modal--tune__section-row">
              <p className="modal--tune__section">{SLIDER_TUNE_LABELS[activeId]}</p>
              <button
                type="button"
                className="btn btn--ghost modal--tune__reset"
                disabled={!dirty}
                onClick={() => reset(activeId)}
              >
                Reset
              </button>
            </div>
            <p className="modal--tune__blurb">{SLIDER_TUNE_BLURBS[activeId]}</p>
            {knobs.map((knob) => {
              const value = values[knob.key] ?? 0
              return (
                <label key={knob.key} className="slider slider--tune">
                  <span className="slider__meta">
                    <span className="slider__label">{knob.label}</span>
                    <span className="slider__value">{formatTune(value)}</span>
                  </span>
                  <input
                    type="range"
                    min={knob.min}
                    max={knob.max}
                    step={knob.step}
                    value={value}
                    onChange={(e) => setField(activeId, knob.key, Number(e.target.value))}
                    onDoubleClick={() => {
                      const def = DEFAULT_SLIDER_TUNE[activeId] as Record<string, number>
                      setField(activeId, knob.key, def[knob.key] ?? 0)
                    }}
                  />
                  <span className="slider--tune__hint">{knob.hint}</span>
                </label>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function formatTune(v: number): string {
  const a = Math.abs(v)
  if (a >= 10) return String(Math.round(v))
  return v.toFixed(2)
}
