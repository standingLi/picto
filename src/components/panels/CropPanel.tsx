import { useEffect } from 'react'
import { applyCropAspect, CROP_ASPECTS, FULL_CROP, isFullCrop } from '../../editor/crop'
import {
  isIdentityRotate,
  orientedSize,
  outputPixelSize,
  setRotate,
  stepRotation,
  type RotateDeg,
} from '../../editor/rotate'
import { useEditorStore } from '../../state/editsStore'
import { SliderControl } from '../SliderControl'

export function CropPanel() {
  const image = useEditorStore((s) => s.image)
  const edits = useEditorStore((s) => s.edits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const setActivePanel = useEditorStore((s) => s.setActivePanel)
  const cropAspect = useEditorStore((s) => s.cropAspect)
  const setCropAspect = useEditorStore((s) => s.setCropAspect)

  useEffect(() => {
    const confirmCrop = (event: KeyboardEvent) => {
      const focusedButton = event.target instanceof HTMLButtonElement ? event.target : null
      if (
        event.key !== 'Enter' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (focusedButton !== null && !focusedButton.classList.contains('tabs__btn'))
      ) {
        return
      }
      event.preventDefault()
      setActivePanel('basic')
    }

    window.addEventListener('keydown', confirmCrop)
    return () => window.removeEventListener('keydown', confirmCrop)
  }, [setActivePanel])

  if (!image) {
    return (
      <div className="panel-body">
        <p className="hint">Open a photo to crop or rotate.</p>
      </div>
    )
  }

  const rotate = (edits.rotate ?? 0) as RotateDeg
  const straighten = edits.straighten ?? 0
  const orient = orientedSize(image.width, image.height, rotate)
  const size = outputPixelSize(image.width, image.height, edits.crop, rotate)
  const full = isFullCrop(edits.crop)
  const identityRotate = isIdentityRotate(rotate, straighten)

  const applyStep = (quarterTurns: number) => {
    const next = stepRotation(rotate, edits.crop, quarterTurns)
    setEdits(next)
    if (quarterTurns % 2 !== 0 && cropAspect !== 'free' && cropAspect !== 'original' && cropAspect !== '1:1') {
      setCropAspect('free')
    }
  }

  return (
    <div className="panel-body">
      <div className="crop-size">
        {size.width} × {size.height}
        {full ? ' · full frame' : ''}
        {rotate !== 0 ? ` · ${rotate}°` : ''}
        {Math.abs(straighten) >= 0.05 ? ` · ${straighten > 0 ? '+' : ''}${straighten.toFixed(1)}°` : ''}
      </div>

      <p className="crop-aspect-label">Rotate</p>
      <div className="crop-rotate">
        <button
          type="button"
          className="crop-aspect"
          title="Rotate left 90°"
          aria-label="Rotate left 90 degrees"
          onClick={() => applyStep(-1)}
        >
          <RotateIcon dir="left" />
          90°
        </button>
        <button
          type="button"
          className="crop-aspect"
          title="Rotate 180°"
          aria-label="Rotate 180 degrees"
          onClick={() => applyStep(2)}
        >
          180°
        </button>
        <button
          type="button"
          className="crop-aspect"
          title="Rotate right 90°"
          aria-label="Rotate right 90 degrees"
          onClick={() => applyStep(1)}
        >
          <RotateIcon dir="right" />
          90°
        </button>
      </div>

      <SliderControl
        label="Straighten"
        value={straighten}
        min={-45}
        max={45}
        step={0.1}
        format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`}
        onChange={(value) => setEdits({ straighten: value })}
      />

      <p className="crop-aspect-label">Aspect</p>
      <div className="crop-aspects">
        {CROP_ASPECTS.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`crop-aspect${cropAspect === a.id ? ' is-active' : ''}`}
            onClick={() => {
              const nextAspect = a.id !== 'free' && cropAspect === a.id ? 'free' : a.id
              setCropAspect(nextAspect)
              if (nextAspect !== 'free') {
                setEdits({
                  crop: applyCropAspect(
                    edits.crop,
                    nextAspect,
                    orient.width,
                    orient.height,
                  ),
                })
              }
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div className="crop-reset-row">
        <button
          type="button"
          className="btn btn--ghost crop-reset"
          disabled={full}
          onClick={() => {
            setEdits({ crop: { ...FULL_CROP } })
            setCropAspect('free')
          }}
        >
          <ResetCropIcon />
          Reset crop
        </button>
        <button
          type="button"
          className="btn btn--ghost crop-reset"
          disabled={identityRotate}
          onClick={() => {
            const next = setRotate(rotate, 0, edits.crop)
            setEdits({ ...next, straighten: 0 })
          }}
        >
          <RotateIcon dir="left" />
          Reset rotate
        </button>
      </div>
      <button
        type="button"
        className="btn btn--primary crop-confirm"
        aria-keyshortcuts="Enter"
        onClick={() => setActivePanel('basic')}
      >
        Confirm crop
      </button>
    </div>
  )
}

function RotateIcon({ dir }: { dir: 'left' | 'right' }) {
  const flip = dir === 'left' ? 'scale(-1,1)' : undefined
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ transform: flip }}>
      <path
        d="M3 8a5 5 0 1 0 5-5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M8 1.5 10.2 4.2 7.2 5.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ResetCropIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M5 2v9a1 1 0 0 0 1 1h8M2 5h9a1 1 0 0 1 1 1v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M2 2v3h3M14 14h-3v-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
