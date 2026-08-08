/**
 * combatBandOverflow.test.ts — Iteration 13, M9 (doc 04 §2 done-when #2: "Bands 2, 4 and 5 scroll
 * horizontally instead of clipping when a side has many units / modules / cards").
 *
 * NEW test file. Bands 2 (`CombatStagingArea.css`) and 4 (`CombatModulesStrip.css`) already scrolled
 * horizontally before this milestone (`overflow-x: auto`, shipped in iteration 8) — M9's own
 * contribution is the `touch-action: pan-x` declaration on each scroll container, per doc 04 §4's
 * boundary rule ("a Wave-2 milestone that creates/finishes a scroll container owns the
 * `touch-action` on the container it [finishes]... M9's band rows").
 *
 * A pure text-content check, not a computed-style one, for the same reason `CombatViewport.test.tsx`
 * reads CSS files as text elsewhere in this directory: `vite.config.ts`'s `test.css: false` means
 * jsdom never applies these rules, so no computed-style assertion could catch a regression here.
 *
 * Band 5 (hands) is deliberately NOT asserted here — see `CombatHands.css`'s own "Iteration 13, M9"
 * comment and `combatHandConfig.test.ts` for why it needs no scroll container at all.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))

describe('M9: bands 2 and 4 carry touch-action: pan-x on their own horizontal-scroll containers', () => {
  const stagingCss = readFileSync(resolve(__dirname, 'CombatStagingArea.css'), 'utf8')
  const modulesCss = readFileSync(resolve(__dirname, 'CombatModulesStrip.css'), 'utf8')

  it('band 2: .hud-combat-staging__tiles is overflow-x: auto AND touch-action: pan-x, in the same rule', () => {
    const rule = /\.hud-combat-staging__tiles\s*{([^}]*)}/.exec(stagingCss)?.[1] ?? ''
    expect(rule).toMatch(/overflow-x:\s*auto/)
    expect(rule).toMatch(/touch-action:\s*pan-x/)
  })

  it('band 4: .hud-combat-modules__row is overflow-x: auto AND touch-action: pan-x, in the same rule', () => {
    const rule = /\.hud-combat-modules__row\s*{([^}]*)}/.exec(modulesCss)?.[1] ?? ''
    expect(rule).toMatch(/overflow-x:\s*auto/)
    expect(rule).toMatch(/touch-action:\s*pan-x/)
  })
})
