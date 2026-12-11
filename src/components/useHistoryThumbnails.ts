import { useEffect, useMemo, useState } from 'react'
import { getThumbnail, renderMissingThumbnails } from '../gpu/thumbnails'
import { useEditorStore, type HistoryEntry } from '../state/editsStore'

/** Thumbnail data URLs for the bookmarked entries, keyed by entry id. */
export function useHistoryThumbnails(entries: HistoryEntry[], enabled: boolean) {
  const image = useEditorStore((state) => state.image)
  // Bumped after a render pass so the memo below re-reads the shared cache.
  const [version, setVersion] = useState(0)
  const bookmarked = useMemo(() => entries.filter((entry) => entry.bookmarked), [entries])

  useEffect(() => {
    if (!enabled || !image) return
    if (renderMissingThumbnails(image, bookmarked.map((entry) => entry.snapshot))) {
      setVersion((v) => v + 1)
    }
  }, [bookmarked, enabled, image])

  return useMemo(() => {
    void version
    const map = new Map<number, string>()
    for (const entry of bookmarked) {
      const url = getThumbnail(entry.snapshot)
      if (url) map.set(entry.id, url)
    }
    return map
  }, [bookmarked, version])
}
