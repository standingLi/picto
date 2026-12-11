import { useEffect, useRef, useState } from 'react'
import { useEditorStore, type HistoryEntry } from '../state/editsStore'
import { useHistoryThumbnails } from './useHistoryThumbnails'

function HistorySelect({
  history,
  value,
  onChange,
  ariaLabel,
  thumbnails,
}: {
  history: HistoryEntry[]
  value: number
  onChange: (index: number) => void
  ariaLabel: string
  thumbnails: Map<number, string>
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const safeValue = Math.min(value, Math.max(0, history.length - 1))
  const selected = history[safeValue]
  const options = history
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        Number(b.entry.bookmarked) - Number(a.entry.bookmarked) || b.index - a.index,
    )

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div ref={rootRef} className="compare-select">
      <button
        type="button"
        className="compare-select__trigger"
        onClick={() => setOpen((current) => !current)}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span>{safeValue === 0 ? 'Original' : (selected?.label ?? 'Select')}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true">
          <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="compare-select__menu" role="listbox" aria-label={ariaLabel}>
          {options.map(({ entry, index }, optionIndex) => (
            <button
              key={entry.id}
              type="button"
              role="option"
              aria-selected={index === safeValue}
              className={`compare-select__option${index === safeValue ? ' is-selected' : ''}${
                optionIndex > 0 &&
                options[optionIndex - 1]?.entry.bookmarked &&
                !entry.bookmarked
                  ? ' has-bookmark-separator'
                  : ''
              }`}
              onClick={() => {
                onChange(index)
                setOpen(false)
              }}
            >
              {entry.bookmarked && thumbnails.get(entry.id) ? (
                <img
                  className="compare-select__thumbnail"
                  src={thumbnails.get(entry.id)}
                  alt=""
                  aria-hidden="true"
                />
              ) : null}
              <span className="compare-select__option-main">
                {entry.bookmarked && (
                  <svg width="9" height="11" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true">
                    <path d="M2 1.25h8a.75.75 0 0 1 .75.75v10.5L6 9.65 1.25 12.5V2A.75.75 0 0 1 2 1.25Z" />
                  </svg>
                )}
                <span>{index === 0 ? 'Original' : entry.label}</span>
              </span>
              <span className="compare-select__option-meta">
                <time>{formatTime(entry.timestamp)}</time>
                {index === safeValue && <span className="compare-select__check">✓</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(timestamp)
}

export function CompareToolbar() {
  const enabled = useEditorStore((state) => state.compareEnabled)
  const history = useEditorStore((state) => state.history)
  const historyIndex = useEditorStore((state) => state.compareHistoryIndex)
  const secondHistoryIndex = useEditorStore((state) => state.compareSecondHistoryIndex)
  const sideCount = useEditorStore((state) => state.compareSideCount)
  const setEnabled = useEditorStore((state) => state.setCompareEnabled)
  const setHistoryIndex = useEditorStore((state) => state.setCompareHistoryIndex)
  const setSecondHistoryIndex = useEditorStore((state) => state.setCompareSecondHistoryIndex)
  const setSideCount = useEditorStore((state) => state.setCompareSideCount)
  const thumbnails = useHistoryThumbnails(history, enabled)

  if (!enabled) return null

  return (
    <div className="compare-controls">
      <div className="compare-toolbar" role="toolbar" aria-label="Compare reference">
        <div className="compare-toolbar__modes" aria-label="Number of comparison views">
            <button
              type="button"
              className={`btn btn--ghost compare-layout-btn${sideCount === 2 ? ' is-active' : ''}`}
              onClick={() => setSideCount(2)}
              title="Two views"
              aria-label="Two views"
            >
              <svg width="15" height="12" viewBox="0 0 15 12" fill="none" aria-hidden="true">
                <rect x="0.75" y="0.75" width="5.75" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <rect x="8.5" y="0.75" width="5.75" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className={`btn btn--ghost compare-layout-btn${sideCount === 3 ? ' is-active' : ''}`}
              onClick={() => setSideCount(3)}
              title="Three views"
              aria-label="Three views"
            >
              <svg width="17" height="12" viewBox="0 0 17 12" fill="none" aria-hidden="true">
                <rect x="0.75" y="0.75" width="4.25" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <rect x="6.38" y="0.75" width="4.25" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
                <rect x="12" y="0.75" width="4.25" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
        </div>
        <span className="compare-toolbar__separator" aria-hidden="true" />
        <span className="compare-toolbar__label">A</span>
        <HistorySelect
          history={history}
          value={historyIndex}
          onChange={setHistoryIndex}
          ariaLabel="Comparison state"
          thumbnails={thumbnails}
        />
        {sideCount === 3 && (
          <>
            <span className="compare-toolbar__label">B</span>
            <HistorySelect
              history={history}
              value={secondHistoryIndex}
              onChange={setSecondHistoryIndex}
              ariaLabel="Second comparison state"
              thumbnails={thumbnails}
            />
          </>
        )}
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => setEnabled(false)}
          title="Close compare"
          aria-label="Close compare"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}
