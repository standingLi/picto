import { applyCropAspect, CROP_ASPECTS, cropPixelSize, FULL_CROP, isFullCrop } from '../../editor/crop'
import { useEditorStore } from '../../state/editsStore'

export function CropPanel() {
  const image = useEditorStore((s) => s.image)
  const edits = useEditorStore((s) => s.edits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const cropAspect = useEditorStore((s) => s.cropAspect)
  const setCropAspect = useEditorStore((s) => s.setCropAspect)

  if (!image) {
    return (
      <div className="panel-body">
        <p className="hint">Open a photo to crop.</p>
      </div>
    )
  }

  const size = cropPixelSize(image.width, image.height, edits.crop)
  const full = isFullCrop(edits.crop)

  return (
    <div className="panel-body">
      <p className="hint">Drag the frame on the photo. Outside the crop is hidden after you leave this tab.</p>
      <div className="crop-size">
        {size.width} × {size.height}
        {full ? ' · full frame' : ''}
      </div>
      <p className="crop-aspect-label">Aspect</p>
      <div className="crop-aspects">
        {CROP_ASPECTS.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`crop-aspect${cropAspect === a.id ? ' is-active' : ''}`}
            onClick={() => {
              setCropAspect(a.id)
              if (a.id !== 'free') {
                setEdits({ crop: applyCropAspect(edits.crop, a.id, image.width, image.height) })
              }
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn btn--ghost crop-reset"
        disabled={full}
        onClick={() => {
          setEdits({ crop: { ...FULL_CROP } })
          setCropAspect('free')
        }}
      >
        Reset crop
      </button>
    </div>
  )
}
