// Color math: WCAG contrast and OKLab interpolation for tonal ramps.

export function hexToRgb(hex) {
  const h = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`Expected #RRGGBB, got "${hex}"`)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}

export function rgbToHex([r, g, b]) {
  return `#${[r, g, b]
    .map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`
}

const toLinear = (c) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const fromLinear = (l) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)

/** WCAG 2.x relative luminance. */
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2.x contrast ratio, 1 to 21. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function toOklab(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return rgbToHex([
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ])
}

/** OKLab chroma: how colorful a color looks, 0 for a gray. */
export function chroma(hex) {
  const [, a, b] = toOklab(hex)
  return Math.hypot(a, b)
}

export function mixOklab(a, b, t) {
  const [x, y] = [toOklab(a), toOklab(b)]
  return fromOklab([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t))
}

/** A 12-step ramp, piecewise interpolated in OKLab between anchors ({step: hex}, steps 1..12). Anchors are reproduced exactly. */
export function ramp(anchors) {
  const steps = Object.keys(anchors).map(Number).sort((a, b) => a - b)
  if (steps[0] !== 1 || steps[steps.length - 1] !== 12) throw new Error('ramp anchors must include steps 1 and 12')
  const out = []
  for (let n = 1; n <= 12; n++) {
    const hi = steps.find((s) => s >= n)
    const lo = [...steps].reverse().find((s) => s <= n)
    out.push(hi === lo ? anchors[hi].toUpperCase() : mixOklab(anchors[lo], anchors[hi], (n - lo) / (hi - lo)))
  }
  return out
}

/** AA thresholds: text 4.5, large 3, ui (non-text) 3. `decorative` is reported but never gated. */
export const LEVEL_MIN = { text: 4.5, large: 3, ui: 3, decorative: 1 }
