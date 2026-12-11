#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uImage;
/** RGBA 256×1: R/G/B = per-channel after master (A unused). Master baked into each. */
uniform sampler2D uCurveLut;
uniform sampler3D uLut3D;
uniform bool uBypass;
uniform vec2 uTexelSize;

uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;
uniform float uTemp;
uniform float uTint;
uniform float uVibrance;
uniform float uSaturation;
uniform float uLutStrength;
uniform float uLutSize;
uniform bool uLutEnabled;

// HSL: 8 bands × hue/sat/lum packed as vec3
uniform vec3 uHsl[8];
// Per-band center degrees, full width degrees, softness 0–100.
uniform vec3 uHslRange[8];

uniform vec3 uGradeShadows;
uniform vec3 uGradeMidtones;
uniform vec3 uGradeHighlights;
uniform vec3 uGradeGlobal;
uniform float uGradeShadowsLum;
uniform float uGradeMidtonesLum;
uniform float uGradeHighlightsLum;
uniform float uGradeGlobalLum;
uniform float uGradeBalance;
uniform float uGradeBlending;
uniform float uGradeShadowEnd;
uniform float uGradeHighlightStart;

/** Per-image adaptive zones (display-referred luminance percentiles). */
uniform float uBlackLo;
uniform float uBlackHi;
uniform float uShadowLo;
uniform float uShadowHi;

/** Per-slider math (advanced configuration). */
uniform float uExposureScale;
uniform float uContrastPivot;
uniform float uContrastStr;
uniform float uHlLo;
uniform float uHlHi;
uniform float uHlPow;
uniform float uHlBoost;
uniform float uHlRecover;
uniform float uHlPeakLo;
uniform float uHlPeakStr;
uniform float uHlBleed;
uniform float uShLoBias;
uniform float uShHiBias;
uniform float uShFalloff;
uniform float uShStrPos;
uniform float uShStrNeg;
uniform float uWhLo;
uniform float uWhHi;
uniform float uWhPow;
uniform float uWhAmt;
uniform float uBkLoBias;
uniform float uBkHiBias;
uniform float uBkFalloff;
uniform float uBkStrPos;
uniform float uBkStrNeg;
uniform float uTempScale;
uniform float uTintGreen;
uniform float uVibStr;
uniform float uVibFloor;
uniform float uSatScale;

/** Crop in oriented-image UV: xy = origin, zw = size. Full frame is (0,0,1,1). */
uniform vec4 uCrop;
/** Clockwise quarter-turn of the photo: 0 / 90 / 180 / 270. */
uniform float uRotate;
/** Fine straighten in degrees, clockwise. */
uniform float uStraighten;
/** Pixel size of the oriented full image (before crop), for aspect-correct straighten. */
uniform vec2 uOrientSize;

float luminance(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float srgbChannelToLinear(float c) {
  float a = abs(c);
  float lin = a <= 0.04045 ? a / 12.92 : pow((a + 0.055) / 1.055, 2.4);
  return sign(c) * lin;
}

float linearChannelToSrgb(float c) {
  float a = abs(c);
  float s = a <= 0.0031308 ? a * 12.92 : 1.055 * pow(a, 1.0 / 2.4) - 0.055;
  return sign(c) * s;
}

vec3 srgbToLinear(vec3 c) {
  return vec3(srgbChannelToLinear(c.r), srgbChannelToLinear(c.g), srgbChannelToLinear(c.b));
}

vec3 linearToSrgb(vec3 c) {
  return vec3(linearChannelToSrgb(c.r), linearChannelToSrgb(c.g), linearChannelToSrgb(c.b));
}

vec3 mapToDisplayLinear(vec3 c) {
  vec3 lin = srgbToLinear(max(c, 0.0));
  float y = max(luminance(lin), 1e-8);
  float yOut = min(y, 1.0);
  return lin * (yOut / y);
}

vec3 rgbToHsl(vec3 c) {
  float maxc = max(max(c.r, c.g), c.b);
  float minc = min(min(c.r, c.g), c.b);
  float l = (maxc + minc) * 0.5;
  float d = maxc - minc;
  if (d < 1e-5) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / (2.0 - maxc - minc) : d / (maxc + minc);
  float h;
  if (maxc == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (maxc == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  h /= 6.0;
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0 / 2.0) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hslToRgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  if (s < 1e-5) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

/** Daylight Kelvin → RGB (Tanner Helland), then gains vs 5500K + tint. */
vec3 kelvinToRgb(float kelvin) {
  float temp = clamp(kelvin, 1000.0, 40000.0) / 100.0;
  float r;
  float g;
  float b;
  if (temp <= 66.0) {
    r = 255.0;
    g = 99.4708025861 * log(temp) - 161.1195681661;
  } else {
    r = 329.698727446 * pow(temp - 60.0, -0.1332047592);
    g = 288.1221695283 * pow(temp - 60.0, -0.0755148492);
  }
  if (temp >= 66.0) {
    b = 255.0;
  } else if (temp <= 19.0) {
    b = 0.0;
  } else {
    b = 138.5177312231 * log(temp - 10.0) - 305.0447927307;
  }
  return clamp(vec3(r, g, b) / 255.0, 0.0, 1.0);
}

vec3 applyWhiteBalance(vec3 c, float temp, float tint) {
  float kelvin = 5500.0 + temp * uTempScale;
  vec3 ref = kelvinToRgb(5500.0);
  vec3 tgt = kelvinToRgb(kelvin);
  vec3 gains = ref / max(tgt, vec3(1e-4));
  float n = tint / 100.0;
  float tg = uTintGreen;
  gains.g *= 1.0 - n * tg;
  gains.r *= 1.0 + n * tg * 0.48;
  gains.b *= 1.0 + n * tg * 0.48;
  return c * gains;
}

float dither(vec2 uv) {
  float n = fract(sin(dot(uv * vec2(12.9898, 78.233), vec2(1.0))) * 43758.5453);
  return n - 0.5;
}

vec3 shadowCleanSample(vec2 uv, float strength) {
  if (strength < 1e-4) {
    return texture(uImage, uv).rgb;
  }

  vec3 center = texture(uImage, uv).rgb;
  float cy = luminance(center);

  vec2 t = uTexelSize * mix(1.0, 2.25, strength);
  vec3 acc = center;
  float wsum = 1.0;

  vec2 offs[8] = vec2[8](
    vec2( t.x, 0.0), vec2(-t.x, 0.0),
    vec2(0.0,  t.y), vec2(0.0, -t.y),
    vec2( t.x,  t.y), vec2(-t.x,  t.y),
    vec2( t.x, -t.y), vec2(-t.x, -t.y)
  );

  for (int i = 0; i < 8; i++) {
    vec3 s = texture(uImage, uv + offs[i]).rgb;
    float sy = luminance(s);
    float w = exp(-abs(sy - cy) * 18.0);
    acc += s * w;
    wsum += w;
  }

  vec3 blurred = acc / wsum;
  float dark = 1.0 - smoothstep(0.0, 0.35, cy);
  return mix(center, blurred, strength * dark * 0.85);
}

float zoneMask(float y, float lo, float hi) {
  float a = min(lo, hi - 1e-4);
  float b = max(hi, a + 1e-4);
  return 1.0 - smoothstep(a, b, y);
}

/** Exposure stops for the Highlights slider. Recovery is stronger on peaks / superwhites. */
float highlightZoneEv(float hAmt, float Y) {
  float Yh = max(Y, 1e-8);
  float yh = pow(Yh, 1.0 / 2.2);
  float lo = uHlLo;
  float hi = max(uHlHi, lo + 0.04);
  float highlightMask = pow(smoothstep(lo, hi, yh), max(uHlPow, 0.2));
  if (hAmt >= 0.0) {
    return hAmt * uHlBoost * highlightMask;
  }
  float peakLo = uHlPeakLo;
  float peakMask = pow(smoothstep(peakLo, max(peakLo + 0.08, 1.12), yh), 1.75);
  float overStops = max(log2(Yh), 0.0);
  return hAmt * (uHlRecover * highlightMask + uHlPeakStr * peakMask + overStops);
}

/**
 * Uniform RGB gain keeps chromaticity (rgb/Y). Pulling a near-white pixel down
 * then looks neon — the same ratios sit farther from white. Bleed chroma toward
 * achromatic (Lightroom/JPEG-style) so Highlights is a tone control, not a sat boost.
 */
vec3 applyHighlightGain(vec3 linear, float hAmt) {
  if (abs(hAmt) < 1e-4) return linear;

  float Y = max(luminance(linear), 1e-8);
  vec3 rgb = linear * exp2(highlightZoneEv(hAmt, Y));
  float Y2 = max(luminance(rgb), 1e-8);

  float yh = pow(Y, 1.0 / 2.2);
  float zone = pow(smoothstep(uHlLo, max(uHlHi, uHlLo + 0.04), yh), 1.2);
  float peak = pow(smoothstep(0.58, 1.2, yh), 1.25);
  float chromaW = smoothstep(0.08, 0.75, length(linear / Y - vec3(1.0)));
  float bleedScale = clamp(uHlBleed, 0.0, 2.0);

  float bleed;
  if (hAmt < 0.0) {
    float pull = -hAmt;
    float base = pull * zone * mix(0.22, 0.55, peak);
    float candy = pull * chromaW * mix(0.4, 0.85, peak);
    bleed = max(base, candy) * bleedScale;
  } else {
    bleed = hAmt * zone * mix(0.28, 0.55, peak) * bleedScale;
  }

  return mix(vec3(Y2), rgb, 1.0 - clamp(bleed, 0.0, 0.92));
}

vec3 applyBasicTones(
  vec3 linear,
  float exposure,
  float contrast,
  float highlights,
  float shadows,
  float whites,
  float blacks
) {
  linear *= exp2(exposure * uExposureScale);

  float cAmt = clamp(contrast / 50.0, -1.0, 1.0);
  float hAmt = clamp(highlights / 100.0, -1.0, 1.0);
  float sAmt = clamp(shadows / 100.0, -1.0, 1.0);
  float wAmt = clamp(whites / 100.0, -1.0, 1.0);
  float bAmt = clamp(blacks / 100.0, -1.0, 1.0);

  {
    float Ypre = max(luminance(linear), 1e-8);
    float yPre = pow(Ypre, 1.0 / 2.2);

    float blackLo = clamp(uBlackLo + uBkLoBias, 0.0, 0.9);
    float blackHi = max(uBlackHi + uBkHiBias, blackLo + 0.08);
    float shadowLo = clamp(uShadowLo + uShLoBias, 0.0, 0.9);
    float shadowHi = max(uShadowHi + uShHiBias, shadowLo + 0.18);

    float toeW = pow(zoneMask(yPre, blackLo, blackHi), max(uBkFalloff, 0.2));
    float shadowW = pow(zoneMask(yPre, shadowLo, shadowHi), max(uShFalloff, 0.2));
    shadowW *= 1.0 - 0.55 * toeW;

    if (abs(bAmt) > 1e-4) {
      float blackEv = bAmt > 0.0 ? bAmt * uBkStrPos : bAmt * uBkStrNeg;
      linear *= exp2(blackEv * toeW);
    }

    if (abs(sAmt) > 1e-4) {
      float shadowEv = sAmt > 0.0 ? sAmt * uShStrPos : sAmt * uShStrNeg;
      linear *= exp2(shadowEv * shadowW);
    }
  }

  linear = applyHighlightGain(linear, hAmt);

  float Y0 = max(luminance(linear), 1e-8);
  float y0 = pow(Y0, 1.0 / 2.2);
  float y = y0;

  if (abs(cAmt) > 1e-4) {
    float pivot = clamp(uContrastPivot, 0.08, 0.92);
    float g = exp2(cAmt * uContrastStr);
    if (y <= pivot) {
      y = pivot * pow(max(y / pivot, 0.0), g);
    } else {
      y = 1.0 - (1.0 - pivot) * pow(max((1.0 - y) / (1.0 - pivot), 0.0), g);
    }
  }

  float whitesMask = pow(smoothstep(uWhLo, max(uWhHi, uWhLo + 0.04), y0), max(uWhPow, 0.2));

  if (abs(wAmt) > 1e-4) {
    y += wAmt * whitesMask * uWhAmt;
  }

  y = max(y, 0.0);
  float Y1 = pow(y, 2.2);

  return linear * (Y1 / Y0);
}

vec3 applyVibranceSaturation(vec3 c, float vibrance, float saturation) {
  vec3 rgb = clamp(c, 0.0, 1.0);
  float vib = clamp(vibrance / 100.0, -1.0, 1.0);
  float satAmt = clamp(saturation / 100.0, -1.0, 1.0);

  if (abs(vib) > 1e-5) {
    vec3 hsl = rgbToHsl(rgb);
    float sat = hsl.y;
    float highSat = smoothstep(uVibFloor, 1.0, sat);
    if (vib < 0.0) {
      sat /= (1.0 + (-vib) * 2.0 * highSat);
    } else {
      sat = mix(sat, 1.0, vib * highSat * uVibStr);
    }
    hsl.y = clamp(sat, 0.0, 1.0);
    rgb = hslToRgb(hsl);
  }

  // -100 → luminance gray (true B&W). Applied last so it always wins.
  float luma = luminance(rgb);
  rgb = mix(vec3(luma), rgb, 1.0 + satAmt * uSatScale);
  return clamp(rgb, 0.0, 1.0);
}

vec3 applyCurve(vec3 c) {
  return vec3(
    texture(uCurveLut, vec2(clamp(c.r, 0.0, 1.0), 0.5)).r,
    texture(uCurveLut, vec2(clamp(c.g, 0.0, 1.0), 0.5)).g,
    texture(uCurveLut, vec2(clamp(c.b, 0.0, 1.0), 0.5)).b
  );
}

float bandWeight(float hueDeg, int i) {
  float center = uHslRange[i].x;
  float halfW = max(uHslRange[i].y * 0.5, 1.0);
  float softness = clamp(uHslRange[i].z / 100.0, 0.0, 1.0);
  float d = abs(hueDeg - center);
  d = min(d, 360.0 - d);
  float featherStart = halfW * (1.0 - softness);
  return 1.0 - smoothstep(featherStart, halfW, d);
}

vec3 applyHslMixer(vec3 c) {
  vec3 hsl = rgbToHsl(clamp(c, 0.0, 1.0));
  float hueDeg = hsl.x * 360.0;
  float hShift = 0.0;
  float sShift = 0.0;
  float lShift = 0.0;
  float wSum = 0.0;
  for (int i = 0; i < 8; i++) {
    float w = bandWeight(hueDeg, i);
    if (w > 0.0) {
      hShift += uHsl[i].x * w;
      sShift += uHsl[i].y * w;
      lShift += uHsl[i].z * w;
      wSum += w;
    }
  }
  if (wSum > 1e-4) {
    hShift /= wSum;
    sShift /= wSum;
    lShift /= wSum;
  }
  hsl.x = fract(hsl.x + hShift / 360.0);
  hsl.y = clamp(hsl.y * (1.0 + sShift / 100.0), 0.0, 1.0);
  hsl.z = clamp(hsl.z + lShift / 200.0, 0.0, 1.0);
  return hslToRgb(hsl);
}

vec3 wheelColor(vec3 wheel) {
  float h = wheel.x / 360.0;
  float s = clamp(wheel.y / 100.0, 0.0, 1.0);
  if (s < 1e-4) return vec3(0.0);
  return hslToRgb(vec3(h, s, 0.5)) - 0.5;
}

vec3 applyColorGrading(vec3 c) {
  float y = luminance(c);
  float blend = clamp(uGradeBlending / 100.0, 0.05, 1.0);
  float bal = uGradeBalance / 100.0;
  float shadowEnd = clamp(uGradeShadowEnd / 100.0, 0.05, 0.9);
  float highlightStart = clamp(uGradeHighlightStart / 100.0, 0.1, 0.95);

  float shadowMask = 1.0 - smoothstep(0.0, shadowEnd + blend * 0.2 - bal * 0.15, y);
  float highMask = smoothstep(highlightStart - blend * 0.2 - bal * 0.15, 1.0, y);
  float midMask = max(1.0 - shadowMask - highMask, 0.0);

  vec3 tint =
    wheelColor(uGradeShadows) * shadowMask +
    wheelColor(uGradeMidtones) * midMask +
    wheelColor(uGradeHighlights) * highMask +
    wheelColor(uGradeGlobal);

  float lumShift =
    (uGradeShadowsLum / 200.0) * shadowMask +
    (uGradeMidtonesLum / 200.0) * midMask +
    (uGradeHighlightsLum / 200.0) * highMask +
    (uGradeGlobalLum / 200.0);

  vec3 outc = c + tint * 0.85;
  outc += lumShift;
  return clamp(outc, 0.0, 1.5);
}

vec3 applyLut3D(vec3 c) {
  if (!uLutEnabled || uLutStrength < 1e-3) return c;
  // WebGL 3D tex: R→x, G→y, B→z. Shrink to texel centers.
  float n = max(uLutSize, 2.0);
  float scale = (n - 1.0) / n;
  float offset = 0.5 / n;
  vec3 coord = clamp(c, 0.0, 1.0) * scale + offset;
  vec3 mapped = texture(uLut3D, coord).rgb;
  float amt = clamp(uLutStrength / 100.0, 0.0, 1.0);
  return mix(c, mapped, amt);
}

vec2 invertStraighten(vec2 uv) {
  if (abs(uStraighten) < 1e-4) return uv;
  float rad = radians(uStraighten);
  float c = cos(rad);
  float s = sin(rad);
  vec2 size = max(uOrientSize, vec2(1e-6));
  vec2 p = (uv - 0.5) * size;
  vec2 r = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  return r / size + 0.5;
}

vec2 invertRotate(vec2 uv) {
  if (uRotate > 225.0) return vec2(1.0 - uv.y, uv.x);
  if (uRotate > 135.0) return vec2(1.0 - uv.x, 1.0 - uv.y);
  if (uRotate > 45.0) return vec2(uv.y, 1.0 - uv.x);
  return uv;
}

bool outsideUnit(vec2 uv) {
  return uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0;
}

void main() {
  vec2 oriented = uCrop.xy + vUv * uCrop.zw;
  vec2 local = invertStraighten(oriented);
  if (outsideUnit(local)) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 uv = invertRotate(local);
  if (outsideUnit(uv)) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  if (uBypass) {
    fragColor = texture(uImage, uv);
    return;
  }

  float liftAmt = max(uShadows / 100.0, 0.0) * 0.75 + max(uBlacks / 100.0, 0.0) * 0.35;
  liftAmt = clamp(liftAmt, 0.0, 1.0);

  vec3 srcRgb = shadowCleanSample(uv, liftAmt);
  vec3 c = srgbToLinear(srcRgb);
  c = applyWhiteBalance(c, uTemp, uTint);
  c = applyBasicTones(c, uExposure, uContrast, uHighlights, uShadows, uWhites, uBlacks);
  c = max(c, vec3(0.0));
  c = linearToSrgb(c);

  vec3 highlightExcess = max(c - vec3(1.0), vec3(0.0));
  vec3 graded = clamp(c, 0.0, 1.0);
  graded = applyVibranceSaturation(graded, uVibrance, uSaturation);
  graded = applyCurve(graded);
  graded = applyHslMixer(graded);
  graded = applyColorGrading(graded);
  graded = applyLut3D(graded);
  float satF = clamp(1.0 + uSaturation / 100.0, 0.0, 2.0);
  highlightExcess = mix(vec3(luminance(highlightExcess)), highlightExcess, satF);
  c = max(graded, 0.0) + highlightExcess;

  vec3 linSdr = mapToDisplayLinear(c);
  vec3 encoded = linearToSrgb(linSdr);
  float yBand = max(luminance(encoded), 0.0);
  float bandBreak = (1.0 - smoothstep(0.0, 0.2, min(yBand, 1.0))) * 0.003;
  encoded += dither(vUv * 1000.0 + uTexelSize) * bandBreak;
  fragColor = vec4(clamp(encoded, 0.0, 1.0), 1.0);
}
