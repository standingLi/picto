import adjustFrag from './shaders/adjust.frag?raw'
import fullScreenVert from './shaders/fullScreen.vert?raw'
import type { CubeLut } from './cubeLut'
import { identityCubeLut } from './cubeLut'
import { sampleCurve } from './curveLut'
import { clampCrop, FULL_CROP } from '../editor/crop'
import { normalizeRotate, orientedSize } from '../editor/rotate'
import { DEFAULT_HSL_RANGES, HUE_BANDS, type EditParams } from '../types/edits'
import { createDefaultSliderTune, type SliderTuneState } from '../editor/sliderTune'

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Failed to create shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'unknown'
    gl.deleteShader(shader)
    throw new Error(`Shader compile error: ${info}`)
  }
  return shader
}

function createProgram(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vert)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, frag)
  const program = gl.createProgram()
  if (!program) throw new Error('Failed to create program')
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? 'unknown'
    gl.deleteProgram(program)
    throw new Error(`Program link error: ${info}`)
  }
  return program
}

export class GpuRenderer {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private vao: WebGLVertexArrayObject
  private imageTex: WebGLTexture | null = null
  private curveTex: WebGLTexture
  private lutTex: WebGLTexture
  private lutEnabled = false
  private lutSize = 2
  private imageWidth = 0
  private imageHeight = 0
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  /** Image-adaptive Shadows/Blacks zone pivots (display-referred luma). */
  private toneZones = { blackLo: 0.02, blackHi: 0.18, shadowLo: 0.04, shadowHi: 0.48 }
  private sliderTune: SliderTuneState = createDefaultSliderTune()

  constructor(canvas: HTMLCanvasElement) {
    // sRGB preview so on-screen colors match JPEG/PNG export (LibRaw + pipeline are sRGB).
    // display-p3 made the canvas look more saturated than the exported file.
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      colorSpace: 'srgb',
    } as WebGLContextAttributes)
    if (!gl) throw new Error('WebGL2 is required. Please use a modern browser.')
    this.canvas = canvas
    this.gl = gl
    this.program = createProgram(gl, fullScreenVert, adjustFrag)
    const vao = gl.createVertexArray()
    if (!vao) throw new Error('Failed to create VAO')
    this.vao = vao

    gl.useProgram(this.program)
    // Prefer high-precision textures so tone math doesn't quantize as hard as RGBA8.
    gl.getExtension('EXT_color_buffer_float')
    gl.getExtension('OES_texture_float_linear')
    gl.getExtension('EXT_float_blend')

    if ('drawingBufferColorSpace' in gl) {
      try {
        ;(gl as WebGL2RenderingContext & { drawingBufferColorSpace: string }).drawingBufferColorSpace =
          'srgb'
      } catch {
        /* ignore */
      }
    }

    const names = [
      'uImage',
      'uCurveLut',
      'uLut3D',
      'uBypass',
      'uTexelSize',
      'uExposure',
      'uContrast',
      'uHighlights',
      'uShadows',
      'uWhites',
      'uBlacks',
      'uTemp',
      'uTint',
      'uVibrance',
      'uSaturation',
      'uLutStrength',
      'uLutSize',
      'uLutEnabled',
      'uGradeShadows',
      'uGradeMidtones',
      'uGradeHighlights',
      'uGradeGlobal',
      'uGradeShadowsLum',
      'uGradeMidtonesLum',
      'uGradeHighlightsLum',
      'uGradeGlobalLum',
      'uGradeBalance',
      'uGradeBlending',
      'uGradeShadowEnd',
      'uGradeHighlightStart',
      'uBlackLo',
      'uBlackHi',
      'uShadowLo',
      'uShadowHi',
      'uExposureScale',
      'uContrastPivot',
      'uContrastStr',
      'uHlLo',
      'uHlHi',
      'uHlPow',
      'uHlBoost',
      'uHlRecover',
      'uHlPeakLo',
      'uHlPeakStr',
      'uHlBleed',
      'uShLoBias',
      'uShHiBias',
      'uShFalloff',
      'uShStrPos',
      'uShStrNeg',
      'uWhLo',
      'uWhHi',
      'uWhPow',
      'uWhAmt',
      'uBkLoBias',
      'uBkHiBias',
      'uBkFalloff',
      'uBkStrPos',
      'uBkStrNeg',
      'uTempScale',
      'uTintGreen',
      'uVibStr',
      'uVibFloor',
      'uSatScale',
      'uCrop',
      'uRotate',
      'uStraighten',
      'uOrientSize',
    ]
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name)
    }
    for (let i = 0; i < 8; i++) {
      this.uniforms[`uHsl[${i}]`] = gl.getUniformLocation(this.program, `uHsl[${i}]`)
      this.uniforms[`uHslRange[${i}]`] = gl.getUniformLocation(
        this.program,
        `uHslRange[${i}]`,
      )
    }

    gl.uniform1i(this.uniforms.uImage, 0)
    gl.uniform1i(this.uniforms.uCurveLut, 1)
    gl.uniform1i(this.uniforms.uLut3D, 2)
    gl.uniform1i(this.uniforms.uLutEnabled, 0)

    this.curveTex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const identity = new Uint8Array(256 * 4)
    for (let i = 0; i < 256; i++) {
      identity[i * 4] = i
      identity[i * 4 + 1] = i
      identity[i * 4 + 2] = i
      identity[i * 4 + 3] = 255
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, identity)

    this.lutTex = gl.createTexture()!
    this.uploadCubeLut(identityCubeLut(2))
    this.lutEnabled = false
  }

  setSliderTune(tune: SliderTuneState): void {
    this.sliderTune = tune
  }

  /** Upload a .cube 3D LUT (or clear with null). */
  setCubeLut(lut: CubeLut | null): void {
    if (!lut) {
      this.uploadCubeLut(identityCubeLut(2))
      this.lutEnabled = false
      return
    }
    this.uploadCubeLut(lut)
    this.lutEnabled = true
  }

  private uploadCubeLut(lut: CubeLut): void {
    const gl = this.gl
    const size = lut.size
    // WebGL expects R fastest, then G, then B — same as typical .cube order.
    const rgba = new Float32Array(size * size * size * 4)
    for (let i = 0, j = 0; i < lut.data.length; i += 3, j += 4) {
      rgba[j] = lut.data[i]!
      rgba[j + 1] = lut.data[i + 1]!
      rgba[j + 2] = lut.data[i + 2]!
      rgba[j + 3] = 1
    }
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA16F,
      size,
      size,
      size,
      0,
      gl.RGBA,
      gl.FLOAT,
      rgba,
    )
    if (gl.getError() !== gl.NO_ERROR) {
      const u8 = new Uint8Array(size * size * size * 4)
      for (let i = 0; i < rgba.length; i++) {
        u8[i] = Math.round(Math.min(1, Math.max(0, rgba[i]!)) * 255)
      }
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        size,
        size,
        size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        u8,
      )
    }
    this.lutSize = size
  }

  private bindEditTextures(): void {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex)
  }

  hasImage(): boolean {
    return this.imageTex !== null && this.imageWidth > 0
  }

  getImageSize(): { width: number; height: number } {
    return { width: this.imageWidth, height: this.imageHeight }
  }

  /** Percentile luma zones so Shadows/Blacks track each photo’s tonal distribution. */
  private computeToneZones(floats: Float32Array, width: number, height: number): void {
    const n = width * height
    const target = Math.min(48_000, n)
    const step = Math.max(1, Math.floor(n / target))
    const samples: number[] = []
    for (let i = 0; i < n; i += step) {
      const o = i * 4
      const y = 0.2126 * floats[o] + 0.7152 * floats[o + 1] + 0.0722 * floats[o + 2]
      samples.push(Math.min(1, Math.max(0, y)))
    }
    samples.sort((a, b) => a - b)
    const pct = (p: number) => {
      const idx = Math.min(samples.length - 1, Math.max(0, Math.floor(p * (samples.length - 1))))
      return samples[idx] ?? 0
    }

    let blackLo = pct(0.01)
    let blackHi = pct(0.12)
    let shadowLo = pct(0.02)
    let shadowHi = pct(0.48)

    // Enforce usable widths (high-key / low-key images otherwise collapse the masks)
    blackHi = Math.max(blackHi, blackLo + 0.1)
    blackHi = Math.min(blackHi, 0.42)
    shadowLo = Math.min(shadowLo, blackLo + 0.02)
    shadowHi = Math.max(shadowHi, blackHi + 0.18, shadowLo + 0.28)
    shadowHi = Math.min(shadowHi, 0.72)

    this.toneZones = { blackLo, blackHi, shadowLo, shadowHi }
  }

  setImage(data: Float32Array | Uint8ClampedArray, width: number, height: number): void {
    const gl = this.gl
    if (this.imageTex) gl.deleteTexture(this.imageTex)
    const tex = gl.createTexture()
    if (!tex) throw new Error('Failed to create image texture')
    this.imageTex = tex
    this.imageWidth = width
    this.imageHeight = height

    const floats =
      data instanceof Float32Array
        ? data
        : (() => {
            const out = new Float32Array(width * height * 4)
            for (let i = 0; i < data.length; i++) out[i] = data[i] / 255
            return out
          })()

    this.computeToneZones(floats, width, height)

    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    // Prefer float so Exposure has real headroom above display white.
    while (gl.getError() !== gl.NO_ERROR) {
      /* drain */
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16F,
      width,
      height,
      0,
      gl.RGBA,
      gl.FLOAT,
      floats,
    )
    if (gl.getError() !== gl.NO_ERROR) {
      const u8 = new Uint8Array(width * height * 4)
      for (let i = 0; i < floats.length; i++) {
        u8[i] = Math.round(Math.min(Math.max(floats[i], 0), 1) * 255)
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, u8)
      if (gl.getError() !== gl.NO_ERROR) {
        throw new Error('Failed to upload image texture')
      }
    }
  }

  private updateCurve(edits: EditParams): void {
    const master = sampleCurve(edits.curve, 256)
    const red = sampleCurve(edits.curveRed, 256)
    const green = sampleCurve(edits.curveGreen, 256)
    const blue = sampleCurve(edits.curveBlue, 256)
    const bytes = new Uint8Array(256 * 4)
    for (let i = 0; i < 256; i++) {
      const m = master[i]!
      // Master then per-channel (lookup channel curve at master output)
      const mi = Math.min(255, Math.max(0, Math.round(m * 255)))
      bytes[i * 4] = Math.round(red[mi]! * 255)
      bytes[i * 4 + 1] = Math.round(green[mi]! * 255)
      bytes[i * 4 + 2] = Math.round(blue[mi]! * 255)
      bytes[i * 4 + 3] = 255
    }
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
  }

  private setUniforms(edits: EditParams, bypass: boolean, applyCrop = true): void {
    const gl = this.gl
    const u = this.uniforms
    gl.uniform1i(u.uBypass, bypass ? 1 : 0)
    gl.uniform2f(
      u.uTexelSize,
      this.imageWidth > 0 ? 1 / this.imageWidth : 0,
      this.imageHeight > 0 ? 1 / this.imageHeight : 0,
    )
    gl.uniform1f(u.uExposure, edits.exposure)
    gl.uniform1f(u.uContrast, edits.contrast)
    gl.uniform1f(u.uHighlights, edits.highlights)
    gl.uniform1f(u.uShadows, edits.shadows)
    gl.uniform1f(u.uWhites, edits.whites)
    gl.uniform1f(u.uBlacks, edits.blacks)
    gl.uniform1f(u.uTemp, edits.temp)
    gl.uniform1f(u.uTint, edits.tint)
    gl.uniform1f(u.uVibrance, edits.vibrance)
    gl.uniform1f(u.uSaturation, edits.saturation)
    gl.uniform1f(u.uLutStrength, edits.lutStrength)
    gl.uniform1f(u.uLutSize, this.lutSize)
    gl.uniform1i(u.uLutEnabled, this.lutEnabled ? 1 : 0)
    gl.uniform1f(u.uBlackLo, this.toneZones.blackLo)
    gl.uniform1f(u.uBlackHi, this.toneZones.blackHi)
    gl.uniform1f(u.uShadowLo, this.toneZones.shadowLo)
    gl.uniform1f(u.uShadowHi, this.toneZones.shadowHi)

    const t = this.sliderTune
    gl.uniform1f(u.uExposureScale, t.exposure.scale)
    gl.uniform1f(u.uContrastPivot, t.contrast.pivot)
    gl.uniform1f(u.uContrastStr, t.contrast.strength)
    gl.uniform1f(u.uHlLo, t.highlights.zoneLo)
    gl.uniform1f(u.uHlHi, t.highlights.zoneHi)
    gl.uniform1f(u.uHlPow, t.highlights.falloff)
    gl.uniform1f(u.uHlBoost, t.highlights.boostEv)
    gl.uniform1f(u.uHlRecover, t.highlights.recoverEv)
    gl.uniform1f(u.uHlPeakLo, t.highlights.peakLo)
    gl.uniform1f(u.uHlPeakStr, t.highlights.peakEv)
    gl.uniform1f(u.uHlBleed, t.highlights.bleed)
    gl.uniform1f(u.uShLoBias, t.shadows.loBias)
    gl.uniform1f(u.uShHiBias, t.shadows.hiBias)
    gl.uniform1f(u.uShFalloff, t.shadows.falloff)
    gl.uniform1f(u.uShStrPos, t.shadows.strPos)
    gl.uniform1f(u.uShStrNeg, t.shadows.strNeg)
    gl.uniform1f(u.uWhLo, t.whites.zoneLo)
    gl.uniform1f(u.uWhHi, t.whites.zoneHi)
    gl.uniform1f(u.uWhPow, t.whites.falloff)
    gl.uniform1f(u.uWhAmt, t.whites.amount)
    gl.uniform1f(u.uBkLoBias, t.blacks.loBias)
    gl.uniform1f(u.uBkHiBias, t.blacks.hiBias)
    gl.uniform1f(u.uBkFalloff, t.blacks.falloff)
    gl.uniform1f(u.uBkStrPos, t.blacks.strPos)
    gl.uniform1f(u.uBkStrNeg, t.blacks.strNeg)
    gl.uniform1f(u.uTempScale, t.temp.kelvinScale)
    gl.uniform1f(u.uTintGreen, t.tint.green)
    gl.uniform1f(u.uVibStr, t.vibrance.strength)
    gl.uniform1f(u.uVibFloor, t.vibrance.floor)
    gl.uniform1f(u.uSatScale, t.saturation.scale)

    const crop = applyCrop ? clampCrop(edits.crop ?? FULL_CROP) : FULL_CROP
    const rotate = normalizeRotate(edits.rotate ?? 0)
    const orient = orientedSize(this.imageWidth, this.imageHeight, rotate)
    gl.uniform4f(u.uCrop, crop.x, crop.y, crop.w, crop.h)
    gl.uniform1f(u.uRotate, rotate)
    gl.uniform1f(u.uStraighten, edits.straighten ?? 0)
    gl.uniform2f(u.uOrientSize, Math.max(1, orient.width), Math.max(1, orient.height))

    HUE_BANDS.forEach((band, i) => {
      const h = edits.hsl[band]
      gl.uniform3f(u[`uHsl[${i}]`], h.hue, h.sat, h.lum)
      gl.uniform3f(
        u[`uHslRange[${i}]`],
        h.center ?? DEFAULT_HSL_RANGES[band].center,
        h.width ?? DEFAULT_HSL_RANGES[band].width,
        h.softness ?? 100,
      )
    })

    const g = edits.colorGrading
    gl.uniform3f(u.uGradeShadows, g.shadows.hue, g.shadows.sat, 0)
    gl.uniform3f(u.uGradeMidtones, g.midtones.hue, g.midtones.sat, 0)
    gl.uniform3f(u.uGradeHighlights, g.highlights.hue, g.highlights.sat, 0)
    gl.uniform3f(u.uGradeGlobal, g.global.hue, g.global.sat, 0)
    gl.uniform1f(u.uGradeShadowsLum, g.shadowsLum)
    gl.uniform1f(u.uGradeMidtonesLum, g.midtonesLum)
    gl.uniform1f(u.uGradeHighlightsLum, g.highlightsLum)
    gl.uniform1f(u.uGradeGlobalLum, g.globalLum)
    gl.uniform1f(u.uGradeBalance, g.balance)
    gl.uniform1f(u.uGradeBlending, g.blending)
    gl.uniform1f(u.uGradeShadowEnd, g.shadowEnd ?? 45)
    gl.uniform1f(u.uGradeHighlightStart, g.highlightStart ?? 55)
  }

  /**
   * Draw into the canvas at the given display size (CSS pixels × dpr handled by caller).
   * The image is letterboxed to fit while preserving aspect ratio; pan/zoom applied in CSS on the canvas wrapper.
   */
  render(
    edits: EditParams,
    options: {
      bypass?: boolean
      width: number
      height: number
      padRight?: number
      applyCrop?: boolean
      box?: { left: number; width: number }
      view?: {
        zoom: number
        panX: number
        panY: number
        originX: number
        originY: number
      }
    },
  ): void {
    if (!this.imageTex) return
    const gl = this.gl
    const { width, height } = options
    const bypass = options.bypass ?? false
    const applyCrop = options.applyCrop !== false
    const crop = applyCrop ? clampCrop(edits.crop ?? FULL_CROP) : FULL_CROP
    const rotate = normalizeRotate(edits.rotate ?? 0)
    const orient = orientedSize(this.imageWidth, this.imageHeight, rotate)
    const dispW = Math.max(1, orient.width * crop.w)
    const dispH = Math.max(1, orient.height * crop.h)

    this.canvas.width = width
    this.canvas.height = height

    const padRight = Math.max(0, Math.min(width - 1, Math.round(options.padRight ?? 0)))
    const boxLeft = Math.round(options.box?.left ?? 0)
    const boxW = Math.max(1, Math.round(options.box?.width ?? (width - padRight)))
    const scale = Math.min(boxW / dispW, height / dispH)
    const drawW = Math.max(1, Math.round(dispW * scale))
    const drawH = Math.max(1, Math.round(dispH * scale))
    const ox = boxLeft + Math.floor((boxW - drawW) / 2)
    const oy = Math.floor((height - drawH) / 2)

    // SDR base — always correct midtones
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, width, height)
    gl.clearColor(0.059, 0.059, 0.059, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)

    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
    this.updateCurve(edits)
    this.setUniforms(edits, bypass, applyCrop)

    this.bindEditTextures()

    const view = options.view
    const vx = view
      ? view.originX + (ox - view.originX) * view.zoom + view.panX
      : ox
    const vy = view
      ? view.originY + (oy - view.originY) * view.zoom - view.panY
      : oy
    const vw = view ? drawW * view.zoom : drawW
    const vh = view ? drawH * view.zoom : drawH
    gl.viewport(Math.round(vx), Math.round(vy), Math.max(1, Math.round(vw)), Math.max(1, Math.round(vh)))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /**
   * Render the processed image into an SDR RGBA buffer (optionally downscaled).
   * WebGL is bottom-up; set `flipY` for ImageData / vision / export.
   */
  private readProcessedRgba(
    edits: EditParams,
    bypass: boolean,
    maxEdge: number | null,
    flipY: boolean,
  ): { width: number; height: number; pixels: Uint8Array } | null {
    if (!this.imageTex || this.imageWidth <= 0) return null
    const gl = this.gl

    const crop = clampCrop(edits.crop ?? FULL_CROP)
    const rotate = normalizeRotate(edits.rotate ?? 0)
    const orient = orientedSize(this.imageWidth, this.imageHeight, rotate)
    let w = Math.max(1, Math.round(orient.width * crop.w))
    let h = Math.max(1, Math.round(orient.height * crop.h))
    if (maxEdge != null) {
      const scale = Math.min(1, maxEdge / Math.max(w, h))
      w = Math.max(1, Math.round(w * scale))
      h = Math.max(1, Math.round(h * scale))
    }

    const fbo = gl.createFramebuffer()
    const tex = gl.createTexture()
    if (!fbo || !tex) return null

    const filter = maxEdge != null ? gl.LINEAR : gl.NEAREST
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)

    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)

    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
    this.updateCurve(edits)
    this.setUniforms(edits, bypass, true)

    this.bindEditTextures()
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    const pixels = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(fbo)
    gl.deleteTexture(tex)

    if (!flipY) return { width: w, height: h, pixels }

    const flipped = new Uint8Array(w * h * 4)
    const row = w * 4
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * row
      flipped.set(pixels.subarray(src, src + row), y * row)
    }
    return { width: w, height: h, pixels: flipped }
  }

  /**
   * Sample a downscaled processed frame and build RGB + luminance histograms.
   * Cheap enough to refresh while dragging tone sliders.
   */
  computeHistogram(
    edits: EditParams,
    bypass = false,
    bins = 256,
    maxEdge = 280,
  ): { r: Float32Array; g: Float32Array; b: Float32Array; l: Float32Array } | null {
    const frame = this.readProcessedRgba(edits, bypass, maxEdge, false)
    if (!frame) return null

    const r = new Float32Array(bins)
    const g = new Float32Array(bins)
    const b = new Float32Array(bins)
    const l = new Float32Array(bins)
    const last = bins - 1
    const { pixels } = frame

    for (let i = 0; i < pixels.length; i += 4) {
      const rv = pixels[i]!
      const gv = pixels[i + 1]!
      const bv = pixels[i + 2]!
      r[Math.min(last, rv)]++
      g[Math.min(last, gv)]++
      b[Math.min(last, bv)]++
      const luma = Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv)
      l[Math.min(last, luma)]++
    }

    return { r, g, b, l }
  }

  /** Render full-resolution image into an offscreen canvas for export. */
  exportPixels(edits: EditParams, bypass = false): ImageData {
    if (!this.imageTex) throw new Error('No image loaded')
    const frame = this.readProcessedRgba(edits, bypass, null, true)
    if (!frame) throw new Error('Failed to create export FBO')
    return new ImageData(
      new Uint8ClampedArray(frame.pixels),
      frame.width,
      frame.height,
    )
  }

  dispose(): void {
    const gl = this.gl
    if (this.imageTex) gl.deleteTexture(this.imageTex)
    gl.deleteTexture(this.curveTex)
    gl.deleteTexture(this.lutTex)
    gl.deleteVertexArray(this.vao)
    gl.deleteProgram(this.program)
  }

  /**
   * Dispose and free the WebGL context immediately instead of waiting for GC.
   * Browsers cap live contexts and evict the oldest (usually the main viewport).
   * Only for throwaway canvases: a canvas whose context was lost can't render again.
   */
  disposeAndReleaseContext(): void {
    this.dispose()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
