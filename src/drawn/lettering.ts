import type { Context } from './colour'

export const FONTS = {
  title: 'DrawnTitle',
  narrow: 'DrawnNarrow',
  body: 'DrawnBody',
} as const

const BODY_STACK = `${FONTS.body}, Verdana, sans-serif`

/** [family, file, weight, style] */
export const FONT_FILES: readonly [string, string, string, string][] = [
  [FONTS.title, 'orbitron-900', '900', 'normal'],
  [FONTS.narrow, 'share-tech-mono-400', '400', 'normal'],
  [FONTS.body, 'dejavu-sans-400', '400', 'normal'],
  [FONTS.body, 'dejavu-sans-700', '700', 'normal'],
  [FONTS.body, 'dejavu-sans-400-italic', '400', 'italic'],
  [FONTS.body, 'dejavu-sans-700-italic', '700', 'italic'],
]

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Outline {
  colour: string
  width: number
}

interface TitleOptions {
  x: number
  y: number
  maxWidth: number
  size: number
  lines?: 1 | 2
  fill?: string
  outline?: Outline
}

/** Printed titles mix capitals with two small letters, a and n, drawn as tall as the capitals. */
const SMALL = new Set(['A', 'N'])
const SMALL_SCALE = 1.36
const SMALL_SQUEEZE = 0.8

function titleRow(
  c: Context,
  text: string,
  x: number,
  y: number,
  size: number,
  paint?: Pick<TitleOptions, 'fill' | 'outline'>,
): number {
  let width = 0
  for (const char of text.toUpperCase()) {
    const small = SMALL.has(char)
    const glyph = small ? char.toLowerCase() : char
    const squeeze = small ? SMALL_SQUEEZE : 1
    c.font = `900 ${small ? size * SMALL_SCALE : size}px ${FONTS.title}, sans-serif`
    if (paint) {
      c.save()
      c.translate(x + width, y)
      c.scale(squeeze, 1)
      if (paint.outline) {
        c.lineWidth = paint.outline.width
        c.strokeStyle = paint.outline.colour
        c.lineJoin = 'round'
        c.strokeText(glyph, 0, 0)
      }
      c.fillStyle = paint.fill ?? '#121212'
      c.fillText(glyph, 0, 0)
      c.restore()
    }
    width += c.measureText(glyph).width * squeeze + size * 0.02
  }
  return width
}

/** The split into two rows whose longer row is shortest. */
export function splitInTwo(text: string, width: (row: string) => number): string[] {
  const words = text.split(' ')
  let best: { rows: string[]; width: number } = { rows: [text], width: width(text) }
  for (let i = 1; i < words.length; i++) {
    const rows = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const wide = Math.max(...rows.map(width))
    if (wide < best.width) best = { rows, width: wide }
  }
  return best.rows
}

export function drawTitle(c: Context, text: string, o: TitleOptions): void {
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  const width = (row: string) => titleRow(c, row, 0, 0, o.size)
  const rows = o.lines !== 1 && width(text) > o.maxWidth ? splitInTwo(text, width) : [text]
  const size = Math.min(o.size, (o.size * o.maxWidth) / Math.max(...rows.map(width), 1))
  rows.forEach((row, i) => {
    const y = o.y + size * 0.36 + (i - (rows.length - 1) / 2) * size * 1.1
    const outline = o.outline && { ...o.outline, width: (o.outline.width * size) / o.size }
    titleRow(c, row, o.x - titleRow(c, row, 0, 0, size) / 2, y, size, { ...o, outline })
  })
}

const BOLD =
  /((?:After purchasing, place|Place) in your play\sarea\.?|(?:Ground\/Flying |Ground |Flying |ground and flying |ground |flying )?[Ss]plash [Dd]amage|Cloaking|Detector|Mind Control|Collateral Damage|Sacrifice|Recharge|Special Victory$|Hero$|Strategy(?= ?$)|(?<![^ ])OR(?![^ ]))/
const HEADING = /^(?:OR|Special Victory|Hero)$/
const ITALIC = /((?:Discard )?\b(?:at the|after|during|when|end of)\b[^.:]{0,70}:)/i

/** A space that lines don't break at. */
const TIED = '\u00a0'

/** A card's text is one string. The printed cards set the opening line and the options apart. */
export function paragraphsOf(text: string): string[] {
  return text
    .replace(/^(Special Victory|Hero): /, '$1\n')
    .replace(/(Discard at the [^.:]{1,80}:) /, '$1\n')
    .replace(/\b(Strategy) (?=Place)/, '$1\n')
    .replace(/((?:After purchasing, place|Place) in your play area\.?) (?=[A-Z])/g, '$1\n')
    .replace(/\sOR\s/g, '\nOR\n')
    .replace(
      /\. (?=(?:If your front-line unit is|When you build|During the next|Then choose|You may then)\b)/g,
      '.\n',
    )
    .replace(/(area\.) (?=\d+ free)/, '$1\n')
    .replace(/(\d) (?=[a-z])/gi, `$1${TIED}`)
    .replace(/play area/g, `play${TIED}area`)
    .split('\n')
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
}

export interface Run {
  text: string
  style: string
}

/** Splits a paragraph into plain, bold and italic runs. Odd pieces of a split are the matches. */
export function runsOf(paragraph: string): Run[] {
  return paragraph
    .split(BOLD)
    .flatMap((piece, i): Run[] =>
      i % 2
        ? [{ text: piece, style: HEADING.test(piece) ? 'italic 700' : '700' }]
        : piece
            .split(ITALIC)
            .map((part, k) => ({ text: part, style: k % 2 ? 'italic 400' : '400' })),
    )
    .filter((run) => run.text)
}

interface Word extends Run {
  width: number
}

interface Row {
  words: Word[]
  width: number
  y: number
}

function wrap(c: Context, paragraphs: Run[][], width: number, size: number) {
  const rows: Row[] = []
  let y = 0
  for (const runs of paragraphs) {
    let words: Word[] = []
    const end = () => {
      while (words.at(-1)?.text === ' ') words.pop()
      if (words.length) {
        rows.push({ words, width: words.reduce((sum, word) => sum + word.width, 0), y })
        y += size * 1.24
      }
      words = []
    }
    let used = 0
    for (const { text, style } of runs) {
      c.font = `${style} ${size}px ${BODY_STACK}`
      for (const part of text.split(/( +)/)) {
        if (!part) continue
        const space = /^ +$/.test(part)
        if (space && !words.length) continue
        const shown = space ? ' ' : part
        const wide = c.measureText(shown).width
        if (!space && used + wide > width && words.length) {
          end()
          used = 0
        }
        words.push({ text: shown, style, width: wide })
        used += wide
      }
    }
    end()
    if (!(runs.length === 1 && runs[0]!.text === 'OR')) y += size * 0.55
  }
  return { rows, height: y - size * 0.55 }
}

/** Wraps and centres a text in a box, as large as it fits. */
export function drawBody(c: Context, text: string, box: Box, largest: number): void {
  const paragraphs = paragraphsOf(text).map(runsOf)
  if (!paragraphs.length) return
  const width = box.right - box.left
  const height = box.bottom - box.top
  let size = largest
  let laid = wrap(c, paragraphs, width, size)
  const tooLarge = () => laid.height > height || laid.rows.some((row) => row.width > width)
  while (tooLarge() && size > 9) laid = wrap(c, paragraphs, width, --size)
  c.fillStyle = '#1c1c1c'
  c.textBaseline = 'alphabetic'
  c.textAlign = 'left'
  const top = box.top + Math.max(0, (height - laid.height) / 2)
  for (const row of laid.rows) {
    let x = (box.left + box.right - row.width) / 2
    for (const word of row.words) {
      c.font = `${word.style} ${size}px ${BODY_STACK}`
      c.fillText(word.text, x, top + row.y + size)
      x += word.width
    }
  }
}

interface NumberOptions {
  x: number
  y: number
  size: number
  fill: string
  outline: Outline
  maxWidth?: number
}

export function drawNumber(c: Context, value: number, o: NumberOptions): void {
  // The printed 0 has no stroke through it and the printed 1 is a plain bar.
  const text = String(value).replaceAll('0', 'O').replaceAll('1', 'I')
  c.font = `900 ${o.size}px ${FONTS.title}, sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.lineJoin = 'round'
  c.lineWidth = o.outline.width
  c.save()
  c.translate(o.x, o.y + o.size * 0.36)
  c.scale(Math.min(0.92, (o.maxWidth ?? Infinity) / c.measureText(text).width), 1)
  c.strokeStyle = o.outline.colour
  c.strokeText(text, 0, 0)
  c.fillStyle = o.fill
  c.fillText(text, 0, 0)
  c.restore()
}

/** One line in the narrow font, made smaller until it fits. */
export function drawNarrow(
  c: Context,
  text: string,
  o: { x: number; y: number; size: number; maxWidth: number; fill: string },
): void {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = o.fill
  c.font = `400 ${o.size}px ${FONTS.narrow}, monospace`
  const width = c.measureText(text).width
  if (width > o.maxWidth) {
    c.font = `400 ${(o.size * o.maxWidth) / width}px ${FONTS.narrow}, monospace`
  }
  c.fillText(text, o.x, o.y)
}
