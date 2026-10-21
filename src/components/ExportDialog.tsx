import { useState, type MutableRefObject } from 'react'
import type { GpuRenderer } from '../gpu/renderer'
import { isTauri, saveImageFile } from '../platform/tauri'
import { isFullCrop } from '../editor/crop'
import { isIdentityRotate, outputPixelSize, type RotateDeg } from '../editor/rotate'
import { useEditorStore } from '../state/editsStore'

type Props = {
  open: boolean
  onClose: () => void
  rendererRef: MutableRefObject<GpuRenderer | null>
}

export function ExportDialog({ open, onClose, rendererRef }: Props) {
  const image = useEditorStore((s) => s.image)
  const edits = useEditorStore((s) => s.edits)
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [quality, setQuality] = useState(0.92)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tauri = isTauri()

  if (!open) return null

  const exportImage = async () => {
    const renderer = rendererRef.current
    if (!renderer || !image) return
    setBusy(true)
    setError(null)
    try {
      const imageData = renderer.exportPixels(edits, false)
      const canvas = document.createElement('canvas')
      canvas.width = imageData.width
      canvas.height = imageData.height
      // Explicit sRGB — same working space as the WebGL preview
      const ctx = canvas.getContext('2d', { colorSpace: 'srgb' })
      if (!ctx) throw new Error('2D canvas unavailable')
      ctx.putImageData(imageData, 0, 0)

      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png'
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, format === 'jpeg' ? quality : undefined),
      )
      if (!blob) throw new Error('Encode failed')

      const base = image.name.replace(/\.[^.]+$/, '') || 'export'
      const filename = `${base}-edited.${format === 'jpeg' ? 'jpg' : 'png'}`

      if (tauri) {
        const saved = await saveImageFile(filename, blob, format)
        if (!saved) return
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = filename
        a.click()
        URL.revokeObjectURL(a.href)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Export</h2>
        <p className="hint">
          {image
            ? (() => {
                const rotate = (edits.rotate ?? 0) as RotateDeg
                const size = outputPixelSize(image.width, image.height, edits.crop, rotate)
                const full = isFullCrop(edits.crop)
                const rotated = !isIdentityRotate(rotate, edits.straighten ?? 0)
                const extra = [full ? 'full resolution' : 'cropped', rotated ? 'rotated' : null]
                  .filter(Boolean)
                  .join(' · ')
                return `${size.width} × ${size.height} · ${extra}`
              })()
            : 'No image loaded'}
        </p>
        <label className="field">
          <span>Format</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as 'jpeg' | 'png')}
          >
            <option value="jpeg">JPEG</option>
            <option value="png">PNG</option>
          </select>
        </label>
        {format === 'jpeg' && (
          <label className="slider">
            <span className="slider__meta">
              <span className="slider__label">Quality</span>
              <span className="slider__value">{Math.round(quality * 100)}</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.01}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
            />
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!image || busy}
            onClick={() => void exportImage()}
          >
            {busy ? 'Exporting…' : tauri ? 'Save…' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  )
}
