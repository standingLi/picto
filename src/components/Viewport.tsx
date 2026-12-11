import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { displaySize } from '../editor/crop'
import { orientedSize, outputUvToSource, type RotateDeg } from '../editor/rotate'
import { GpuRenderer } from '../gpu/renderer'
import { eyedropperToTempTint } from '../gpu/wbKelvin'
import { findEntry, MAX_ZOOM, MIN_ZOOM, useEditorStore } from '../state/editsStore'
import { CropOverlay } from './CropOverlay'

type Props = {
  rendererRef: MutableRefObject<GpuRenderer | null>
  onEmptyOpen?: () => void
}

/** Matches `--inspector-width` in index.css. */
const INSPECTOR_WIDTH = 280
const INSPECTOR_INSET = 24
const NARROW_MQ = '(max-width: 860px)'
const PARALLEL_GAP = 40

type ParallelLayoutItem = {
  left: number
  width: number
}

function createParallelLayout(
  viewWidth: number,
  viewHeight: number,
  contentGutter: number,
  sizes: { width: number; height: number }[],
): ParallelLayoutItem[] {
  if (sizes.length === 0) return []
  const availableWidth = Math.max(1, viewWidth - contentGutter)
  const gapTotal = PARALLEL_GAP * Math.max(0, sizes.length - 1)
  const naturalWidth = sizes.reduce((sum, size) => sum + size.width, 0)
  const widthScale = Math.max(0.0001, (availableWidth - gapTotal) / naturalWidth)
  const heightScale = Math.min(...sizes.map((size) => viewHeight / size.height))
  const scale = Math.min(widthScale, heightScale)
  const groupWidth = naturalWidth * scale + gapTotal
  let left = (availableWidth - groupWidth) / 2

  return sizes.map((size) => {
    const item = { left, width: size.width * scale }
    left += item.width + PARALLEL_GAP
    return item
  })
}

function useContentGutter(): number {
  const sidebarCollapsed = useEditorStore((s) => s.sidebarCollapsed)
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(NARROW_MQ).matches : false,
  )
  useEffect(() => {
    const mq = window.matchMedia(NARROW_MQ)
    const onChange = () => setNarrow(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return sidebarCollapsed || narrow ? 0 : INSPECTOR_WIDTH + INSPECTOR_INSET
}

/** Zoom relative to fit so the point under (clientX, clientY) stays put. */
function zoomToward(
  wrap: DOMRect,
  zoom: number,
  panX: number,
  panY: number,
  nextZoom: number,
  clientX: number,
  clientY: number,
  originX: number,
): { zoom: number; panX: number; panY: number } {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom))
  if (z === zoom) return { zoom, panX, panY }

  const cy = wrap.height / 2
  const mx = clientX - wrap.left - originX
  const my = clientY - wrap.top - cy

  // With transform-origin at (originX, center) and `translate then scale` applied RTL:
  // screen = content * zoom + pan
  const contentX = (mx - panX) / zoom
  const contentY = (my - panY) / zoom

  return {
    zoom: z,
    panX: mx - contentX * z,
    panY: my - contentY * z,
  }
}

function fitScale(viewW: number, viewH: number, imgW: number, imgH: number): number {
  if (imgW <= 0 || imgH <= 0 || viewW <= 0 || viewH <= 0) return 1
  return Math.min(viewW / imgW, viewH / imgH)
}

export function Viewport({ rendererRef, onEmptyOpen }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const compareCanvasRef = useRef<HTMLCanvasElement>(null)
  const compareRendererRef = useRef<GpuRenderer | null>(null)
  const secondCompareCanvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const image = useEditorStore((s) => s.image)
  const edits = useEditorStore((s) => s.edits)
  const showBefore = useEditorStore((s) => s.showBefore)
  const zoom = useEditorStore((s) => s.zoom)
  const panX = useEditorStore((s) => s.panX)
  const panY = useEditorStore((s) => s.panY)
  const setView = useEditorStore((s) => s.setView)
  const resetView = useEditorStore((s) => s.resetView)
  const eyedropperActive = useEditorStore((s) => s.eyedropperActive)
  const setEyedropperActive = useEditorStore((s) => s.setEyedropperActive)
  const setEdits = useEditorStore((s) => s.setEdits)
  const cubeLut = useEditorStore((s) => s.cubeLut)
  const sliderTune = useEditorStore((s) => s.sliderTune)
  const activePanel = useEditorStore((s) => s.activePanel)
  const cropAspect = useEditorStore((s) => s.cropAspect)
  const sidebarCollapsed = useEditorStore((s) => s.sidebarCollapsed)
  const compareEnabled = useEditorStore((s) => s.compareEnabled)
  const compareMode = useEditorStore((s) => s.compareMode)
  const compareSplitOrientation = useEditorStore((s) => s.compareSplitOrientation)
  const compareSideCount = useEditorStore((s) => s.compareSideCount)
  const comparePosition = useEditorStore((s) => s.comparePosition)
  const setComparePosition = useEditorStore((s) => s.setComparePosition)
  const compareSnapshot = useEditorStore(
    (s) => (findEntry(s, s.compareEntryId) ?? s.history[0])?.snapshot,
  )
  const secondCompareSnapshot = useEditorStore(
    (s) => (findEntry(s, s.compareSecondEntryId) ?? s.history[0])?.snapshot,
  )
  const cropMode = activePanel === 'crop' && !sidebarCollapsed && !compareEnabled
  const contentGutter = useContentGutter()
  const gutterRef = useRef(contentGutter)
  gutterRef.current = contentGutter

  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const [viewSize, setViewSize] = useState({ w: 1, h: 1 })
  const dragRef = useRef<{
    x: number
    y: number
    panX: number
    panY: number
  } | null>(null)
  const viewRef = useRef({ zoom, panX, panY })
  viewRef.current = { zoom, panX, panY }

  /** Map a client point to normalized image UV (0–1), or null if outside the letterboxed image. */
  const clientToImageUv = useCallback(
    (clientX: number, clientY: number): { u: number; v: number } | null => {
      const wrap = wrapRef.current
      if (!wrap || !image) return null
      const rect = wrap.getBoundingClientRect()
      const { zoom: z, panX: px, panY: py } = viewRef.current
      const gutter = gutterRef.current
      const boxW = Math.max(1, rect.width - gutter)
      const cx = boxW / 2
      const cy = rect.height / 2
      const mx = clientX - rect.left - cx
      const my = clientY - rect.top - cy
      const contentX = (mx - px) / z
      const contentY = (my - py) / z
      const rotate = (edits.rotate ?? 0) as RotateDeg
      const disp = displaySize(image.width, image.height, edits.crop, cropMode, rotate)
      const fs = fitScale(boxW, rect.height, disp.width, disp.height)
      const drawW = disp.width * fs
      const drawH = disp.height * fs
      const imgLeft = -drawW / 2
      const imgTop = -drawH / 2
      const uLocal = (contentX - imgLeft) / drawW
      const vLocal = (contentY - imgTop) / drawH
      if (uLocal < 0 || uLocal > 1 || vLocal < 0 || vLocal > 1) return null
      const orient = orientedSize(image.width, image.height, rotate)
      return outputUvToSource(
        uLocal,
        vLocal,
        edits.crop,
        rotate,
        edits.straighten ?? 0,
        orient.width,
        orient.height,
        !cropMode,
      )
    },
    [image, cropMode, edits.crop, edits.rotate, edits.straighten],
  )

  const sampleWbAt = useCallback(
    (u: number, v: number) => {
      if (!image) return
      const x = Math.min(image.width - 1, Math.max(0, Math.floor(u * image.width)))
      const y = Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height)))
      // Average a small neighborhood for stability
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(image.width - 1, Math.max(0, x + dx))
          const yy = Math.min(image.height - 1, Math.max(0, y + dy))
          const o = (yy * image.width + xx) * 4
          r += image.data[o]!
          g += image.data[o + 1]!
          b += image.data[o + 2]!
          n++
        }
      }
      const wb = eyedropperToTempTint(r / n, g / n, b / n)
      setEdits({ temp: wb.temp, tint: wb.tint })
      setEyedropperActive(false)
    },
    [image, setEdits, setEyedropperActive],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onContextLost = (event: Event) => {
      event.preventDefault()
      useEditorStore
        .getState()
        .setError('The GPU reset and the preview stopped. Reload the page to keep editing.')
    }
    canvas.addEventListener('webglcontextlost', onContextLost)
    try {
      const renderer = new GpuRenderer(canvas)
      rendererRef.current = renderer
      // Image may already be in the store (drop / Open With before mount)
      const existing = useEditorStore.getState().image
      if (existing) {
        renderer.setImage(existing.data, existing.width, existing.height)
      }
    } catch (err) {
      useEditorStore.getState().setError(err instanceof Error ? err.message : String(err))
    }
    return () => {
      canvas.removeEventListener('webglcontextlost', onContextLost)
      rendererRef.current?.dispose()
      rendererRef.current = null
    }
  }, [rendererRef])

  useEffect(() => {
    const canvas = compareCanvasRef.current
    if (!canvas) return
    try {
      compareRendererRef.current = new GpuRenderer(canvas)
      const existing = useEditorStore.getState().image
      if (existing) {
        compareRendererRef.current.setImage(existing.data, existing.width, existing.height)
      }
    } catch (err) {
      useEditorStore.getState().setError(err instanceof Error ? err.message : String(err))
    }
    return () => {
      compareRendererRef.current?.dispose()
      compareRendererRef.current = null
    }
  }, [])

  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || !image) return
    try {
      renderer.setImage(image.data, image.width, image.height)
    } catch (err) {
      useEditorStore.getState().setError(err instanceof Error ? err.message : String(err))
    }
  }, [image, rendererRef])

  useEffect(() => {
    const renderer = compareRendererRef.current
    if (!renderer || !image) return
    try {
      renderer.setImage(image.data, image.width, image.height)
    } catch (err) {
      useEditorStore.getState().setError(err instanceof Error ? err.message : String(err))
    }
  }, [image])

  useEffect(() => {
    rendererRef.current?.setCubeLut(cubeLut)
  }, [cubeLut, rendererRef])

  useEffect(() => {
    rendererRef.current?.setSliderTune(sliderTune)
  }, [sliderTune, rendererRef])

  useEffect(() => {
    const renderer = rendererRef.current
    const compareRenderer = compareRendererRef.current
    const secondCompareCanvas = secondCompareCanvasRef.current
    const wrap = wrapRef.current
    if (!renderer || !image || !wrap) return

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = wrap.getBoundingClientRect()
      setViewSize({ w: rect.width, h: rect.height })
      const w = Math.max(1, Math.floor(rect.width * dpr))
      const h = Math.max(1, Math.floor(rect.height * dpr))
      const view = {
        zoom,
        panX: panX * dpr,
        panY: panY * dpr,
        originX: ((rect.width - contentGutter) / 2) * dpr,
        originY: h / 2,
      }
      const sideBySide = Boolean(
        compareEnabled && compareMode === 'side-by-side' && compareSnapshot,
      )
      const parallelEdits = sideBySide && compareSnapshot
        ? compareSideCount === 3 && secondCompareSnapshot
          ? [compareSnapshot.edits, secondCompareSnapshot.edits, edits]
          : [compareSnapshot.edits, edits]
        : []
      const parallelLayout = createParallelLayout(
        rect.width,
        rect.height,
        contentGutter,
        parallelEdits.map((entry) =>
          displaySize(
            image.width,
            image.height,
            entry.crop,
            false,
            (entry.rotate ?? 0) as RotateDeg,
          ),
        ),
      )
      const currentLayout = parallelLayout.at(-1)
      renderer.render(edits, {
        bypass: showBefore,
        width: w,
        height: h,
        box:
          sideBySide && currentLayout
            ? { left: currentLayout.left * dpr, width: currentLayout.width * dpr }
            : { left: 0, width: (rect.width - contentGutter) * dpr },
        view,
        applyCrop: !cropMode,
      })
      if (compareEnabled && compareSnapshot && compareRenderer) {
        const referenceOptions = {
          width: w,
          height: h,
          box:
            sideBySide && parallelLayout[0]
              ? {
                  left: parallelLayout[0].left * dpr,
                  width: parallelLayout[0].width * dpr,
                }
              : { left: 0, width: (rect.width - contentGutter) * dpr },
          view,
          applyCrop: true,
        }

        if (
          sideBySide &&
          compareSideCount === 3 &&
          secondCompareSnapshot &&
          secondCompareCanvas &&
          parallelLayout[1]
        ) {
          compareRenderer.setCubeLut(secondCompareSnapshot.cubeLut)
          compareRenderer.setSliderTune(secondCompareSnapshot.sliderTune)
          compareRenderer.render(secondCompareSnapshot.edits, {
            ...referenceOptions,
            box: {
              left: parallelLayout[1].left * dpr,
              width: parallelLayout[1].width * dpr,
            },
          })
          secondCompareCanvas.width = w
          secondCompareCanvas.height = h
          const context = secondCompareCanvas.getContext('2d')
          context?.drawImage(compareRenderer.canvas, 0, 0, w, h)
        }

        compareRenderer.setCubeLut(compareSnapshot.cubeLut)
        compareRenderer.setSliderTune(compareSnapshot.sliderTune)
        compareRenderer.render(compareSnapshot.edits, {
          ...referenceOptions,
        })
      }
    }

    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [
    image,
    edits,
    showBefore,
    rendererRef,
    contentGutter,
    sliderTune,
    cropMode,
    compareEnabled,
    compareMode,
    compareSnapshot,
    secondCompareSnapshot,
    compareSideCount,
    zoom,
    panX,
    panY,
  ])

  // Non-passive wheel: pinch/ctrl = zoom, two-finger scroll / mouse wheel = pan.
  useEffect(() => {
    const el = wrapRef.current
    if (!el || !image) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const { zoom: z, panX: px, panY: py } = viewRef.current

      let dx = e.deltaX
      let dy = e.deltaY
      if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) {
        dx *= 16
        dy *= 16
      } else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
        dx *= rect.width
        dy *= rect.height
      }

      // macOS pinch-zoom → ctrlKey + wheel. Option/Alt+scroll also zooms (mouse users).
      const wantsZoom = e.ctrlKey || e.metaKey || e.altKey
      if (wantsZoom) {
        const intensity = e.ctrlKey ? 0.01 : 0.0022
        const factor = Math.exp(-dy * intensity)
        setView(zoomToward(rect, z, px, py, z * factor, e.clientX, e.clientY, (rect.width - gutterRef.current) / 2))
        return
      }

      setView({ panX: px - dx, panY: py - dy })
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image, setView])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpaceDown(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceDown(false)
        setPanning(false)
        dragRef.current = null
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', () => {
      setSpaceDown(false)
      setPanning(false)
      dragRef.current = null
    })
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  const oneToOneZoom = useMemo(() => {
    if (!image) return 1
    const disp = displaySize(image.width, image.height, edits.crop, cropMode, edits.rotate ?? 0)
    const fs = fitScale(Math.max(1, viewSize.w - contentGutter), viewSize.h, disp.width, disp.height)
    return fs > 0 ? 1 / fs : 1
  }, [contentGutter, cropMode, edits.crop, edits.rotate, image, viewSize.h, viewSize.w])

  const displayPercent = useMemo(() => {
    if (!image) return 100
    const disp = displaySize(image.width, image.height, edits.crop, cropMode, edits.rotate ?? 0)
    const fs = fitScale(Math.max(1, viewSize.w - contentGutter), viewSize.h, disp.width, disp.height)
    return Math.round(zoom * fs * 100)
  }, [contentGutter, cropMode, edits.crop, edits.rotate, image, viewSize.h, viewSize.w, zoom])

  const zoomByButton = useCallback(
    (direction: 1 | -1) => {
      const el = wrapRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const { zoom: z, panX: px, panY: py } = viewRef.current
      const factor = direction > 0 ? 1.25 : 1 / 1.25
      const originX = (rect.width - gutterRef.current) / 2
      const cx = rect.left + originX
      const cy = rect.top + rect.height / 2
      setView(zoomToward(rect, z, px, py, z * factor, cx, cy, originX))
    },
    [setView],
  )

  const goFit = useCallback(() => {
    resetView()
  }, [resetView])

  const go100 = useCallback(() => {
    const el = wrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const { zoom: z, panX: px, panY: py } = viewRef.current
    const originX = (rect.width - gutterRef.current) / 2
    const cx = rect.left + originX
    const cy = rect.top + rect.height / 2
    setView(zoomToward(rect, z, px, py, oneToOneZoom, cx, cy, originX))
  }, [oneToOneZoom, setView])

  useEffect(() => {
    const onIn = () => zoomByButton(1)
    const onOut = () => zoomByButton(-1)
    const on100 = () => go100()
    window.addEventListener('picto:zoom-in', onIn)
    window.addEventListener('picto:zoom-out', onOut)
    window.addEventListener('picto:zoom-100', on100)
    return () => {
      window.removeEventListener('picto:zoom-in', onIn)
      window.removeEventListener('picto:zoom-out', onOut)
      window.removeEventListener('picto:zoom-100', on100)
    }
  }, [go100, zoomByButton])

  useEffect(() => {
    resetView()
  }, [edits.rotate, resetView])

  useEffect(() => {
    if (cropMode) setEyedropperActive(false)
  }, [cropMode, setEyedropperActive])

  const compareWidth = Math.max(1, viewSize.w - contentGutter)
  const compareOriginX = compareWidth / 2
  const compareSplitX = compareWidth * (comparePosition / 100)
  const compareSplitScreenX =
    compareOriginX + (compareSplitX - compareOriginX) * zoom + panX
  const compareOriginY = viewSize.h / 2
  const compareSplitY = viewSize.h * (comparePosition / 100)
  const compareSplitScreenY =
    compareOriginY + (compareSplitY - compareOriginY) * zoom + panY
  const parallelEdits =
    compareEnabled && compareMode === 'side-by-side' && compareSnapshot
      ? compareSideCount === 3 && secondCompareSnapshot
        ? [compareSnapshot.edits, secondCompareSnapshot.edits, edits]
        : [compareSnapshot.edits, edits]
      : []
  const parallelSizes = image
    ? parallelEdits.map((entry) =>
        displaySize(
          image.width,
          image.height,
          entry.crop,
          false,
          (entry.rotate ?? 0) as RotateDeg,
        ),
      )
    : []
  const parallelLayout = createParallelLayout(
    viewSize.w,
    viewSize.h,
    contentGutter,
    parallelSizes,
  )
  const frameFor = (
    targetEdits: typeof edits,
    column: number,
  ): { left: number; top: number; width: number; height: number } | null => {
    if (!image) return null
    const layout = parallelLayout[column]
    if (!layout) return null
    const size = displaySize(
      image.width,
      image.height,
      targetEdits.crop,
      false,
      (targetEdits.rotate ?? 0) as RotateDeg,
    )
    const scale = layout.width / size.width
    const width = layout.width
    const height = size.height * scale
    return {
      left: layout.left,
      top: (viewSize.h - height) / 2,
      width,
      height,
    }
  }
  const referenceFrame = compareSnapshot ? frameFor(compareSnapshot.edits, 0) : null
  const secondReferenceFrame =
    compareSideCount === 3 && secondCompareSnapshot
      ? frameFor(secondCompareSnapshot.edits, 1)
      : null
  const currentFrame = frameFor(edits, parallelLayout.length - 1)
  const frameScreenX = (x: number) =>
    compareOriginX + (x - compareOriginX) * zoom + panX
  const frameScreenY = (y: number) =>
    compareOriginY + (y - compareOriginY) * zoom + panY
  const clipToFrame = (frame: { left: number; top: number; width: number; height: number }) =>
    `inset(${frameScreenY(frame.top)}px ${
      viewSize.w - frameScreenX(frame.left + frame.width)
    }px ${viewSize.h - frameScreenY(frame.top + frame.height)}px ${frameScreenX(frame.left)}px)`

  return (
    <div
      ref={wrapRef}
      className={`viewport${
        image ? ` can-pan${panning ? ' is-panning' : ''}${spaceDown ? ' is-space' : ''}` : ''
      }${eyedropperActive ? ' is-eyedropper' : ''}${cropMode ? ' is-cropping' : ''}`}
      onPointerDown={(e) => {
        if (!image) return
        if (eyedropperActive && !cropMode && e.button === 0) {
          e.preventDefault()
          const uv = clientToImageUv(e.clientX, e.clientY)
          if (uv) sampleWbAt(uv.u, uv.v)
          return
        }
        // Left / middle / right drag pans. Skip modified left-clicks (reserved).
        if (e.button === 0 && (e.metaKey || e.ctrlKey || e.altKey)) return
        if (e.button > 2) return
        e.preventDefault()
        dragRef.current = {
          x: e.clientX,
          y: e.clientY,
          panX: viewRef.current.panX,
          panY: viewRef.current.panY,
        }
        setPanning(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = dragRef.current
        if (!d) return
        setView({
          panX: d.panX + (e.clientX - d.x),
          panY: d.panY + (e.clientY - d.y),
        })
      }}
      onPointerUp={() => {
        dragRef.current = null
        setPanning(false)
      }}
      onPointerCancel={() => {
        dragRef.current = null
        setPanning(false)
      }}
      onDoubleClick={(e) => {
        if (!image) return
        const el = wrapRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        const { zoom: z, panX: px, panY: py } = viewRef.current
        const nearFit = Math.abs(z - 1) < 0.02
        const target = nearFit ? oneToOneZoom : 1
        if (target === 1) {
          resetView()
        } else {
          setView(zoomToward(rect, z, px, py, target, e.clientX, e.clientY, (rect.width - gutterRef.current) / 2))
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="viewport__clip">
        <canvas
          ref={canvasRef}
          className={`viewport__canvas${compareEnabled ? ` is-compare-${compareMode}` : ''} is-current`}
          style={
            compareEnabled && compareMode === 'side-by-side' && currentFrame
              ? { clipPath: clipToFrame(currentFrame) }
              : undefined
          }
        />
        <canvas
          ref={compareCanvasRef}
          className={`viewport__canvas viewport__canvas--reference${
            compareEnabled ? ` is-compare-${compareMode}` : ''
          }`}
          style={
            compareEnabled
              ? compareMode === 'split'
                ? compareSplitOrientation === 'left-right'
                  ? { clipPath: `inset(0 ${viewSize.w - compareSplitScreenX}px 0 0)` }
                  : { clipPath: `inset(0 0 ${viewSize.h - compareSplitScreenY}px 0)` }
                : referenceFrame
                  ? { clipPath: clipToFrame(referenceFrame) }
                  : undefined
              : undefined
          }
        />
        <canvas
          ref={secondCompareCanvasRef}
          className={`viewport__canvas viewport__canvas--reference viewport__canvas--secondary${
            compareEnabled && compareMode === 'side-by-side' && compareSideCount === 3
              ? ' is-compare-side-by-side'
              : ''
          }`}
          style={
            compareEnabled &&
            compareMode === 'side-by-side' &&
            compareSideCount === 3 &&
            secondReferenceFrame
              ? { clipPath: clipToFrame(secondReferenceFrame) }
              : undefined
          }
        />
        <div
          className="viewport__stage"
          style={{
            transformOrigin: `${Math.max(1, viewSize.w - contentGutter) / 2}px center`,
            transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
          }}
        >
          {cropMode && image && (
            <CropOverlay
              crop={edits.crop}
              imageWidth={orientedSize(image.width, image.height, edits.rotate ?? 0).width}
              imageHeight={orientedSize(image.width, image.height, edits.rotate ?? 0).height}
              viewW={viewSize.w}
              viewH={viewSize.h}
              gutter={contentGutter}
              aspectId={cropAspect}
              onChange={(crop) => setEdits({ crop })}
              passthrough={spaceDown}
            />
          )}
        </div>
        {compareEnabled && compareMode === 'split' && (
          <div
            className={`compare-divider${
              compareSplitOrientation === 'top-bottom' ? ' compare-divider--horizontal' : ''
            }`}
            style={
              compareSplitOrientation === 'left-right'
                ? { left: `${compareSplitScreenX}px` }
                : { top: `${compareSplitScreenY}px`, right: `${contentGutter}px` }
            }
            onPointerDown={(event) => {
              event.stopPropagation()
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
              const rect = wrapRef.current?.getBoundingClientRect()
              if (!rect) return
              if (compareSplitOrientation === 'left-right') {
                const availableWidth = Math.max(1, rect.width - contentGutter)
                const originX = availableWidth / 2
                const screenX = event.clientX - rect.left
                const localX = originX + (screenX - originX - panX) / zoom
                setComparePosition((localX / availableWidth) * 100)
              } else {
                const originY = rect.height / 2
                const screenY = event.clientY - rect.top
                const localY = originY + (screenY - originY - panY) / zoom
                setComparePosition((localY / rect.height) * 100)
              }
            }}
          >
            <span />
          </div>
        )}
        {compareEnabled && compareMode === 'side-by-side' && (
          <>
            {referenceFrame && (
              <span
                className="compare-badge compare-badge--frame"
                style={{
                  left: `${frameScreenX(referenceFrame.left)}px`,
                  top: `${Math.max(8, frameScreenY(referenceFrame.top) - 26)}px`,
                }}
              >
                A
              </span>
            )}
            {secondReferenceFrame && (
              <span
                className="compare-badge compare-badge--frame"
                style={{
                  left: `${frameScreenX(secondReferenceFrame.left)}px`,
                  top: `${Math.max(8, frameScreenY(secondReferenceFrame.top) - 26)}px`,
                }}
              >
                B
              </span>
            )}
            {currentFrame && (
              <span
                className="compare-badge compare-badge--frame"
                style={{
                  left: `${frameScreenX(currentFrame.left)}px`,
                  top: `${Math.max(8, frameScreenY(currentFrame.top) - 26)}px`,
                }}
              >
                Current
              </span>
            )}
          </>
        )}
        {compareEnabled && compareMode === 'split' && referenceFrame && currentFrame && (
          <>
            <span
              className="compare-badge compare-badge--frame"
              style={{
                left: `${frameScreenX(referenceFrame.left)}px`,
                top: `${Math.max(8, frameScreenY(referenceFrame.top) - 26)}px`,
              }}
            >
              A
            </span>
            <span
              className="compare-badge compare-badge--frame"
              style={
                compareSplitOrientation === 'left-right'
                  ? {
                      left: `${Math.max(
                        frameScreenX(currentFrame.left),
                        compareSplitScreenX + 8,
                      )}px`,
                      top: `${Math.max(8, frameScreenY(currentFrame.top) - 26)}px`,
                    }
                  : {
                      left: `${frameScreenX(currentFrame.left)}px`,
                      top: `${Math.max(8, compareSplitScreenY + 8)}px`,
                    }
              }
            >
              Current
            </span>
          </>
        )}
      </div>

      {showBefore && <span className="viewport__peek-badge">Original</span>}

      {image && !sidebarCollapsed && (
        <div className="viewport__zoom" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className="zoom-btn" title="Zoom out" onClick={() => zoomByButton(-1)}>
            −
          </button>
          <button
            type="button"
            className="zoom-btn zoom-btn--label"
            title="Click for 100% · double-click canvas toggles fit"
            onClick={go100}
          >
            {displayPercent}%
          </button>
          <button type="button" className="zoom-btn" title="Zoom in" onClick={() => zoomByButton(1)}>
            +
          </button>
          <button type="button" className="zoom-btn zoom-btn--text" title="Fit to view" onClick={goFit}>
            Fit
          </button>
        </div>
      )}

      {!image && (
        <div className="viewport__empty">
          <button
            type="button"
            className="viewport__icon"
            onClick={() => onEmptyOpen?.()}
            aria-label="Open an image"
          >
            <img className="viewport__mark" src="/empty-mark-transparent.png" alt="" />
          </button>
          <div className="viewport__copy">
            <p className="viewport__brand">Drop a file here or click the icon to start editing</p>
            <p className="hint">JPEG, PNG, TIFF, CR2, NEF, ARW, DNG, RAF…</p>
          </div>
        </div>
      )}
    </div>
  )
}
