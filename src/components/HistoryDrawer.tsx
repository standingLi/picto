import { useEditorStore } from '../state/editsStore'
import { useHistoryThumbnails } from './useHistoryThumbnails'

type Props = {
  open: boolean
  onClose: () => void
  embedded?: boolean
}

export function HistoryDrawer({ open, onClose, embedded = false }: Props) {
  const history = useEditorStore((state) => state.history)
  const historyIndex = useEditorStore((state) => state.historyIndex)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const restoreHistory = useEditorStore((state) => state.restoreHistory)
  const toggleBookmark = useEditorStore((state) => state.toggleHistoryBookmark)
  const thumbnails = useHistoryThumbnails(history, open)

  if (!open) return null

  const orderedHistory = history
    .map((entry, index) => ({ entry, index }))
    .reverse()
  const bookmarks = orderedHistory.filter(({ entry }) => entry.bookmarked)
  const timeline = orderedHistory

  const renderEntry = (
    { entry, index }: (typeof orderedHistory)[number],
    showThumbnail: boolean,
  ) => {
    const active = index === historyIndex
    return (
      <div
        key={entry.id}
        className={`history-entry${active ? ' is-active' : ''}${showThumbnail ? ' history-entry--bookmark' : ''}`}
      >
        <button
          type="button"
          className="history-entry__select"
          onClick={() => restoreHistory(index)}
        >
          <span className="history-entry__marker" aria-hidden="true" />
          {showThumbnail && thumbnails.get(entry.id) ? (
            <img
              className="history-entry__thumbnail"
              src={thumbnails.get(entry.id)}
              alt=""
              aria-hidden="true"
            />
          ) : null}
          <span className="history-entry__copy">
            <span>{entry.label}</span>
            <time>{formatTime(entry.timestamp)}</time>
          </span>
        </button>
        <button
          type="button"
          className={`history-entry__bookmark${entry.bookmarked ? ' is-bookmarked' : ''}`}
          onClick={() => toggleBookmark(entry.id)}
          title={entry.bookmarked ? 'Remove bookmark' : 'Bookmark this state'}
          aria-label={entry.bookmarked ? 'Remove bookmark' : 'Bookmark this state'}
          aria-pressed={entry.bookmarked}
        >
          <svg width="9" height="11" viewBox="0 0 12 14" fill="none" aria-hidden="true">
            <path
              d="M2 1.25h8a.75.75 0 0 1 .75.75v10.5L6 9.65 1.25 12.5V2A.75.75 0 0 1 2 1.25Z"
              fill={entry.bookmarked ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    )
  }

  return (
    <aside
      className={`history-drawer${embedded ? ' history-drawer--embedded' : ''}`}
      aria-label="Edit history"
    >
      <div className="history-drawer__head">
        <div>
          <h2>History</h2>
          <p>{history.length} states</p>
        </div>
        <button type="button" className="btn btn--icon" onClick={onClose} aria-label="Close history">
          ×
        </button>
      </div>
      <div className="history-drawer__actions">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={historyIndex <= 0}
          onClick={undo}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6.2 4 3 7.2l3.2 3.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3.4 7.2h5.1a4 4 0 0 1 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Undo
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={historyIndex >= history.length - 1}
          onClick={redo}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m9.8 4 3.2 3.2-3.2 3.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M12.6 7.2H7.5a4 4 0 0 0-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Redo
        </button>
      </div>
      <div className="history-list">
        {bookmarks.length > 0 ? (
          <section className="history-section history-section--bookmarks">
            <h3>Bookmarks</h3>
            {bookmarks.map((item) => renderEntry(item, true))}
          </section>
        ) : null}
        <section className="history-section history-section--timeline">
          <h3>Timeline</h3>
          {timeline.map((item) => renderEntry(item, false))}
        </section>
      </div>
    </aside>
  )
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(timestamp)
}
