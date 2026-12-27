/**
 * Pins the CSS mechanism that stops `<CommonPlayArea>` sitting under the LeftRail. `left` now
 * clears the rail's own width token before adding the same breathing gap.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cssAtRule, cssRule, readCss } from '../common/cssTestkit'
import { PHONE_MEDIA_QUERY } from '../common/phoneViewport'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(__dirname, 'CommonPlayArea.css')
const css = readFileSync(CSS_PATH, 'utf8')

function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1)
    throw new Error(`CommonPlayArea.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  const bodyEnd = css.indexOf('}', bodyStart)
  return css.slice(bodyStart, bodyEnd)
}

describe('CommonPlayArea.css — the top-left menu clears the LeftRail (03 §6.2)', () => {
  it('.common-play-area anchors left past the rail AND its in-play tab column, not flush against the edge', () => {
    const body = ruleBody('.common-play-area')
    expect(body).toMatch(
      /left:\s*calc\(var\(--hud-gap\)\s*\+\s*var\(--rail-w\)\s*\+\s*var\(--inplay-toggle-w\)/,
    )
    expect(body).not.toMatch(/left:\s*var\(--space-2\);/)
  })

  it('.common-play-area hangs from the top edge of the screen (only the safe-area inset above it)', () => {
    const body = ruleBody('.common-play-area')
    expect(body).toMatch(/top:\s*var\(--safe-top\);/)
  })

  it('goes below the phase strip on a phone, where the strip fills the row', () => {
    const phone = cssAtRule(readCss('./CommonPlayArea.css', import.meta.url), PHONE_MEDIA_QUERY)
    expect(cssRule(phone, '.common-play-area')).toMatch(/top:\s*var\(--hud-safe-top\);/)
  })
})
