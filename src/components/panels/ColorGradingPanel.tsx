import { useCallback, useEffect, useRef, useState } from 'react'
import { parseCubeLut } from '../../gpu/cubeLut'
import { useEditorStore } from '../../state/editsStore'
import type { ColorWheel } from '../../types/edits'
import { CollapsibleSection } from '../CollapsibleSection'
import { SliderControl } from '../SliderControl'

function ColorWheelControl({
  label,
  value,
  onChange,
  onOpenRange,
}: {
  label: string
  value: ColorWheel
  onChange: (v: ColorWheel) => void
  onOpenRange?: () => void
}) {
  const wheelRef = useRef<HTMLDivElement>(null)
  const size = 120
  const cx = size / 2
  const cy = size / 2
  const r = size / 2 - 6
  const angle = ((value.hue - 90) * Math.PI) / 180
  const dist = (value.sat / 100) * r
  const px = cx + Math.cos(angle) * dist
  const py = cy + Math.sin(angle) * dist
  const pointRef = useRef({ x: px - cx, y: py - cy })
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  pointRef.current = { x: px - cx, y: py - cy }
  valueRef.current = value
  onChangeRef.current = onChange

  const setFromPoint = useCallback(
    (x: number, y: number) => {
      const distance = Math.hypot(x, y)
      const clampScale = distance > r ? r / distance : 1
      const clampedX = x * clampScale
      const clampedY = y * clampScale
      pointRef.current = { x: clampedX, y: clampedY }

      const sat = (Math.hypot(clampedX, clampedY) / r) * 100
      let hue = valueRef.current.hue
      if (sat > 0.0001) {
        hue = (Math.atan2(clampedY, clampedX) * 180) / Math.PI + 90
        if (hue < 0) hue += 360
      }
      onChangeRef.current({ hue, sat })
    },
    [r],
  )

  const setFromEvent = (clientX: number, clientY: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * size - cx
    const y = ((clientY - rect.top) / rect.height) * size - cy
    setFromPoint(x, y)
  }

  useEffect(() => {
    const wheel = wheelRef.current
    if (!wheel) return

    const moveWithTrackpad = (event: WheelEvent) => {
      if (document.activeElement !== wheel || event.ctrlKey) return
      event.preventDefault()
      event.stopPropagation()
      const scale = 0.04
      const point = pointRef.current
      setFromPoint(point.x - event.deltaX * scale, point.y - event.deltaY * scale)
    }

    wheel.addEventListener('wheel', moveWithTrackpad, { passive: false })
    return () => wheel.removeEventListener('wheel', moveWithTrackpad)
  }, [setFromPoint])

  return (
    <div
      ref={wheelRef}
      className="wheel"
      tabIndex={0}
      role="group"
      aria-label={`${label} color grading wheel`}
      title="Focus, then use two-finger scrolling to move the color point"
      onPointerDown={(event) => event.currentTarget.focus()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.blur()
      }}
    >
      <div className="wheel__head">
        <div className="wheel__label">{label}</div>
        {onOpenRange && (
          <button
            type="button"
            className="wheel__range-btn"
            onClick={onOpenRange}
            title="Adjust tonal ranges"
            aria-label={`Adjust ${label.toLowerCase()} tonal range`}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 3.5h10M2 7h10M2 10.5h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              <circle cx="5" cy="3.5" r="1.35" fill="currentColor" />
              <circle cx="9" cy="7" r="1.35" fill="currentColor" />
              <circle cx="6.5" cy="10.5" r="1.35" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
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
        H {Math.round(value.hue)}° · S {Math.round(value.sat)}
      </div>
    </div>
  )
}

function ColorRangePanel({
  open,
  shadowEnd,
  highlightStart,
  onChange,
  onClose,
}: {
  open: boolean
  shadowEnd: number
  highlightStart: number
  onChange: (range: { shadowEnd?: number; highlightStart?: number }) => void
  onClose: () => void
}) {
  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="color-range-panel" role="region" aria-labelledby="color-range-title">
      <div className="color-range__head">
        <div>
          <h2 id="color-range-title">Tonal ranges</h2>
          <p className="hint">Define where each color-grading zone applies.</p>
        </div>
        <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="color-range__preview" aria-hidden="true">
        <span className="color-range__zone color-range__zone--shadows">Shadows</span>
        <span className="color-range__zone color-range__zone--midtones">Midtones</span>
        <span className="color-range__zone color-range__zone--highlights">Highlights</span>
        <i style={{ left: `${shadowEnd}%` }} />
        <i style={{ left: `${highlightStart}%` }} />
      </div>

      <SliderControl
        label="Shadows end"
        value={shadowEnd}
        min={5}
        max={90}
        step={1}
        resetValue={45}
        format={(value) => `${Math.round(value)}%`}
        onChange={(value) => onChange({ shadowEnd: value })}
      />
      <SliderControl
        label="Highlights begin"
        value={highlightStart}
        min={10}
        max={95}
        step={1}
        resetValue={55}
        format={(value) => `${Math.round(value)}%`}
        onChange={(value) => onChange({ highlightStart: value })}
      />
      <div className="color-range__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => onChange({ shadowEnd: 45, highlightStart: 55 })}
        >
          Reset ranges
        </button>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

export function ColorGradingPanel({
  onDetailChange,
}: {
  onDetailChange?: (open: boolean) => void
}) {
  const [rangeOpen, setRangeOpen] = useState(false)
  const grading = useEditorStore((s) => s.edits.colorGrading)
  const lutStrength = useEditorStore((s) => s.edits.lutStrength)
  const cubeLutName = useEditorStore((s) => s.cubeLutName)
  const patchEdits = useEditorStore((s) => s.patchEdits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const setCubeLut = useEditorStore((s) => s.setCubeLut)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    onDetailChange?.(rangeOpen)
    return () => onDetailChange?.(false)
  }, [onDetailChange, rangeOpen])

  const setWheel = (
    key: 'shadows' | 'midtones' | 'highlights' | 'global',
    wheel: ColorWheel,
  ) => {
    patchEdits((prev) => ({
      ...prev,
      colorGrading: { ...prev.colorGrading, [key]: wheel },
    }))
  }

  if (rangeOpen) {
    return (
      <div className="panel-body panel-body--color-range">
        <ColorRangePanel
          open
          shadowEnd={grading.shadowEnd ?? 45}
          highlightStart={grading.highlightStart ?? 55}
          onChange={(range) =>
            patchEdits((prev) => ({
              ...prev,
              colorGrading: { ...prev.colorGrading, ...range },
            }))
          }
          onClose={() => setRangeOpen(false)}
        />
      </div>
    )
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
            onOpenRange={() => setRangeOpen(true)}
          />
          <ColorWheelControl
            label="Midtones"
            value={grading.midtones}
            onChange={(v) => setWheel('midtones', v)}
            onOpenRange={() => setRangeOpen(true)}
          />
          <ColorWheelControl
            label="Highlights"
            value={grading.highlights}
            onChange={(v) => setWheel('highlights', v)}
            onOpenRange={() => setRangeOpen(true)}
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
