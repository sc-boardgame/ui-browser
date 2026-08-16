import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeUiScale } from '../../state/uiScale'
import { isPhoneSizedViewport } from '../common/phoneViewport'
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

  // [Iteration 16 follow-up] The card DOES author one `:hover` rule now — the local card became the
  // Inventory toggle, so it needs a pointer affordance. The invariant that matters is unchanged and
  // is what this now asserts: every `:hover` in this file is inside `@media (hover: hover)`, so a
  // tap on a touch device cannot leave the state stuck on (Iteration 13, M5). The sweep in
  // `hud/common/hoverMediaQuery.test.ts` covers the same rule from the other direction.
  it('every :hover rule is inside @media (hover: hover) — a tap must not leave it stuck', () => {
    const hoverBlocks = cardCss.match(/@media\s*\(\s*hover:\s*hover\s*\)\s*\{[\s\S]*?\n\}/g) ?? []
    const hoversInside = hoverBlocks.join('').match(/:hover/g)?.length ?? 0
    const hoversTotal = cardCss.match(/:hover/g)?.length ?? 0
    expect(hoversTotal).toBeGreaterThan(0)
    expect(hoversInside).toBe(hoversTotal)
  })

  it('per-element affordances are still title/aria-label attributes, which a touch device can reach', () => {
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

/** PURE mirror of `--rail-w` — BOTH branches: the desktop `clamp()`, and the phone override
 *  `index.css` applies inside the shared phone media query. Modelling only the first would report a
 *  95px rail at 393x852 where the real one is 157px, i.e. exactly the case the phone rule exists
 *  for. `isPhoneSizedViewport` is imported rather than re-thresholded so the breakpoint cannot
 *  drift from the one every other phone rule uses. */
function railWidthPx(vw: number, vh: number): number {
  if (isPhoneSizedViewport(vw, vh)) return Math.min(0.4 * vw, 0.34 * vh)
  const scale = computeUiScale(vw, vh)
  return Math.max(190 * scale, Math.min(0.16 * vw, 280 * scale))
}

describe('--rail-w — widened for the redesigned card, and widened AGAIN on a phone', () => {
  it('the desktop expression reads exactly as index.css declares it', () => {
    expect(indexCss).toContain('--rail-w: clamp(calc(190px * var(--ui-scale)), 16vw, calc(280px * var(--ui-scale)));')
  })

  it('the phone override reads exactly as index.css declares it, inside the shared phone query', () => {
    expect(indexCss).toContain('--rail-w-phone: min(40vw, 34vh);')
    expect(indexCss).toContain('--rail-w: var(--rail-w-phone);')
    expect(indexCss).toContain('@media (max-width: 767.98px), (max-height: 479.98px)')
  })

  const CASES = [
    { label: '1280×720 (desktop)', vw: 1280, vh: 720, before: 160, after: 204.8, phone: false },
    { label: '1920×1080 (large desktop, the cap binds)', vw: 1920, vh: 1080, before: 220, after: 280, phone: false },
    { label: '852×393 (phone landscape)', vw: 852, vh: 393, before: 106.5, after: 133.62, phone: true },
    { label: '393×852 (phone portrait)', vw: 393, vh: 852, before: 70, after: 157.2, phone: true },
  ]

  it.each(CASES)('$label — resolves to $after (was $before before iteration 16)', ({ vw, vh, after }) => {
    expect(railWidthPx(vw, vh)).toBeCloseTo(after, 2)
  })

  it.each(CASES)('$label — the card is wider than before, at every reference viewport', ({ vw, vh, before }) => {
    expect(railWidthPx(vw, vh)).toBeGreaterThan(before)
  })

  it.each(CASES)('$label — the phone branch is taken exactly when the shared breakpoint says so', ({ vw, vh, phone }) => {
    expect(isPhoneSizedViewport(vw, vh)).toBe(phone)
  })

  // The maintainer's report was "on mobile the cards are too small". The phone rule is what answers
  // it, and this is the size of that answer: the desktop expression floors at 95px on a 393px-wide
  // phone (both of its terms shrink there — `--ui-scale` bottoms out at 0.5 and 16vw is tiny), for a
  // card designed at 490px.
  it('the phone rule is what makes the difference — the desktop expression alone would give 95px at 393×852', () => {
    const scale = computeUiScale(393, 852)
    expect(scale).toBe(0.5)
    const desktopExpression = Math.max(190 * scale, Math.min(0.16 * 393, 280 * scale))
    expect(desktopExpression).toBe(95)
    expect(railWidthPx(393, 852)).toBeCloseTo(157.2, 2)
    expect(railWidthPx(393, 852) / desktopExpression).toBeGreaterThan(1.6)
  })

  it("the phone rule's height term is what keeps a LANDSCAPE phone sane — 40vw alone would take 341px of an 852px screen", () => {
    expect(0.4 * 852).toBeCloseTo(340.8, 1)
    expect(railWidthPx(852, 393)).toBeCloseTo(133.62, 2)
  })

  it('the map-width cost is stated, not hidden: a portrait phone gives the rail 40% of its width, up from 17.8% pre-iteration-16', () => {
    expect(70 / 393).toBeCloseTo(0.178, 3)
    expect(railWidthPx(393, 852) / 393).toBeCloseTo(0.4, 3)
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
   * Re-measured after the two changes that moved these numbers: the buildings column became a fixed
   * three tiles (`buildingRows`), and the phone rule widened `--rail-w` on the two phone viewports.
   */
  const MEASURED = [
    { label: '1920×1080 (large desktop)', vw: 1920, vh: 1080, railW: 280, cardH: 190 },
    { label: '1280×720 (desktop)', vw: 1280, vh: 720, railW: 204.8, cardH: 145 },
    { label: '852×393 (phone landscape, hazard H9)', vw: 852, vh: 393, railW: 133.62, cardH: 102 },
    { label: '393×852 (phone portrait)', vw: 393, vh: 852, railW: 157.2, cardH: 116 },
  ]

  /** PURE mirror of `--player-card-h` (`src/index.css`) — the rail's own reserve for this card.
   *  A proportional term plus a flat one: the card proper scales with its width, the 1px hairlines
   *  and sub-pixel rounding do not. See that token's own note for the fit. */
  const CARD_H_SLOPE = 0.63
  const CARD_H_INTERCEPT_PX = 26
  function playerCardTokenHeightPx(vw: number, vh: number): number {
    return railWidthPx(vw, vh) * CARD_H_SLOPE + CARD_H_INTERCEPT_PX
  }

  /** PURE mirror of what `.hud-left-rail` now subtracts at the bottom. */
  function railBottomReservePx(vw: number, vh: number): number {
    return Math.max(bottomBarHeightPx(vh, computeUiScale(vw, vh)), playerCardTokenHeightPx(vw, vh))
  }

  it('--player-card-h is declared as that two-term expression, and the rail reserves max() of it and --bottom-h', () => {
    expect(indexCss).toContain(
      `--player-card-h: calc(var(--rail-w) * ${CARD_H_SLOPE} + ${CARD_H_INTERCEPT_PX}px);`,
    )
    const railCss = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8'))
    expect(railCss).toContain('max(var(--bottom-h), var(--player-card-h))')
  })

  it.each(MEASURED)('$label — the measurement was taken at the width --rail-w really resolves to', ({ vw, vh, railW }) => {
    expect(railWidthPx(vw, vh)).toBeCloseTo(railW, 2)
  })

  it.each(MEASURED)('$label — the token bounds the measured height from ABOVE (over-reserving is the safe direction)', ({ vw, vh, cardH }) => {
    expect(playerCardTokenHeightPx(vw, vh)).toBeGreaterThanOrEqual(cardH)
  })

  it('the bound is snug everywhere — under ~16px of headroom, not an order of magnitude of wasted rail', () => {
    for (const m of MEASURED) {
      const slack = playerCardTokenHeightPx(m.vw, m.vh) - m.cardH
      expect(slack, `${m.label} slack`).toBeGreaterThan(5)
      expect(slack, `${m.label} slack`).toBeLessThan(16)
    }
  })

  it('a single flat RATIO could not have bounded these — which is why the token has an intercept', () => {
    const ratios = MEASURED.map((m) => m.cardH / m.railW)
    expect(Math.min(...ratios)).toBeCloseTo(0.6786, 3)
    expect(Math.max(...ratios)).toBeCloseTo(0.7633, 3)
  })

  // `.player-card--local` is bottom-anchored at `var(--safe-bottom)`; `.hud-left-rail`'s box stops
  // at `calc(100dvh − … − max(--bottom-h, --player-card-h) − var(--safe-bottom))`. So the two never
  // overlap exactly when the card fits inside that reserve. This is the same question
  // `bottomHudScaling.test.ts` asked of `FactionPanel` — and, unlike then, the answer is NOT
  // "`--bottom-h` alone is enough": at every one of these four viewports it is not, which is
  // precisely why `--player-card-h` exists.
  it.each(MEASURED)("$label — the card fits inside the rail's bottom reserve, so it never covers the opponent list", ({ vw, vh, cardH }) => {
    expect(cardH).toBeLessThanOrEqual(railBottomReservePx(vw, vh))
  })

  // Every one of the four, now. Before the phone rule widened `--rail-w`, 393x852 was the one
  // viewport where `--bottom-h` (100px) still exceeded the card (72px) and the reserve was
  // byte-identical to the pre-iteration-16 rail; the bigger phone card (110px) closed that gap too.
  it('--bottom-h alone would NOT have been enough at ANY of the four viewports — the whole case for --player-card-h', () => {
    for (const m of MEASURED) {
      expect(m.cardH, `${m.label}: card vs --bottom-h`).toBeGreaterThan(
        bottomBarHeightPx(m.vh, computeUiScale(m.vw, m.vh)),
      )
    }
  })

  it('so the reserve is the card term at every reference viewport, never --bottom-h', () => {
    for (const m of MEASURED) {
      expect(railBottomReservePx(m.vw, m.vh), `${m.label}`).toBe(playerCardTokenHeightPx(m.vw, m.vh))
    }
  })
})

// ── 3b. The rail as a layout track ──────────────────────────────────────────────────────────

describe('.hud-left-rail — an invisible track, not a panel', () => {
  const railCss = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8'))
  const railRule = railCss.match(/\.hud-left-rail\s*\{([^}]*)\}/)?.[1] ?? ''

  it('paints nothing — no background, no border', () => {
    expect(railRule).not.toMatch(/background/)
    expect(railRule).not.toMatch(/border(?!-box)/)
  })

  // Maintainer: "the space between the player cards does not accept touch input for the map". The
  // rail's box spans the whole left column; once it stopped being an opaque panel, swallowing every
  // event in that column became a bug. Same postmortem `BottomHud.css` carries for its clusters:
  // a layout box is not a hit area.
  it('is pointer-events: none, with only the cards themselves re-enabling it', () => {
    expect(railRule).toMatch(/pointer-events:\s*none/)
    const childRule = railCss.match(/\.hud-left-rail\s*>\s*\*\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(childRule).toMatch(/pointer-events:\s*auto/)
  })

  it('still scrolls — pointer-events: none removes hit-testing on the box, not scrollability', () => {
    expect(railRule).toMatch(/overflow-y:\s*auto/)
    expect(railRule).toMatch(/touch-action:\s*pan-y/)
  })
})

describe('the rail fits up to five opponents without scrolling', () => {
  const railCss = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8'))

  it('the fitting width is derived from --rail-h, the gaps, and the card-height model', () => {
    expect(railCss).toContain('--rail-fit-card-w')
    expect(railCss).toContain('var(--rail-count, 3)')
    // The two corrections the first cut needed, both pinned so neither can quietly come back out:
    // the rail's own vertical padding, and the larger intercept the inverse uses.
    expect(railCss).toContain('var(--space-2) * 2')
    expect(railCss).toContain('34px')
  })

  it('applies it as a CAP, never a stretch — small opponent counts keep full-size cards', () => {
    expect(railCss).toMatch(/width:\s*min\(100%,\s*var\(--rail-fit-card-w\)\)/)
  })

  /** PURE mirror of `--rail-fit-card-w`, and of the card-height model it inverts. */
  function fitCardWidthPx(railHeightPx: number, count: number, gapPx: number): number {
    const perCard = (railHeightPx - gapPx * 2 - (count - 1) * gapPx) / count
    return (perCard - 34) / 0.63
  }
  /** `--player-card-h`'s own model — the bound this inverse is the inverse OF. */
  const cardHeightPx = (w: number) => 0.63 * w + 26

  // MEASURED in headless Chromium against the real rail with five seeded opponents at 1280x720:
  // rail 205x549, cards 105x94, `scrollHeight === clientHeight` (no overflow), last card's bottom
  // 519 inside a column ending at 557. The arithmetic below reproduces that.
  it('five opponents at 1280x720 fit inside the column, with real margin', () => {
    const railH = 549
    const gap = 8
    const w = Math.min(204.8, fitCardWidthPx(railH, 5, gap))
    expect(w).toBeGreaterThan(90)
    expect(w).toBeLessThan(120)
    const stack = 5 * cardHeightPx(w) + 4 * gap + gap * 2
    expect(stack).toBeLessThanOrEqual(railH)
  })

  it('two or three opponents are unaffected — the cap never binds, so those cards stay full size', () => {
    for (const count of [1, 2, 3]) {
      expect(fitCardWidthPx(549, count, 8)).toBeGreaterThan(204.8)
    }
  })
})

// ── 4. Placement: the local variant takes over FactionPanel's exact box ────────────────────────

describe('.player-card--local — the box FactionPanel used to occupy', () => {
  const localRule = cardCss.match(/\.player-card--local\s*\{([^}]*)\}/)?.[1] ?? ''

  it("is fixed to the viewport frame's own left inset — --hud-gap, with NO --safe-left term", () => {
    expect(localRule).toMatch(/position:\s*fixed/)
    expect(localRule).toMatch(/left:\s*var\(--hud-gap\)/)
    expect(localRule).toMatch(/width:\s*var\(--rail-w\)/)
  })

  // ⚠️ THE REGRESSION GUARD. `--safe-left` is 44-59 CSS px on a notched iPhone in landscape — the
  // only orientation this app runs in on a handheld since the orientation gate landed — and at DPR 3
  // that is ~180 physical px of blank space before the first card. It was reported as a left margin
  // three times, and two earlier fixes each addressed a different half of it (first the card
  // SHRINKING, when it was `padding-left`; then nothing, when it moved to `left` and kept the exact
  // same offset). Neither this rule nor `.hud-left-rail`'s may carry the term again — see
  // `LeftRail.css`'s `left` declaration for the full account and for the precedent
  // (`PlayBoundary.css` dropped it from its own frame for the same reason).
  it('carries NO --safe-left, in any form — the margin reported three times', () => {
    expect(localRule).not.toContain('--safe-left')
    expect(localRule).not.toMatch(/padding-left/)
    const railRule = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8')).match(
      /\.hud-left-rail\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(railRule).not.toContain('--safe-left')
    expect(railRule).toMatch(/left:\s*var\(--hud-gap\)/)
  })

  // `--safe-bottom` is a different question and STAYS: the home indicator is a physical obstruction
  // across the bottom edge, and this is the one card that is actually interactive (the Inventory
  // toggle). The notch argument above does not transfer to it.
  it('is bottom-anchored on --safe-bottom plus the frame inset', () => {
    expect(localRule).toMatch(/bottom:\s*calc\(var\(--safe-bottom\) \+ var\(--hud-gap\)\)/)
  })

  it("the rail starts at the frame's own top edge — the first card is at the very top", () => {
    const railRule = stripComments(readFileSync(resolve(LEFT_DIR, 'LeftRail.css'), 'utf8')).match(
      /\.hud-left-rail\s*\{([^}]*)\}/,
    )?.[1] ?? ''
    expect(railRule).toMatch(/top:\s*calc\(var\(--safe-top\) \+ var\(--hud-gap\)\)/)
    expect(railRule).not.toContain('--topbar-h)')
  })

  it('re-enables pointer events on itself — .hud-bottom-hud is pointer-events: none', () => {
    expect(localRule).toMatch(/pointer-events:\s*auto/)
  })

  it('the RAIL variant declares no positioning of its own — it is a plain flow child of .hud-left-rail', () => {
    expect(cardCss).not.toMatch(/\.player-card--rail\s*\{/)
  })
})
