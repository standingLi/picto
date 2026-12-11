import { useEffect, useState } from 'react'
import { GpuRenderer } from '../gpu/renderer'
import { useEditorStore, type HistoryEntry } from '../state/editsStore'

export function useHistoryThumbnails(history: HistoryEntry[], enabled: boolean) {
  const image = useEditorStore((state) => state.image)
  const [thumbnails, setThumbnails] = useState<Map<number, string>>(() => new Map())

  useEffect(() => {
    setThumbnails(new Map())
  }, [image])

  useEffect(() => {
    if (!enabled || !image) return
    const missing = history.filter((entry) => entry.bookmarked && !thumbnails.has(entry.id))
    if (missing.length === 0) return

    const canvas = document.createElement('canvas')
    let renderer: GpuRenderer | null = null
    try {
      renderer = new GpuRenderer(canvas)
      renderer.setImage(image.data, image.width, image.height)
      const generated = new Map(thumbnails)
      for (const entry of missing) {
        renderer.setCubeLut(entry.snapshot.cubeLut)
        renderer.setSliderTune(entry.snapshot.sliderTune)
        renderer.render(entry.snapshot.edits, { width: 112, height: 72 })
        generated.set(entry.id, canvas.toDataURL('image/jpeg', 0.8))
      }
      setThumbnails(generated)
    } catch {
      // Keep history controls usable when WebGL thumbnail generation is unavailable.
    } finally {
      renderer?.dispose()
    }
  }, [enabled, history, image, thumbnails])

  return thumbnails
}
