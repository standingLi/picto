import type { MutableRefObject } from 'react'
import type { SliderTuneId } from '../../editor/sliderTune'
import type { GpuRenderer } from '../../gpu/renderer'
import {
  kelvinToTemp,
  tempToKelvin,
  WB_KELVIN_MAX,
  WB_KELVIN_MIN,
} from '../../gpu/wbKelvin'
import { useEditorStore } from '../../state/editsStore'
import { CollapsibleSection } from '../CollapsibleSection'
import { Histogram } from '../Histogram'
import { SliderControl } from '../SliderControl'
import { SliderTunePanel } from '../SliderTunePanel'

type Props = {
  rendererRef: MutableRefObject<GpuRenderer | null>
  tuneOpen: boolean
  tuneId: SliderTuneId
  onOpenTune: (id: SliderTuneId) => void
  onCloseTune: () => void
}

export function BasicPanel({
  rendererRef,
  tuneOpen,
  tuneId,
  onOpenTune,
  onCloseTune,
}: Props) {
  const edits = useEditorStore((s) => s.edits)
  const setEdits = useEditorStore((s) => s.setEdits)
  const eyedropperActive = useEditorStore((s) => s.eyedropperActive)
  const setEyedropperActive = useEditorStore((s) => s.setEyedropperActive)

  const kelvin = tempToKelvin(edits.temp)
  if (tuneOpen) {
    return <SliderTunePanel activeId={tuneId} onClose={onCloseTune} />
  }

  return (
    <div className="panel-body">
      <CollapsibleSection title="Histogram" className="panel-section--histogram">
        <Histogram rendererRef={rendererRef} />
      </CollapsibleSection>

      <CollapsibleSection title="White Balance">
        <div className="wb-row">
          <button
            type="button"
            className={`btn btn--ghost${eyedropperActive ? ' is-active' : ''}`}
            title="Click a gray or white to remove the color cast"
            aria-pressed={eyedropperActive}
            onClick={() => setEyedropperActive(!eyedropperActive)}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M9.2 2.6 13.4 6.8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M11.5 3.5 12.5 4.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M8.3 5.3 3.2 10.4v2.4h2.4l5.1-5.1"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {eyedropperActive ? 'Click neutral' : 'Pick neutral'}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            title="Restore the camera’s white balance"
            onClick={() => setEdits({ temp: 0, tint: 0 })}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect
                x="2.25"
                y="5.25"
                width="11.5"
                height="8"
                rx="1.5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <circle cx="8" cy="9.25" r="2.15" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M5.6 5.25 6.4 3.5h3.2l.8 1.75"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            Camera WB
          </button>
        </div>
        <SliderControl
          label="Temp (K)"
          value={kelvin}
          min={WB_KELVIN_MIN}
          max={WB_KELVIN_MAX}
          step={50}
          onChange={(k) => setEdits({ temp: kelvinToTemp(k) })}
          format={(v) => `${Math.round(v)} K`}
        />
        <SliderControl
          label="Tint"
          value={edits.tint}
          min={-100}
          max={100}
          onChange={(tint) => setEdits({ tint })}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Tone">
        <SliderControl
          label="Exposure"
          value={edits.exposure}
          min={-5}
          max={5}
          step={0.01}
          onChange={(exposure) => setEdits({ exposure })}
          format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
          onTune={() => onOpenTune('exposure')}
        />
        <SliderControl
          label="Contrast"
          value={edits.contrast}
          min={-50}
          max={50}
          onChange={(contrast) => setEdits({ contrast })}
          onTune={() => onOpenTune('contrast')}
        />
        <SliderControl
          label="Highlights"
          value={edits.highlights}
          min={-100}
          max={100}
          onChange={(highlights) => setEdits({ highlights })}
          onTune={() => onOpenTune('highlights')}
        />
        <SliderControl
          label="Shadows"
          value={edits.shadows}
          min={-100}
          max={100}
          onChange={(shadows) => setEdits({ shadows })}
          onTune={() => onOpenTune('shadows')}
        />
        <SliderControl
          label="Whites"
          value={edits.whites}
          min={-100}
          max={100}
          onChange={(whites) => setEdits({ whites })}
          onTune={() => onOpenTune('whites')}
        />
        <SliderControl
          label="Blacks"
          value={edits.blacks}
          min={-100}
          max={100}
          onChange={(blacks) => setEdits({ blacks })}
          onTune={() => onOpenTune('blacks')}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Presence">
        <SliderControl
          label="Vibrance"
          value={edits.vibrance}
          min={-100}
          max={100}
          onChange={(vibrance) => setEdits({ vibrance })}
          onTune={() => onOpenTune('vibrance')}
        />
        <SliderControl
          label="Saturation"
          value={edits.saturation}
          min={-100}
          max={100}
          onChange={(saturation) => setEdits({ saturation })}
          onTune={() => onOpenTune('saturation')}
        />
      </CollapsibleSection>
    </div>
  )
}
