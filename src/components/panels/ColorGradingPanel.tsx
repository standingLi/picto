import { useRef } from 'react'
import { parseCubeLut } from '../../gpu/cubeLut'
import { useEditorStore } from '../../state/editsStore'
import type { ColorWheel } from '../../types/edits'
import { CollapsibleSection } from '../CollapsibleSection'
import { SliderControl } from '../SliderControl'

function ColorWheelControl({
  label,
  value,
  onChange,
}: {
  label: string
  value: ColorWheel
  onChange: (v: ColorWheel) => void
}) {
  const size = 120
  const cx = size / 2
  const cy = size / 2
  const r = size / 2 - 6
  const angle = ((value.hue - 90) * Math.PI) / 180
  const dist = (value.sat / 100) * r
  const px = cx + Math.cos(angle) * dist
  const py = cy + Math.sin(angle) * dist

  const setFromEvent = (clientX: number, clientY: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * size - cx
    const y = ((clientY - rect.top) / rect.height) * size - cy
    const sat = Math.min(100, (Math.hypot(x, y) / r) * 100)
    let hue = (Math.atan2(y, x) * 180) / Math.PI + 90
    if (hue < 0) hue += 360
    onChange({ hue: Math.round(hue), sat: Math.round(sat) })
  }

  return (
    <div className="wheel">
      <div className="wheel__label">{label}</div>
      <div
        className="wheel__pad"
        style={{ width: size, height: size }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setFromEvent(e.clientX, e.clientY, e.currentTarget)
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1) return
          setFromEvent(e.clientX, e.clientY, e.currentTarget)
        }}
        onDoubleClick={() => onChange({ hue: 0, sat: 0 })}
      >
        <div className="wheel__fill" />
        <div className="wheel__soft" />
        <div
          className="wheel__knob"
          style={{ left: px, top: py }}
        />
      </div>
      <div className="wheel__meta">
        H {value.hue}° · S {value.sat}
      </div>
    </div>
  )
}

export function ColorGradingPanel() {
  const grading = useEditorStore((s) => s.edits.colorGrading)
  const lutStrength = useEditorStore((s) => s.edits.lutStrength)
  const cubeLutName = useEditorStore((s) => s.cubeLutName)
  const patchEdits = useEditorStore((s) => s.patchEdits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const setCubeLut = useEditorStore((s) => s.setCubeLut)
  const fileRef = useRef<HTMLInputElement>(null)

  const setWheel = (
    key: 'shadows' | 'midtones' | 'highlights' | 'global',
    wheel: ColorWheel,
  ) => {
    patchEdits((prev) => ({
      ...prev,
      colorGrading: { ...prev.colorGrading, [key]: wheel },
    }))
  }

  return (
    <div className="panel-body">
      <CollapsibleSection title="Color Grading">
        <div className="wheels">
          <ColorWheelControl
            label="Global"
            value={grading.global}
            onChange={(v) => setWheel('global', v)}
          />
          <ColorWheelControl
            label="Shadows"
            value={grading.shadows}
            onChange={(v) => setWheel('shadows', v)}
          />
          <ColorWheelControl
            label="Midtones"
            value={grading.midtones}
            onChange={(v) => setWheel('midtones', v)}
          />
          <ColorWheelControl
            label="Highlights"
            value={grading.highlights}
            onChange={(v) => setWheel('highlights', v)}
          />
        </div>
        <SliderControl
          label="Global Luma"
          value={grading.globalLum}
          min={-100}
          max={100}
          onChange={(globalLum) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, globalLum },
            }))
          }
        />
        <SliderControl
          label="Shadows Luma"
          value={grading.shadowsLum}
          min={-100}
          max={100}
          onChange={(shadowsLum) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, shadowsLum },
            }))
          }
        />
        <SliderControl
          label="Midtones Luma"
          value={grading.midtonesLum}
          min={-100}
          max={100}
          onChange={(midtonesLum) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, midtonesLum },
            }))
          }
        />
        <SliderControl
          label="Highlights Luma"
          value={grading.highlightsLum}
          min={-100}
          max={100}
          onChange={(highlightsLum) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, highlightsLum },
            }))
          }
        />
        <SliderControl
          label="Blending"
          value={grading.blending}
          min={0}
          max={100}
          onChange={(blending) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, blending },
            }))
          }
        />
        <SliderControl
          label="Balance"
          value={grading.balance}
          min={-100}
          max={100}
          onChange={(balance) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, balance },
            }))
          }
        />
      </CollapsibleSection>

      <CollapsibleSection title="3D LUT">
        <p className="hint">Load a .cube LUT (Resolve / ACR style)</p>
        <input
          ref={fileRef}
          type="file"
          accept=".cube,text/plain"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              const text = await file.text()
              const lut = parseCubeLut(text)
              setCubeLut(lut, file.name)
            } catch (err) {
              useEditorStore
                .getState()
                .setError(err instanceof Error ? err.message : String(err))
            }
          }}
        />
        <div className="wb-row">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => fileRef.current?.click()}
          >
            {cubeLutName ? 'Replace LUT…' : 'Load .cube…'}
          </button>
          {cubeLutName && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setCubeLut(null)}
            >
              Clear
            </button>
          )}
        </div>
        {cubeLutName && <p className="hint">Loaded: {cubeLutName}</p>}
        <SliderControl
          label="LUT Amount"
          value={lutStrength}
          min={0}
          max={100}
          onChange={(v) => setEdits({ lutStrength: v })}
        />
      </CollapsibleSection>
    </div>
  )
}
