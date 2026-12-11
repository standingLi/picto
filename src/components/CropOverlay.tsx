import { useRef, type PointerEvent } from 'react'
import {
  dragCrop,
  uvAspectForRatio,
  type CropAspectId,
  type CropHandle,
  type CropRect,
} from '../editor/crop'

type Props = {
  crop: CropRect
  imageWidth: number
  imageHeight: number
  viewW: number
  viewH: number
  gutter: number
  aspectId: CropAspectId
  passthrough?: boolean
  onChange: (crop: CropRect) => void
}

const HANDLES: CropHandle[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']
const EDGES: CropHandle[] = ['n', 's', 'e', 'w']

function letterbox(
  viewW: number,
  viewH: number,
  gutter: number,
  imgW: number,
  imgH: number,
) {
  const boxW = Math.max(1, viewW - gutter)
  const scale = Math.min(boxW / imgW, viewH / imgH)
  const drawW = imgW * scale
  const drawH = imgH * scale
  return {
    left: (boxW - drawW) / 2,
    top: (viewH - drawH) / 2,
    drawW,
    drawH,
  }
}

function aspectUv(id: CropAspectId, imgW: number, imgH: number): number | null {
  if (id === 'free') return null
  if (id === 'original') return uvAspectForRatio('original', imgW, imgH)
  const [a, b] = id.split(':').map(Number)
  if (!a || !b) return null
  return uvAspectForRatio(a / b, imgW, imgH)
}

export function CropOverlay({
  crop,
  imageWidth,
  imageHeight,
  viewW,
  viewH,
  gutter,
  aspectId,
  passthrough,
  onChange,
}: Props) {
  const drag = useRef<{
    handle: CropHandle | 'move'
    start: CropRect
    u0: number
    v0: number
  } | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  const box = letterbox(viewW, viewH, gutter, imageWidth, imageHeight)
  const left = box.left + crop.x * box.drawW
  const top = box.top + crop.y * box.drawH
  const width = Math.max(1, crop.w * box.drawW)
  const height = Math.max(1, crop.h * box.drawH)

  const clientToUv = (clientX: number, clientY: number) => {
    const el = overlayRef.current
    if (!el) return { u: 0, v: 0 }
    const rect = el.getBoundingClientRect()
    const sx = rect.width / Math.max(1e-6, el.offsetWidth)
    const sy = rect.height / Math.max(1e-6, el.offsetHeight)
    const x = (clientX - rect.left) / sx
    const y = (clientY - rect.top) / sy
    return {
      u: (x - box.left) / Math.max(1e-6, box.drawW),
      v: (y - box.top) / Math.max(1e-6, box.drawH),
    }
  }

  const begin = (handle: CropHandle | 'move', e: PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const uv = clientToUv(e.clientX, e.clientY)
    drag.current = { handle, start: { ...crop }, u0: uv.u, v0: uv.v }
    overlayRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const uv = clientToUv(e.clientX, e.clientY)
    onChange(
      dragCrop(
        d.start,
        d.handle,
        uv.u - d.u0,
        uv.v - d.v0,
        aspectUv(aspectId, imageWidth, imageHeight),
      ),
    )
  }

  const onPointerUp = (e: PointerEvent) => {
    if (!drag.current) return
    overlayRef.current?.releasePointerCapture(e.pointerId)
    drag.current = null
  }

  return (
    <div
      ref={overlayRef}
      className={`crop-overlay${passthrough ? ' is-passthrough' : ''}`}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div
        className="crop-overlay__rect"
        style={{ left, top, width, height }}
        onPointerDown={(e) => begin('move', e)}
      >
        <span className="crop-overlay__grid" aria-hidden="true" />
        {EDGES.map((edge) => (
          <span
            key={`edge-${edge}`}
            className={`crop-overlay__edge crop-overlay__edge--${edge}`}
            aria-hidden="true"
            onPointerDown={(e) => begin(edge, e)}
          />
        ))}
        {HANDLES.map((h) => (
          <button
            key={h}
            type="button"
            className={`crop-overlay__handle crop-overlay__handle--${h}`}
            aria-label={`Resize crop ${h}`}
            onPointerDown={(e) => begin(h, e)}
          />
        ))}
      </div>
    </div>
  )
}
