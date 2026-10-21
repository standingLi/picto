import { useCallback, useEffect, useRef, useState } from 'react'
import type { GpuRenderer } from '../gpu/renderer'
import { formatCameraSummary, formatCameraTooltip } from '../decode/cameraInfo'
import { ACCEPT_ATTR, formatLabel, openImageFile } from '../decode/openImage'
import {
  fixTrafficLights,
  isTauri,
  onMenuExport,
  onMenuOpen,
  onFileDrop,
  onMenuReset,
  onOpenPaths,
  openPathAsFile,
  pickImageFile,
  startWindowDrag,
  takePendingOpenPaths,
  toggleWindowMaximize,
} from '../platform/tauri'
import { type RotateDeg, stepRotation } from '../editor/rotate'
import { isSliderTuneDirty, SLIDER_TUNE_IDS, type SliderTuneId } from '../editor/sliderTune'
import { useEditorStore, type PanelId } from '../state/editsStore'
import { BasicPanel } from './panels/BasicPanel'
import { CropPanel } from './panels/CropPanel'
import { CurvePanel } from './panels/CurvePanel'
import { HslPanel } from './panels/HslPanel'
import { ColorGradingPanel } from './panels/ColorGradingPanel'
import { ExportDialog } from './ExportDialog'
import { SliderTuneModal } from './SliderTunePanel'
import { Viewport } from './Viewport'

const PANELS: { id: PanelId; label: string }[] = [
  { id: 'basic', label: 'Basic' },
  { id: 'crop', label: 'Crop' },
  { id: 'curve', label: 'Curve' },
  { id: 'hsl', label: 'HSL' },
  { id: 'grading', label: 'Color' },
]

export function EditorShell() {
  const fileRef = useRef<HTMLInputElement>(null)
  const rendererRef = useRef<GpuRenderer | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [tuneOpen, setTuneOpen] = useState(false)
  const [tuneId, setTuneId] = useState<SliderTuneId>('exposure')
  const tauri = isTauri()

  const image = useEditorStore((s) => s.image)
  const loadProgress = useEditorStore((s) => s.loadProgress)
  const activePanel = useEditorStore((s) => s.activePanel)
  const error = useEditorStore((s) => s.error)
  const setActivePanel = useEditorStore((s) => s.setActivePanel)
  const setImage = useEditorStore((s) => s.setImage)
  const setLoadProgress = useEditorStore((s) => s.setLoadProgress)
  const setError = useEditorStore((s) => s.setError)
  const resetEdits = useEditorStore((s) => s.resetEdits)
  const setShowBefore = useEditorStore((s) => s.setShowBefore)
  const sidebarCollapsed = useEditorStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar)
  const setEdits = useEditorStore((s) => s.setEdits)
  const edits = useEditorStore((s) => s.edits)
  const sliderTune = useEditorStore((s) => s.sliderTune)
  const tuneDirty = SLIDER_TUNE_IDS.some((id) => isSliderTuneDirty(id, sliderTune))

  const openFile = useCallback(
    async (file: File) => {
      setError(null)
      try {
        const decoded = await openImageFile(file, setLoadProgress)
        setImage(decoded)
        setLoadProgress({ stage: 'ready', message: 'Ready', percent: 100 })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        setError(message)
        setLoadProgress({ stage: 'error', message, percent: 0 })
      }
    },
    [setError, setImage, setLoadProgress],
  )

  const handleResetEdits = useCallback(() => {
    resetEdits()
  }, [resetEdits])

  const requestOpen = useCallback(async () => {
    if (tauri) {
      try {
        const file = await pickImageFile()
        if (file) await openFile(file)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
      return
    }
    fileRef.current?.click()
  }, [openFile, setError, tauri])

  const openPath = useCallback(
    async (path: string) => {
      try {
        const file = await openPathAsFile(path)
        await openFile(file)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [openFile, setError],
  )

  useEffect(() => {
    if (!tauri) return
    const unsubs: Array<() => void> = []
    void onMenuOpen(() => {
      void requestOpen()
    }).then((u) => unsubs.push(u))
    void onMenuExport(() => {
      if (useEditorStore.getState().image) setExportOpen(true)
    }).then((u) => unsubs.push(u))
    void onMenuReset(() => {
      useEditorStore.getState().resetEdits()
    }).then((u) => unsubs.push(u))
    void onOpenPaths((paths) => {
      const first = paths[0]
      if (first) void openPath(first)
    }).then((u) => unsubs.push(u))
    void onFileDrop((paths) => {
      const first = paths[0]
      if (first) void openPath(first)
    }).then((u) => unsubs.push(u))
    // Finder may have launched us with a file before listeners were ready
    void takePendingOpenPaths().then((paths) => {
      const first = paths[0]
      if (first) void openPath(first)
    })
    // AppKit resets traffic lights after webview layout — re-apply from the UI side too.
    void fixTrafficLights()
    const t1 = window.setTimeout(() => void fixTrafficLights(), 100)
    const t2 = window.setTimeout(() => void fixTrafficLights(), 400)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      for (const u of unsubs) u()
    }
  }, [openPath, requestOpen, tauri])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement
      ) {
        return
      }

      // Space = pan (viewport); prevent page scroll
      if (e.code === 'Space') {
        e.preventDefault()
      }

      // Toggle control panel (Lightroom-style)
      if ((e.key === 'Tab' || e.code === 'Tab') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        toggleSidebar()
      }

      // Before / after — hold C or \ (Lightroom-style)
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        (e.key === 'c' || e.key === 'C' || e.key === '\\' || e.code === 'Backslash')
      ) {
        e.preventDefault()
        setShowBefore(true)
      }

      // Zoom shortcuts
      if ((e.metaKey || e.ctrlKey) && (e.key === '0' || e.code === 'Digit0')) {
        e.preventDefault()
        useEditorStore.getState().resetView()
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === '1' || e.code === 'Digit1')) {
        e.preventDefault()
        // Viewport listens via custom event for 100% (needs layout size)
        window.dispatchEvent(new CustomEvent('picto:zoom-100'))
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        window.dispatchEvent(new CustomEvent('picto:zoom-in'))
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === '-' || e.key === '_')) {
        e.preventDefault()
        window.dispatchEvent(new CustomEvent('picto:zoom-out'))
      }

      // Exposure nudge (no modifiers — avoids fighting zoom)
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === ']' || e.key === '}') {
          setEdits({ exposure: Math.min(5, edits.exposure + 0.1) })
        }
        if (e.key === '[' || e.key === '{') {
          setEdits({ exposure: Math.max(-5, edits.exposure - 0.1) })
        }
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault()
          setEdits(stepRotation((edits.rotate ?? 0) as RotateDeg, edits.crop, 1))
        }
        if (e.key === 'l' || e.key === 'L') {
          e.preventDefault()
          setEdits(stepRotation((edits.rotate ?? 0) as RotateDeg, edits.crop, -1))
        }
      }

      // Native menu handles ⌘O / ⌘E in Tauri; keep browser shortcuts.
      if (!tauri && (e.metaKey || e.ctrlKey) && e.key === 'o') {
        e.preventDefault()
        void requestOpen()
      }
      if (!tauri && (e.metaKey || e.ctrlKey) && e.key === 'e') {
        e.preventDefault()
        if (image) setExportOpen(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'c' || e.key === 'C' || e.key === '\\' || e.code === 'Backslash') {
        setShowBefore(false)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [edits.crop, edits.exposure, edits.rotate, image, requestOpen, setEdits, setShowBefore, tauri, toggleSidebar])

  const loading =
    loadProgress.stage === 'reading' ||
    loadProgress.stage === 'decoding' ||
    loadProgress.stage === 'uploading'

  return (
    <div
      className={`shell${tauri ? ' shell--tauri' : ''}${sidebarCollapsed ? ' shell--immersive' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (file) void openFile(file)
      }}
    >
      {!sidebarCollapsed && (
      <header
        className="topbar"
        data-tauri-drag-region
        onMouseDown={(e) => {
          if (!tauri || e.button !== 0) return
          const t = e.target as HTMLElement
          if (t.closest('button, a, input, select, label')) return
          if (e.detail === 2) {
            toggleWindowMaximize()
            return
          }
          startWindowDrag()
        }}
      >
        <div className="topbar__left">
          <button
            type="button"
            className="btn btn--icon"
            onClick={() => void requestOpen()}
            title="Open"
            aria-label="Open"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2.5 5.5V12a1.5 1.5 0 0 0 1.5 1.5h8A1.5 1.5 0 0 0 13.5 12V6.5A1.5 1.5 0 0 0 12 5H8.2L6.9 3.4A1 1 0 0 0 6.1 3H4A1.5 1.5 0 0 0 2.5 4.5v1Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className="btn btn--icon"
            disabled={!image}
            onClick={() => setExportOpen(true)}
            title="Export"
            aria-label="Export"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 2.5v7.2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M5.2 6.9 8 9.7l2.8-2.8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M3 10.5V12a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 13 12v-1.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className={`btn btn--icon${tuneDirty ? ' is-dirty' : ''}`}
            onClick={() => setTuneOpen(true)}
            title="Advanced configuration"
            aria-label="Advanced configuration"
            aria-pressed={tuneOpen}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3 5h10"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <path
                d="M3 11h10"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="6.25" cy="5" r="1.6" fill="currentColor" />
              <circle cx="10.25" cy="11" r="1.6" fill="currentColor" />
            </svg>
          </button>
        </div>
        <div className="topbar__drag" data-tauri-drag-region aria-hidden="true" />
        <div className="topbar__right">
          <div className="topbar__meta" data-tauri-drag-region>
            {image ? (
              <>
                <span className="pill" data-tauri-drag-region>
                  {formatLabel(image)}
                </span>
                <span className="topbar__name" title={image.name} data-tauri-drag-region>
                  {image.name}
                </span>
                <span className="topbar__dims" data-tauri-drag-region>
                  {image.width}×{image.height}
                </span>
                {image.camera && formatCameraSummary(image.camera) ? (
                  <span
                    className="topbar__camera"
                    title={formatCameraTooltip(image.camera)}
                    data-tauri-drag-region
                  >
                    {formatCameraSummary(image.camera)}
                  </span>
                ) : null}
              </>
            ) : (
              <span data-tauri-drag-region>Untitled</span>
            )}
          </div>
          <div className="topbar__tools">
            <button
              type="button"
              className="btn btn--icon"
              disabled={!image}
              onPointerDown={() => setShowBefore(true)}
              onPointerUp={() => setShowBefore(false)}
              onPointerLeave={() => setShowBefore(false)}
              title="Hold to compare (C)"
              aria-label="Compare before and after"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="3" width="5.5" height="10" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <rect x="8.5" y="3" width="5.5" height="10" rx="1" fill="currentColor" opacity="0.35" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="btn btn--icon"
              disabled={!image}
              onClick={handleResetEdits}
              title="Reset edits"
              aria-label="Reset edits"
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
          </div>
        </div>
      </header>
      )}

      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT_ATTR}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void openFile(file)
          e.target.value = ''
        }}
      />

      {sidebarCollapsed && tauri ? (
        <div
          className="shell__dragstrip"
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button !== 0) return
            if (e.detail === 2) {
              toggleWindowMaximize()
              return
            }
            startWindowDrag()
          }}
        />
      ) : null}

      <div className={`workspace${sidebarCollapsed ? ' workspace--sidebar-collapsed' : ''}`}>
        <Viewport rendererRef={rendererRef} onEmptyOpen={() => void requestOpen()} />

        <aside className={`sidebar${sidebarCollapsed ? ' sidebar--collapsed' : ''}`}>
          <button
            type="button"
            className="sidebar__grip"
            onClick={(e) => {
              toggleSidebar()
              e.currentTarget.blur()
            }}
            aria-label={sidebarCollapsed ? 'Show control panel' : 'Hide control panel'}
            aria-expanded={!sidebarCollapsed}
            aria-keyshortcuts="Tab"
          >
            <span className="sidebar__grip-bar" aria-hidden="true" />
            <span className="sidebar__tooltip" role="tooltip">
              {sidebarCollapsed ? 'Show panel' : 'Hide panel'}
              <kbd>Tab</kbd>
            </span>
          </button>
          {!sidebarCollapsed && (
            <>
              <nav className="tabs">
                {PANELS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`tabs__btn${activePanel === p.id ? ' is-active' : ''}`}
                    onClick={() => setActivePanel(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </nav>
              {activePanel === 'basic' && <BasicPanel rendererRef={rendererRef} />}
              {activePanel === 'crop' && <CropPanel />}
              {activePanel === 'curve' && <CurvePanel />}
              {activePanel === 'hsl' && <HslPanel />}
              {activePanel === 'grading' && <ColorGradingPanel />}
            </>
          )}
        </aside>
      </div>

      {loading && (
        <div className="toast toast--progress">
          <div className="toast__bar" style={{ width: `${loadProgress.percent}%` }} />
          <span>{loadProgress.message}</span>
        </div>
      )}
      {error && (
        <div className="toast toast--error" role="alert">
          {error}
          <button type="button" className="btn btn--ghost" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        rendererRef={rendererRef}
      />
      <SliderTuneModal
        open={tuneOpen}
        activeId={tuneId}
        onSelect={setTuneId}
        onClose={() => setTuneOpen(false)}
      />
    </div>
  )
}
