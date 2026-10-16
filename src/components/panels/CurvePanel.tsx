import { useCallback, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useEditorStore } from '../../state/editsStore'
import { sampleCurve } from '../../gpu/curveLut'
import type { CurveChannel, CurvePoint } from '../../types/edits'
import { createDefaultEdits, defaultCurve } from '../../types/edits'
import { CollapsibleSection } from '../CollapsibleSection'

const W = 220
const H = 160
const PAD = 8

const CHANNELS: { id: CurveChannel; label: string }[] = [
  { id: 'rgb', label: 'RGB' },
  { id: 'red', label: 'R' },
  { id: 'green', label: 'G' },
  { id: 'blue', label: 'B' },
]

function curveKey(ch: CurveChannel): 'curve' | 'curveRed' | 'curveGreen' | 'curveBlue' {
  if (ch === 'red') return 'curveRed'
  if (ch === 'green') return 'curveGreen'
  if (ch === 'blue') return 'curveBlue'
  return 'curve'
}

function toSvg(p: CurvePoint): { x: number; y: number } {
  return {
    x: PAD + p.x * (W - PAD * 2),
    y: PAD + (1 - p.y) * (H - PAD * 2),
  }
}

function fromSvg(x: number, y: number): CurvePoint {
  return {
    x: Math.min(1, Math.max(0, (x - PAD) / (W - PAD * 2))),
    y: Math.min(1, Math.max(0, 1 - (y - PAD) / (H - PAD * 2))),
  }
}

export function CurvePanel() {
  const edits = useEditorStore((s) => s.edits)
  const patchEdits = useEditorStore((s) => s.patchEdits)
  const [channel, setChannel] = useState<CurveChannel>('rgb')
  const svgRef = useRef<SVGSVGElement>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  const key = curveKey(channel)
  const curve = edits[key]

  const pathD = useMemo(() => {
    const samples = sampleCurve(curve, 64)
    const parts: string[] = []
    for (let i = 0; i < samples.length; i++) {
      const p = toSvg({ x: i / (samples.length - 1), y: samples[i]! })
      parts.push(`${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    }
    return parts.join(' ')
  }, [curve])

  const setCurve = useCallback(
    (next: CurvePoint[]) => {
      patchEdits((prev) => ({ ...prev, [key]: next }))
    },
    [key, patchEdits],
  )

  const clientToLocal = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    }
  }

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (dragIndex === null) return
    const local = clientToLocal(e.clientX, e.clientY)
    const pt = fromSvg(local.x, local.y)
    const next = curve.map((p, i) => {
      if (i !== dragIndex) return p
      if (i === 0) return { x: 0, y: pt.y }
      if (i === curve.length - 1) return { x: 1, y: pt.y }
      const minX = curve[i - 1]!.x + 0.02
      const maxX = curve[i + 1]!.x - 0.02
      return { x: Math.min(maxX, Math.max(minX, pt.x)), y: pt.y }
    })
    setCurve(next)
  }

  return (
    <div className="panel-body">
      <CollapsibleSection title="Tone Curve">
        <div className="curve-channels">
          {CHANNELS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`curve-ch curve-ch--${c.id}${channel === c.id ? ' is-active' : ''}`}
              onClick={() => setChannel(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="hint">Drag points · double-click empty to add · Reset restores linear</p>
        <svg
          ref={svgRef}
          className={`curve-svg curve-svg--${channel}`}
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={onPointerMove}
          onPointerUp={() => setDragIndex(null)}
          onPointerLeave={() => setDragIndex(null)}
          onDoubleClick={(e) => {
            const local = clientToLocal(e.clientX, e.clientY)
            const pt = fromSvg(local.x, local.y)
            const next = [...curve, pt].sort((a, b) => a.x - b.x)
            setCurve(next)
          }}
        >
          <rect x={PAD} y={PAD} width={W - PAD * 2} height={H - PAD * 2} className="curve-bg" />
          <line
            x1={PAD}
            y1={H - PAD}
            x2={W - PAD}
            y2={PAD}
            className="curve-diag"
          />
          <path d={pathD} className="curve-path" />
          {curve.map((p, i) => {
            const s = toSvg(p)
            return (
              <circle
                key={i}
                cx={s.x}
                cy={s.y}
                r={5}
                className="curve-point"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDragIndex(i)
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  if (i === 0 || i === curve.length - 1) return
                  setCurve(curve.filter((_, j) => j !== i))
                }}
              />
            )
          })}
        </svg>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            const linear = defaultCurve()
            if (channel === 'rgb') {
              patchEdits((prev) => ({ ...prev, curve: linear }))
            } else {
              setCurve(linear)
            }
          }}
        >
          Reset {channel === 'rgb' ? 'RGB' : channel} curve
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            const d = createDefaultEdits()
            patchEdits((prev) => ({
              ...prev,
              curve: d.curve,
              curveRed: d.curveRed,
              curveGreen: d.curveGreen,
              curveBlue: d.curveBlue,
            }))
          }}
        >
          Reset all curves
        </button>
      </CollapsibleSection>
    </div>
  )
}
