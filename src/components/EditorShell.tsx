import { useCallback, useEffect, useRef, useState } from 'react'
import type { GpuRenderer } from '../gpu/renderer'
import { formatCameraSummary, formatCameraTooltip } from '../decode/cameraInfo'
import { ACCEPT_ATTR, openImageFile } from '../decode/openImage'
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
import type { SliderTuneId } from '../editor/sliderTune'
import { useEditorStore, type PanelId } from '../state/editsStore'
import { BasicPanel } from './panels/BasicPanel'
import { CropPanel } from './panels/CropPanel'
import { CurvePanel } from './panels/CurvePanel'
import { HslPanel } from './panels/HslPanel'
import { ColorGradingPanel } from './panels/ColorGradingPanel'
import { ExportDialog } from './ExportDialog'
import { Viewport } from './Viewport'
import { HistoryDrawer } from './HistoryDrawer'
import { CompareToolbar } from './CompareToolbar'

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
  const [gradingDetailOpen, setGradingDetailOpen] = useState(false)
  const [hslDetailOpen, setHslDetailOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [bookmarkNotice, setBookmarkNotice] = useState<string | null>(null)
  const [fileInfoOpen, setFileInfoOpen] = useState(false)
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
  const setSidebarCollapsed = useEditorStore((s) => s.setSidebarCollapsed)
  const compareEnabled = useEditorStore((s) => s.compareEnabled)
  const setCompareEnabled = useEditorStore((s) => s.setCompareEnabled)
  const setEdits = useEditorStore((s) => s.setEdits)
  const edits = useEditorStore((s) => s.edits)
  const history = useEditorStore((s) => s.history)
  const historyIndex = useEditorStore((s) => s.historyIndex)
  const toggleHistoryBookmark = useEditorStore((s) => s.toggleHistoryBookmark)
  const currentHistoryEntry = history[historyIndex]
  const sidebarDetailOpen =
    (activePanel === 'basic' && tuneOpen) ||
    (activePanel === 'grading' && gradingDetailOpen) ||
    (activePanel === 'hsl' && hslDetailOpen)

  const toggleCurrentBookmark = useCallback(() => {
    if (!currentHistoryEntry) return
    const adding = !currentHistoryEntry.bookmarked
    toggleHistoryBookmark(currentHistoryEntry.id)
    setBookmarkNotice(adding ? 'Bookmarked' : 'Bookmark removed')
  }, [currentHistoryEntry, toggleHistoryBookmark])

  useEffect(() => {
    if (!bookmarkNotice) return
    const timeout = window.setTimeout(() => setBookmarkNotice(null), 1400)
    return () => window.clearTimeout(timeout)
  }, [bookmarkNotice])

  useEffect(() => {
    if (compareEnabled && activePanel === 'crop') {
      setActivePanel('basic')
    }
  }, [activePanel, compareEnabled, setActivePanel])

  const openFile = useCallback(
    async (file: File) => {
      setError(null)
      try {
        const decoded = await openImageFile(file, setLoadProgress)
        setFileInfoOpen(false)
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
    function fileFromPayload(data: unknown): File | null {
      if (!data || typeof data !== 'object') return null
      const rec = data as Record<string, unknown>
      if (rec.type !== 'picto:open-file') return null
      const name = typeof rec.name === 'string' ? rec.name : 'image.jpg'
      const mime = typeof rec.mime === 'string' ? rec.mime : 'image/jpeg'
      if (rec.buffer instanceof ArrayBuffer) {
        return new File([rec.buffer], name, { type: mime })
      }
      if (ArrayBuffer.isView(rec.buffer)) {
        const view = rec.buffer as ArrayBufferView
        const copy = new Uint8Array(view.byteLength)
        copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
        return new File([copy], name, { type: mime })
      }
      return null
    }

    function onMessage(event: MessageEvent) {
      const file = fileFromPayload(event.data)
      if (file) void openFile(file)
    }
    window.addEventListener('message', onMessage)

    const src = new URLSearchParams(window.location.search).get('src')
    if (src) {
      void (async () => {
        try {
          const res = await fetch(src)
          if (!res.ok) return
          const blob = await res.blob()
          const name = decodeURIComponent(src.split('/').pop() || 'image.jpg')
          await openFile(
            new File([blob], name, { type: blob.type || 'image/jpeg' }),
          )
        } catch {
          /* parent postMessage is the fallback */
        }
      })()
    }

    return () => window.removeEventListener('message', onMessage)
  }, [openFile])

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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          useEditorStore.getState().redo()
        } else {
          useEditorStore.getState().undo()
        }
        return
      }

      const t = e.target
      if (
        (t instanceof HTMLInputElement && t.type !== 'range') ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement
      ) {
        return
      }

      // Space = pan (viewport); prevent page scroll
      if (e.code === 'Space') {
        e.preventDefault()
      }

      // Toggle the editing UI
      if (e.code === 'KeyT' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        toggleSidebar()
      }

      if (image && e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        setCompareEnabled(false)
        setHistoryOpen((open) => {
          const next = !open
          if (next) setSidebarCollapsed(false)
          return next
        })
      }

      if (
        image &&
        currentHistoryEntry &&
        !e.repeat &&
        e.code === 'KeyM' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault()
        toggleCurrentBookmark()
      }

      if (image && !e.repeat && e.code === 'KeyP' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        setShowBefore(false)
        setHistoryOpen(false)
        setCompareEnabled(!compareEnabled)
      }

      if (e.key === 'Escape' && compareEnabled) {
        e.preventDefault()
        setCompareEnabled(false)
      }

      // Peek Original — hold C or \
      if (
        !compareEnabled &&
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
        if (e.code === 'KeyR' && e.shiftKey) {
          e.preventDefault()
          setEdits(stepRotation((edits.rotate ?? 0) as RotateDeg, edits.crop, 1))
        } else if (e.code === 'KeyR' && image && !e.repeat) {
          e.preventDefault()
          handleResetEdits()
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
  }, [compareEnabled, currentHistoryEntry, edits.crop, edits.exposure, edits.rotate, handleResetEdits, image, requestOpen, setCompareEnabled, setEdits, setShowBefore, tauri, toggleCurrentBookmark, toggleSidebar])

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
            className={`btn btn--icon${fileInfoOpen ? ' is-active' : ''}`}
            disabled={!image}
            onClick={() => setFileInfoOpen((open) => !open)}
            title="Image information"
            aria-label="Toggle image information"
            aria-pressed={fileInfoOpen}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
              <path d="M8 7.2v3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="8" cy="5" r=".8" fill="currentColor" />
            </svg>
          </button>
          {fileInfoOpen && image ? (
            <div className="topbar__meta" data-tauri-drag-region>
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
            </div>
          ) : null}
        </div>
        <div className="topbar__drag" data-tauri-drag-region aria-hidden="true" />
        <div className="topbar__right">
          <button
              type="button"
              className={`btn btn--icon bookmark-toggle${currentHistoryEntry?.bookmarked ? ' is-active' : ''}`}
              disabled={!image || !currentHistoryEntry}
              onClick={toggleCurrentBookmark}
              title={
                currentHistoryEntry?.bookmarked
                  ? 'Remove bookmark (M)'
                  : 'Bookmark current state (M)'
              }
              aria-label={
                currentHistoryEntry?.bookmarked
                  ? 'Remove bookmark from current state'
                  : 'Bookmark current state'
              }
              aria-keyshortcuts="M"
              aria-pressed={Boolean(currentHistoryEntry?.bookmarked)}
            >
              <svg width="9" height="11" viewBox="0 0 12 14" fill="none" aria-hidden="true">
                <path
                  d="M2 1.25h8a.75.75 0 0 1 .75.75v10.5L6 9.65 1.25 12.5V2A.75.75 0 0 1 2 1.25Z"
                  fill={currentHistoryEntry?.bookmarked ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
              </svg>
          </button>
          <div className="topbar__tools">
            <button
              type="button"
              className={`btn btn--icon${historyOpen ? ' is-active' : ''}`}
              disabled={!image}
              onClick={() => {
                setCompareEnabled(false)
                setHistoryOpen((open) => {
                  const next = !open
                  if (next) setSidebarCollapsed(false)
                  return next
                })
              }}
              title="History (H)"
              aria-label="Open edit history"
              aria-keyshortcuts="H"
              aria-pressed={historyOpen}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.2 8a4.8 4.8 0 1 1 1.1 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M3 4.8V8h3.2M8 5.2V8l2 1.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              className="btn btn--icon"
              disabled={!image || compareEnabled}
              onPointerDown={(event) => {
                if (event.button === 0) setShowBefore(true)
              }}
              onPointerUp={() => setShowBefore(false)}
              onPointerLeave={() => setShowBefore(false)}
              onPointerCancel={() => setShowBefore(false)}
              title="Peek Original (hold C)"
              aria-label="Peek Original"
              aria-keyshortcuts="C"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M1.8 8s2.25-4 6.2-4 6.2 4 6.2 4-2.25 4-6.2 4S1.8 8 1.8 8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            <button
              type="button"
              className={`btn btn--icon${compareEnabled ? ' is-active' : ''}`}
              disabled={!image}
              onClick={() => {
                setHistoryOpen(false)
                setShowBefore(false)
                setCompareEnabled(!compareEnabled)
              }}
              title="Parallel Compare (P)"
              aria-label="Toggle Parallel Compare"
              aria-keyshortcuts="P"
              aria-pressed={compareEnabled}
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
              title="Reset edits (R)"
              aria-label="Reset edits"
              aria-keyshortcuts="R"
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

      {bookmarkNotice && (
        <div className="bookmark-notice" role="status">
          <svg width="10" height="12" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true">
            <path d="M2 1.25h8a.75.75 0 0 1 .75.75v10.5L6 9.65 1.25 12.5V2A.75.75 0 0 1 2 1.25Z" />
          </svg>
          {bookmarkNotice}
        </div>
      )}

      {!sidebarCollapsed && <CompareToolbar />}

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

        <aside
          className={`sidebar${sidebarCollapsed ? ' sidebar--collapsed' : ''}${
            sidebarDetailOpen ? ' sidebar--detail' : ''
          }`}
        >
          <button
            type="button"
            className="sidebar__grip"
            onClick={(e) => {
              toggleSidebar()
              e.currentTarget.blur()
            }}
            aria-label={sidebarCollapsed ? 'Show control panel' : 'Hide control panel'}
            aria-expanded={!sidebarCollapsed}
            aria-keyshortcuts="T"
          >
            <span className="sidebar__grip-bar" aria-hidden="true" />
            <span className="sidebar__tooltip" role="tooltip">
              {sidebarCollapsed ? 'Show UIs' : 'Hide UIs'}
              <kbd>T</kbd>
            </span>
          </button>
          {!sidebarCollapsed && (
            historyOpen ? (
              <HistoryDrawer open onClose={() => setHistoryOpen(false)} embedded />
            ) : (
            <>
              {!sidebarDetailOpen ? (
                <nav className="tabs">
                  {PANELS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`tabs__btn${activePanel === p.id ? ' is-active' : ''}`}
                      disabled={compareEnabled && p.id === 'crop'}
                      onClick={() => setActivePanel(p.id)}
                      title={compareEnabled && p.id === 'crop' ? 'Exit Compare to crop' : undefined}
                    >
                      {p.label}
                    </button>
                  ))}
                </nav>
              ) : null}
              {activePanel === 'basic' && (
                <BasicPanel
                  rendererRef={rendererRef}
                  tuneOpen={tuneOpen}
                  tuneId={tuneId}
                  onOpenTune={(id) => {
                    setTuneId(id)
                    setTuneOpen(true)
                  }}
                  onCloseTune={() => setTuneOpen(false)}
                />
              )}
              {activePanel === 'crop' && <CropPanel />}
              {activePanel === 'curve' && <CurvePanel />}
              {activePanel === 'hsl' && (
                <HslPanel onDetailChange={setHslDetailOpen} />
              )}
              {activePanel === 'grading' && (
                <ColorGradingPanel onDetailChange={setGradingDetailOpen} />
              )}
            </>
            )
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
    </div>
  )
}
