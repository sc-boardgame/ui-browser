import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeUiScale } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'
import { DESIGN_WIDTH_PX } from './PlayerCard'

/**
 * [Iteration 16] `hud/left/PlayerCard.css` + `src/index.css`'s widened `--rail-w` — the geometry
 * half of the player-card redesign. Successor to `PlayerOverviewCard.test.ts` (deleted with the
 * component it measured) and to `bottomHudScaling.test.ts`'s `fit arithmetic — FactionPanel` block
 * (likewise), both of which asked questions this file re-asks about the replacement.
 *
 * ⚠ THE SCALING RULE INVERTS HERE, and an agent "fixing" this file needs to know it first.
 * Everywhere else in this HUD, doc 03 §2.4's invariant is *"every fixed px dimension is written
 * `calc(Npx * var(--ui-scale))`"*, and `bottomHudScaling.test.ts` enforces it by counting bare px
 * literals. `PlayerCard.css` deliberately does the opposite: it has NO `--ui-scale` term at all,
 * because it is scaled by CSS container queries against whatever width its container gives it (see
 * that file's own header for the full argument). Adding `--ui-scale` terms to it would double-scale
 * every dimension — `--rail-w` already carries the `--ui-scale` factor — and shrink the card
 * quadratically on a phone. The assertions below pin the container-relative form ON PURPOSE.
 *
 * jsdom resolves no `calc()`/`var()`/`cqw` and runs no layout engine, so — exactly as the
 * predecessor files did — every number here is computed by a PURE mirror of the real declaration,
 * with the declaration itself pinned as text beside it.
 */
const LEFT_DIR = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(LEFT_DIR, '../..')

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

const cardCss = stripComments(readFileSync(resolve(LEFT_DIR, 'PlayerCard.css'), 'utf8'))
const indexCss = stripComments(readFileSync(resolve(SRC_ROOT, 'index.css'), 'utf8'))
const cardTsx = readFileSync(resolve(LEFT_DIR, 'PlayerCard.tsx'), 'utf8')

// ── 1. The container-query scaling contract ───────────────────────────────────────────────────

describe('PlayerCard.css — container-relative, not --ui-scale-relative', () => {
  it('establishes an inline-size query container on the card root', () => {
    expect(cardCss).toContain('container-type: inline-size;')
  })

  it('defines --pcu as one design pixel: 100cqw divided by the design width the component exports', () => {
    expect(cardCss).toContain(`--pcu: calc(100cqw / ${DESIGN_WIDTH_PX});`)
    expect(cardTsx).toContain(`export const DESIGN_WIDTH_PX = ${DESIGN_WIDTH_PX}`)
  })

  it('carries NO var(--ui-scale) / var(--ui-font-scale) term — that would double-scale against --rail-w', () => {
    expect(cardCss).not.toContain('--ui-scale')
    expect(cardCss).not.toContain('--ui-font-scale')
  })

  it('every dimensional px literal is inside a calc(N * var(--pcu)) — bare px is reserved for hairline borders', () => {
    const bare = stripCalc(cardCss).match(/[0-9]+(?:\.[0-9]+)?px/g) ?? []
    // The only bare px allowed: 1px borders/hairlines, which doc 03 §4 keeps unscaled everywhere in
    // this codebase (a sub-device-pixel border disappears). Anything else is a dimension that
    // forgot its --pcu.
    expect(bare.every((literal) => literal === '1px')).toBe(true)
  })

  it('authors NO :hover rule — the card is a readout, and its per-element affordances are title/aria-label attributes a touch device can reach', () => {
    expect(cardCss).not.toContain(':hover')
    expect(cardTsx).toMatch(/title=\{/)
  })
})

/** Removes every balanced `calc(...)` span, leaving only what is declared BARE — the same
 *  stack-based scan `bottomHudScaling.test.ts` uses (a regex can't handle nesting). */
function stripCalc(css: string): string {
  let out = ''
  let i = 0
  while (i < css.length) {
    if (css.startsWith('calc(', i)) {
      let depth = 1
      let j = i + 5
      while (j < css.length && depth > 0) {
        if (css[j] === '(') depth++
        else if (css[j] === ')') depth--
        j++
      }
      i = j
    } else {
      out += css[i]
      i++
    }
  }
  return out
}

// ── 2. --rail-w, widened for this card ────────────────────────────────────────────────────────

/** PURE mirror of `--rail-w`'s own `clamp()` — the declaration is pinned as text below, so this
 *  cannot drift from it silently. */
function railWidthPx(vw: number, vh: number): number {
  const scale = computeUiScale(vw, vh)
  return Math.max(190 * scale, Math.min(0.16 * vw, 280 * scale))
}

describe('--rail-w — widened from clamp(140px·s, 12.5vw, 220px·s) for the redesigned card', () => {
  it('reads exactly as index.css declares it', () => {
    expect(indexCss).toContain('--rail-w: clamp(calc(190px * var(--ui-scale)), 16vw, calc(280px * var(--ui-scale)));')
  })

  const CASES = [
    { label: '1280×720 (desktop)', vw: 1280, vh: 720, before: 160, after: 204.8 },
    { label: '1920×1080 (large desktop, both terms clamp at the max)', vw: 1920, vh: 1080, before: 220, after: 280 },
    { label: '852×393 (phone landscape)', vw: 852, vh: 393, before: 106.5, after: 136.32 },
    { label: '393×852 (phone portrait, where the floor binds)', vw: 393, vh: 852, before: 70, after: 95 },
  ]

  it.each(CASES)('$label — resolves to $after (was $before)', ({ vw, vh, after }) => {
    expect(railWidthPx(vw, vh)).toBeCloseTo(after, 2)
  })

  it.each(CASES)('$label — the card is wider than before, at every reference viewport', ({ vw, vh, before }) => {
    expect(railWidthPx(vw, vh)).toBeGreaterThan(before)
  })

  it('the phone-portrait cost is the expensive one, and is stated rather than hidden: 17.8% -> 24.2% of the viewport width', () => {
    expect(70 / 393).toBeCloseTo(0.178, 3)
    expect(railWidthPx(393, 852) / 393).toBeCloseTo(0.242, 3)
  })

  it('the 393×852 floor binds over the 16vw proportion, exactly as the 12.5vw one used to', () => {
    const scale = computeUiScale(393, 852)
    expect(scale).toBe(0.5)
    expect(190 * scale).toBe(95)
    expect(0.16 * 393).toBeCloseTo(62.88, 2)
    expect(190 * scale).toBeGreaterThan(0.16 * 393)
  })
})

// ── 3. Fit: does the bottom-left card clear the rail above it? ────────────────────────────────

describe("fit arithmetic — the local card against the rail's bottom reserve", () => {
  /**
   * The card's rendered height at each rail width, MEASURED in headless Chromium against the real
   * component — not derived here from the stylesheet's numbers. Deriving it was the first attempt
   * and it was wrong by a quarter, because a sum down the flow missed that the buildings column runs
   * the full height of the body BESIDE the name rather than under it. A measurement cannot make
   * that class of mistake.
   *
   * The ratio is listed per width rather than as one constant because two terms in the card do not
   * scale with it: the 1px hairline borders (unscaled on purpose, doc 03 §4) and the browser's
   * sub-pixel rounding of a dozen `cqw` terms. Both are fixed costs, so they weigh more the narrower
   * the card is — which is why the ratio climbs as the rail shrinks.
   */
  const MEASURED = [
    { label: '1920×1080 (large desktop)', vw: 1920, vh: 1080, railW: 280, cardH: 183 },
    { label: '1280×720 (desktop)', vw: 1280, vh: 720, railW: 204.8, cardH: 138 },
    { label: '852×393 (phone landscape, hazard H9)', vw: 852, vh: 393, railW: 136.32, cardH: 97 },
    { label: '393×852 (phone portrait)', vw: 393, vh: 852, railW: 95, cardH: 72 },
  ]

  /** PURE mirror of `--player-card-h` (`src/index.css`) — the rail's own reserve for this card. */
  const PLAYER_CARD_RATIO = 0.77
  function playerCardTokenHeightPx(vw: number, vh: number): number {
    return railWidthPx(vw, vh) * PLAYER_CARD_RATIO
  }

  /** PURE mirror of what `.hud-left-rail` now subtracts at the bottom. */
  function railBottomReservePx(vw: number, vh: number): number {
    return Math.max(bottomBarHeightPx(vh, computeUiScale(vw, vh)), playerCardTokenHeightPx(vw, vh))
  }

  it('--player-card-h is declared as --rail-w times the bound, and the rail reserves max() of it and --bottom-h', () => {
    expect(indexCss).toContain(`--player-card-h: calc(var(--rail-w) * ${PLAYER_CARD_RATIO});`)
    const railCss = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8'))
    expect(railCss).toContain('max(var(--bottom-h), var(--player-card-h))')
  })

  it.each(MEASURED)('$label — the measurement was taken at the width --rail-w really resolves to', ({ vw, vh, railW }) => {
    expect(railWidthPx(vw, vh)).toBeCloseTo(railW, 2)
  })

  it.each(MEASURED)('$label — the token bounds the measured height from ABOVE (over-reserving is the safe direction)', ({ vw, vh, cardH }) => {
    expect(playerCardTokenHeightPx(vw, vh)).toBeGreaterThanOrEqual(cardH)
  })

  it('0.77 clears the worst measured ratio — the narrowest rail, where the unscaled 1px terms weigh most', () => {
    const worst = Math.max(...MEASURED.map((m) => m.cardH / m.railW))
    expect(worst).toBeCloseTo(0.7579, 3)
    expect(PLAYER_CARD_RATIO).toBeGreaterThan(worst)
  })

  // `.player-card--local` is bottom-anchored at `var(--safe-bottom)`; `.hud-left-rail`'s box stops
  // at `calc(100dvh − … − max(--bottom-h, --player-card-h) − var(--safe-bottom))`. So the two never
  // overlap exactly when the card fits inside that reserve. This is the same question
  // `bottomHudScaling.test.ts` asked of `FactionPanel` — and, unlike then, the answer is NOT
  // "`--bottom-h` alone is enough": at three of these four viewports it is not, which is precisely
  // why `--player-card-h` exists.
  it.each(MEASURED)("$label — the card fits inside the rail's bottom reserve, so it never covers the opponent list", ({ vw, vh, cardH }) => {
    expect(cardH).toBeLessThanOrEqual(railBottomReservePx(vw, vh))
  })

  it('--bottom-h alone would NOT have been enough at three of the four viewports — the cases that motivate --player-card-h', () => {
    const short = MEASURED.filter((m) => m.cardH > bottomBarHeightPx(m.vh, computeUiScale(m.vw, m.vh)))
    expect(short.map((m) => m.label)).toEqual([
      '1920×1080 (large desktop)',
      '1280×720 (desktop)',
      '852×393 (phone landscape, hazard H9)',
    ])
  })

  it('at 393×852 --bottom-h is still the larger term, so the rail reserve is byte-identical to before', () => {
    expect(railBottomReservePx(393, 852)).toBe(bottomBarHeightPx(852, computeUiScale(393, 852)))
  })
})

// ── 4. Placement: the local variant takes over FactionPanel's exact box ────────────────────────

describe('.player-card--local — the box FactionPanel used to occupy', () => {
  const localRule = cardCss.match(/\.player-card--local\s*\{([^}]*)\}/)?.[1] ?? ''

  it('is fixed to the left edge at the rail\'s own width — strictly left of PlayBoundary, i.e. outside the map viewport', () => {
    expect(localRule).toMatch(/position:\s*fixed/)
    expect(localRule).toMatch(/left:\s*0/)
    expect(localRule).toMatch(/width:\s*var\(--rail-w\)/)
  })

  it('is bottom-anchored on --safe-bottom, the same anchor the bottom HUD\'s clusters use', () => {
    expect(localRule).toMatch(/bottom:\s*var\(--safe-bottom\)/)
  })

  it('re-enables pointer events on itself — .hud-bottom-hud is pointer-events: none', () => {
    expect(localRule).toMatch(/pointer-events:\s*auto/)
  })

  it('the RAIL variant declares no positioning of its own — it is a plain flow child of .hud-left-rail', () => {
    expect(cardCss).not.toMatch(/\.player-card--rail\s*\{/)
  })
})
