/**
 * Pins the CSS mechanism (docs/agents/tasks/iteration13/03-scaling-and-fit.md §6.2,
 * `04-milestones.md` §2 M10 done-when #3) that stops `<CommonPlayArea>` sitting under the
 * LeftRail. Before this fix `.common-play-area` anchored `left: var(--space-2)` — i.e. flush
 * against the viewport's left EDGE, underneath the rail — at every viewport, desktop included
 * (a pre-existing overlap, not one iteration 13's scaling introduces; flagged for `04-milestones.md`
 * separately). `left` now clears the rail's own width token before adding the same breathing gap.
 *
 * As with `EventCardTray.trayScroll.test.ts`/`BuildOverlay.tileOverflow.test.ts`, this reads the
 * shipped CSS text rather than rendering — jsdom resolves neither `var(--rail-w)` nor `calc()`.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(__dirname, 'CommonPlayArea.css')
const css = readFileSync(CSS_PATH, 'utf8')

function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`CommonPlayArea.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  const bodyEnd = css.indexOf('}', bodyStart)
  return css.slice(bodyStart, bodyEnd)
}

describe('CommonPlayArea.css — the top-left menu clears the LeftRail (03 §6.2)', () => {
  it('.common-play-area anchors left past the rail AND its in-play tab column, not flush against the edge', () => {
    const body = ruleBody('.common-play-area')
    expect(body).toMatch(/left:\s*calc\(var\(--hud-gap\)\s*\+\s*var\(--rail-w\)\s*\+\s*var\(--inplay-toggle-w\)/)
    // The pre-fix literal must be gone, not merely superseded later in the cascade.
    expect(body).not.toMatch(/left:\s*var\(--space-2\);/)
  })

  it('.common-play-area hangs from the top edge of the screen (only the safe-area inset above it)', () => {
    const body = ruleBody('.common-play-area')
    expect(body).toMatch(/top:\s*var\(--safe-top\);/)
  })
})
