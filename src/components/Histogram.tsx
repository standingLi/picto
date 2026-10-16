import { useEffect, useRef, type MutableRefObject } from 'react'
import type { GpuRenderer } from '../gpu/renderer'
import { useEditorStore } from '../state/editsStore'

type Props = {
  rendererRef: MutableRefObject<GpuRenderer | null>
}

const W = 256
const H = 72

function softPeak(bins: Float32Array): number {
  let max = 0
  let sum = 0
  for (let i = 0; i < bins.length; i++) {
    max = Math.max(max, bins[i])
    sum += bins[i]
  }
  if (max <= 0) return 1
  const target = sum * 0.02
  const sorted = Float32Array.from(bins).sort()
  let acc = 0
  let soft = max
  for (let i = sorted.length - 1; i >= 0; i--) {
    acc += sorted[i]
    if (acc >= target) {
      soft = sorted[i]
      break
    }
  }
  return Math.max(soft, max * 0.35, 1)
}

function drawChannel(
  ctx: CanvasRenderingContext2D,
  bins: Float32Array,
  peak: number,
  fill: string,
  stroke: string,
) {
  const n = bins.length
  ctx.beginPath()
  ctx.moveTo(0, H)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * W
    const y = H - Math.min(1, bins[i] / peak) * (H - 2)
    ctx.lineTo(x, y)
  }
  ctx.lineTo(W, H)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1
  ctx.stroke()
}

export function Histogram({ rendererRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const image = useEditorStore((s) => s.image)
  const edits = useEditorStore((s) => s.edits)
  const showBefore = useEditorStore((s) => s.showBefore)
  const sliderTune = useEditorStore((s) => s.sliderTune)
  const rafRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      ctx.clearRect(0, 0, W, H)
      ctx.fillStyle = '#121212'
      ctx.fillRect(0, 0, W, H)

      ctx.strokeStyle = 'rgba(255,255,255,0.06)'
      ctx.lineWidth = 1
      for (const x of [W * 0.25, W * 0.5, W * 0.75]) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, H)
        ctx.stroke()
      }

      const renderer = rendererRef.current
      if (!image || !renderer?.hasImage()) return

      renderer.setSliderTune(sliderTune)
      const hist = renderer.computeHistogram(edits, showBefore)
      if (!hist) return

      const peak = Math.max(
        softPeak(hist.r),
        softPeak(hist.g),
        softPeak(hist.b),
        softPeak(hist.l),
      )

      drawChannel(ctx, hist.l, peak, 'rgba(230,230,230,0.16)', 'rgba(230,230,230,0.35)')
      ctx.globalCompositeOperation = 'lighter'
      drawChannel(ctx, hist.r, peak, 'rgba(220,64,64,0.45)', 'rgba(255,90,90,0.55)')
      drawChannel(ctx, hist.g, peak, 'rgba(64,200,90,0.4)', 'rgba(90,230,120,0.5)')
      drawChannel(ctx, hist.b, peak, 'rgba(70,120,230,0.42)', 'rgba(110,160,255,0.55)')
      ctx.globalCompositeOperation = 'source-over'

      const clipLo = hist.r[0] + hist.g[0] + hist.b[0]
      const clipHi = hist.r[255] + hist.g[255] + hist.b[255]
      if (clipLo > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.fillRect(0, 0, 2, H)
      }
      if (clipHi > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.fillRect(W - 2, 0, 2, H)
      }
    })

    return () => cancelAnimationFrame(rafRef.current)
  }, [edits, image, rendererRef, showBefore, sliderTune])

  return (
    <div className="histogram" aria-label="Histogram">
      <canvas ref={canvasRef} className="histogram__canvas" width={W} height={H} />
    </div>
  )
}
