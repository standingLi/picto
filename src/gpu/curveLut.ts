import type { CurvePoint } from '../types/edits'

/** Monotone cubic (Fritsch–Carlson) interpolation for a smooth tone curve. */
export function sampleCurve(points: CurvePoint[], size = 256): Float32Array {
  const sorted = [...points].sort((a, b) => a.x - b.x)
  if (sorted.length < 2) {
    const out = new Float32Array(size)
    for (let i = 0; i < size; i++) out[i] = i / (size - 1)
    return out
  }

  const n = sorted.length
  const xs = sorted.map((p) => p.x)
  const ys = sorted.map((p) => p.y)
  const d: number[] = []
  const m: number[] = new Array(n).fill(0)

  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i]
    d.push(dx === 0 ? 0 : (ys[i + 1] - ys[i]) / dx)
  }
  m[0] = d[0]
  m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) {
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5
  }

  // Fritsch–Carlson limit
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      m[i] = 0
      m[i + 1] = 0
    } else {
      const a = m[i] / d[i]
      const b = m[i + 1] / d[i]
      const h = Math.hypot(a, b)
      if (h > 3) {
        const t = 3 / h
        m[i] = t * a * d[i]
        m[i + 1] = t * b * d[i]
      }
    }
  }

  const out = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    const x = i / (size - 1)
    let seg = 0
    while (seg < n - 2 && x > xs[seg + 1]) seg++
    const x0 = xs[seg]
    const x1 = xs[seg + 1]
    const y0 = ys[seg]
    const y1 = ys[seg + 1]
    const dx = x1 - x0 || 1e-8
    const t = (x - x0) / dx
    const t2 = t * t
    const t3 = t2 * t
    const h00 = 2 * t3 - 3 * t2 + 1
    const h10 = t3 - 2 * t2 + t
    const h01 = -2 * t3 + 3 * t2
    const h11 = t3 - t2
    out[i] = Math.min(1, Math.max(0, h00 * y0 + h10 * dx * m[seg] + h01 * y1 + h11 * dx * m[seg + 1]))
  }
  return out
}
