/** Minimal .cube 3D LUT parser (Adobe / Resolve style). */

export type CubeLut = {
  title: string
  size: number
  /** Row-major RGB triples, length size³ × 3, values 0–1 */
  data: Float32Array
}

export function parseCubeLut(text: string): CubeLut {
  const lines = text.split(/\r?\n/)
  let title = 'LUT'
  let size = 0
  const values: number[] = []

  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const upper = line.toUpperCase()
    if (upper.startsWith('TITLE')) {
      const m = /TITLE\s+"([^"]+)"/i.exec(line)
      if (m?.[1]) title = m[1]
      continue
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const m = /LUT_3D_SIZE\s+(\d+)/i.exec(line)
      size = Number(m?.[1] ?? 0)
      continue
    }
    if (
      upper.startsWith('DOMAIN_MIN') ||
      upper.startsWith('DOMAIN_MAX') ||
      upper.startsWith('LUT_1D_SIZE')
    ) {
      continue
    }
    const parts = line.split(/\s+/).map(Number)
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      values.push(parts[0]!, parts[1]!, parts[2]!)
    }
  }

  if (size < 2 || size > 128) {
    throw new Error('Invalid LUT_3D_SIZE (need 2–128)')
  }
  const expected = size * size * size * 3
  if (values.length < expected) {
    throw new Error(`LUT data incomplete: got ${values.length / 3} points, need ${size ** 3}`)
  }

  return {
    title,
    size,
    data: new Float32Array(values.slice(0, expected)),
  }
}

/** Identity LUT (no color change). */
export function identityCubeLut(size = 17): CubeLut {
  const data = new Float32Array(size * size * size * 3)
  let i = 0
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        data[i++] = r / (size - 1)
        data[i++] = g / (size - 1)
        data[i++] = b / (size - 1)
      }
    }
  }
  return { title: 'Identity', size, data }
}
