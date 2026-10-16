import { useState } from 'react'
import { useEditorStore } from '../../state/editsStore'
import { HUE_BANDS, HUE_BAND_LABELS, type HueBand } from '../../types/edits'
import { CollapsibleSection } from '../CollapsibleSection'
import { SliderControl } from '../SliderControl'

export function HslPanel() {
  const hsl = useEditorStore((s) => s.edits.hsl)
  const patchEdits = useEditorStore((s) => s.patchEdits)
  const [band, setBand] = useState<HueBand>('reds')
  const current = hsl[band]

  const update = (key: 'hue' | 'sat' | 'lum', value: number) => {
    patchEdits((prev) => ({
      ...prev,
      hsl: {
        ...prev.hsl,
        [band]: { ...prev.hsl[band], [key]: value },
      },
    }))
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
