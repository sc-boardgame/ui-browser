export type Canvas = HTMLCanvasElement
export type Context = CanvasRenderingContext2D

export function newCanvas(width: number, height: number): Canvas {
  return Object.assign(document.createElement('canvas'), { width, height })
}

export function contextOf(canvas: Canvas, readBack = false): Context {
  const context = canvas.getContext('2d', readBack ? { willReadFrequently: true } : undefined)
  if (!context) throw new Error('No 2D canvas available')
  return context
}

type Rgb = [number, number, number]

/** Hue in degrees and saturation 0–1 of a pixel. */
export function hueOf([r, g, b]: Rgb): { hue: number; saturation: number } {
  const max = Math.max(r, g, b)
  const range = max - Math.min(r, g, b)
  if (!range) return { hue: 0, saturation: 0 }
  const sixth =
    max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4
  return { hue: sixth * 60, saturation: range / max }
}

/** The colour of a hue and saturation with the given brightest channel. */
export function rgbOf(hue: number, saturation: number, max: number): Rgb {
  const channel = (n: number) => {
    const k = (n + hue / 60 + 6) % 6
    return max - max * saturation * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return [channel(5), channel(3), channel(1)]
}

const wrap = (degrees: number) => ((degrees % 360) + 360) % 360

/** Share of a picture's other hues that stays when it gets a new main one. */
const HUE_SPREAD = 0.4

/** Gives the picture another main hue; its other hues move closer to it. A grey one gets some. */
export function recolour(pixels: Uint8ClampedArray, hue: number, minSaturation = 0.3): void {
  let x = 0
  let y = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const c = hueOf([pixels[i]!, pixels[i + 1]!, pixels[i + 2]!])
    const weight = c.saturation * Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
    x += Math.cos((c.hue * Math.PI) / 180) * weight
    y += Math.sin((c.hue * Math.PI) / 180) * weight
  }
  const main = (Math.atan2(y, x) * 180) / Math.PI
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!]
    const c = hueOf(rgb)
    // A pixel without a colour of its own takes the new one.
    const away = c.saturation < 0.08 ? 0 : wrap(c.hue - main + 180) - 180
    const turned = hue + away * HUE_SPREAD
    const out = rgbOf(wrap(turned), Math.max(c.saturation, minSaturation), Math.max(...rgb))
    pixels.set(out, i)
  }
}

/** Turns only the hues from `from` to `to` (which may run past 360) by `turn` degrees. */
export function shiftHues(
  pixels: Uint8ClampedArray,
  [from, to]: readonly [number, number],
  turn: number,
  skip: (pixel: number) => boolean = () => false,
): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!]
    const max = Math.max(...rgb)
    if (max - Math.min(...rgb) < 26) continue
    const c = hueOf(rgb)
    if (wrap(c.hue - from) > to - from || skip(i / 4)) continue
    pixels.set(rgbOf(wrap(c.hue + turn), c.saturation, max), i)
  }
}
