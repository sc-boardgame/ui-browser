import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Test helpers for reading the shipped stylesheets: jsdom neither loads nor lays out CSS. */

const COMMENTS = /\/\*[\s\S]*?\*\//g

/** The stylesheet at `path`, relative to the test file's `import.meta.url`, without comments. */
export function readCss(path: string, testUrl: string): string {
  return readFileSync(fileURLToPath(new URL(path, testUrl)), 'utf8').replace(COMMENTS, '')
}

interface Block {
  head: string
  body: string
}

function blocks(css: string): Block[] {
  const out: Block[] = []
  let depth = 0
  let from = 0
  let open = 0
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && depth++ === 0) open = i
    else if (css[i] === '}' && --depth === 0) {
      out.push({
        head: css.slice(from, open).trim().replace(/\s+/g, ' '),
        body: css.slice(open + 1, i),
      })
      from = i + 1
    } else if (css[i] === ';' && depth === 0) from = i + 1
  }
  return out
}

/** Every declaration for exactly this selector outside at-rules. Throws if there is none, so a
 *  rename fails loudly. */
export function cssRule(css: string, selector: string): string {
  const found = blocks(css).filter(
    (b) => !b.head.startsWith('@') && b.head.split(/,\s*(?![^(]*\))/).includes(selector),
  )
  if (found.length === 0) throw new Error(`no CSS rule for ${selector}`)
  return found.map((b) => b.body.trim()).join('\n')
}

/** The contents of every at-rule whose prelude contains `query`. */
export function cssAtRule(css: string, query: string): string {
  const found = blocks(css).filter((b) => b.head.startsWith('@') && b.head.includes(query))
  if (found.length === 0) throw new Error(`no at-rule matching ${query}`)
  return found.map((b) => b.body).join('\n')
}

export function hasCssRule(css: string, selector: string): boolean {
  return blocks(css).some((b) => b.head.split(/,\s*(?![^(]*\))/).includes(selector))
}

interface FlatRule {
  /** The preludes of the at-rules around it, outermost first. */
  media: string[]
  selector: string
  body: string
}

/** Every rule of the stylesheet, including those inside at-rules. */
export function cssRules(css: string, media: string[] = []): FlatRule[] {
  return blocks(css).flatMap((b) =>
    b.head.startsWith('@media') || b.head.startsWith('@supports')
      ? cssRules(b.body, [...media, b.head])
      : b.head.startsWith('@')
        ? []
        : [{ media, selector: b.head, body: b.body }],
  )
}

/** Every stylesheet under src/, comments stripped, by its path relative to src/. */
export function allStylesheets(): { file: string; css: string }[] {
  const src = fileURLToPath(new URL('../../', import.meta.url))
  return readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css'))
    .sort()
    .map((file) => ({ file, css: readFileSync(src + file, 'utf8').replace(COMMENTS, '') }))
}
