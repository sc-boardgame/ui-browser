import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  BUILDING_PLACEMENT,
  INVENTORY_PLACEMENT,
  RESOURCE_BUILD_PLACEMENT,
  STAGING_PLACEMENT,
  bottomBarHeightPx,
  buildPanelEdgesPx,
  inventoryLeftEdgePx,
  inventoryMinWidthPx,
  mapDropBandPx,
  resourcesWidthPx,
  space2Px,
  stagingHeightPx,
  stagingRectPx,
  stagingWidthPx,
} from './buildLayout'
import { computeUiScale } from '../../state/uiScale'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// ═════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 13, M8 — docs .../iteration13/04-milestones.md §2 "M8", hazard H1]
//
// A CSS EXPRESSION EVALUATOR, and why this file now carries one.
//
// `buildLayout.ts` holds two models of the same three rectangles: the `ModalPlacement` strings the
// BROWSER lays the panels out with, and the pure `*Px` helpers the map-drop-band maths (and
// `cardEnlargeAnchor.ts`) computes against. Until Iteration 13 the two were joined by hand — the
// TS side mirrored `--space-2` as a bare `8` and `--bottom-h` as a bare `clamp(120, .165h, 200)`,
// each with a comment asking a future reader to keep them in sync.
//
// M1 then scaled both CSS tokens. Both mirrors became wrong at every phone viewport — the browser
// laid out against one number and `mapDropBandPx()` computed against another — **and every test in
// this file still passed**, because the old tests checked each half against a hand-copied literal
// rather than against the other half. That is hazard H1, and it is why the pins below evaluate the
// SHIPPED CSS STRINGS with a real expression evaluator instead of regex-matching their shape. A
// literal can no longer drift from its token, because the assertion reads the literal out of the
// exact string the browser is given.
//
// The evaluator handles only what these placements use: `calc()`, `min()`, `max()`, `+ - * /`,
// parentheses, `px`/`vw`/`vh` lengths, and the two custom properties this layer reads
// (`--space-2`, `--ui-scale`). Anything else throws loudly — a placement that starts using a new
// token fails here rather than being silently skipped, which is the same discipline the previous
// `viewportUnits()` helper had and the reason it is kept.
// ═════════════════════════════════════════════════════════════════════════════════════════════

interface CssEnv {
  /** Viewport width in px — resolves `vw`. */
  w: number
  /** Viewport height in px — resolves `vh`. */
  h: number
  /** `--ui-scale`. `--space-2` resolves to `8 * scale` (index.css: `calc(8px * var(--ui-scale))`). */
  scale: number
}

/** Tokens: numbers-with-optional-unit, `var(--name)`, function names, operators, punctuation. */
const CSS_TOKEN = /\s*(var\(--[a-z0-9-]+\)|[a-z]+\(|[-+*/(),]|[0-9]*\.?[0-9]+(?:px|vw|vh|%)?)/giy

function tokenizeCss(source: string): string[] {
  const tokens: string[] = []
  CSS_TOKEN.lastIndex = 0
  while (CSS_TOKEN.lastIndex < source.length) {
    const at = CSS_TOKEN.lastIndex
    const m = CSS_TOKEN.exec(source)
    if (!m) throw new Error(`unparseable CSS at index ${at}: ${JSON.stringify(source.slice(at))}`)
    tokens.push(m[1])
  }
  return tokens
}

/**
 * Resolve a CSS length expression to px. PURE, and deliberately strict: an unknown custom
 * property, function or unit throws.
 */
export function resolveCss(source: string, env: CssEnv): number {
  const tokens = tokenizeCss(source)
  let i = 0

  const peek = () => tokens[i]
  const take = () => tokens[i++]
  const expect_ = (t: string) => {
    if (take() !== t) throw new Error(`expected ${t} in ${JSON.stringify(source)}`)
  }

  function primary(): number {
    const t = take()
    if (t === undefined) throw new Error(`unexpected end of ${JSON.stringify(source)}`)
    if (t === '(') {
      const v = sum()
      expect_(')')
      return v
    }
    if (t === '-') return -primary()
    if (t === '+') return primary()
    if (t === 'calc(') {
      const v = sum()
      expect_(')')
      return v
    }
    if (t === 'min(' || t === 'max(') {
      const args: number[] = [sum()]
      while (peek() === ',') {
        take()
        args.push(sum())
      }
      expect_(')')
      return t === 'min(' ? Math.min(...args) : Math.max(...args)
    }
    if (t.startsWith('var(')) {
      if (t === 'var(--space-2)') return 8 * env.scale
      if (t === 'var(--ui-scale)') return env.scale
      throw new Error(`buildLayout placements must not read ${t} without this evaluator knowing it`)
    }
    const numeric = /^([0-9]*\.?[0-9]+)(px|vw|vh)?$/.exec(t)
    if (!numeric) throw new Error(`unexpected token ${JSON.stringify(t)} in ${JSON.stringify(source)}`)
    const n = Number(numeric[1])
    switch (numeric[2]) {
      case 'vw':
        return (n / 100) * env.w
      case 'vh':
        return (n / 100) * env.h
      case 'px':
      case undefined:
        return n
      default:
        throw new Error(`unsupported unit ${numeric[2]}`)
    }
  }

  function product(): number {
    let v = primary()
    for (;;) {
      if (peek() === '*') {
        take()
        v *= primary()
      } else if (peek() === '/') {
        take()
        v /= primary()
      } else return v
    }
  }

  function sum(): number {
    let v = product()
    for (;;) {
      if (peek() === '+') {
        take()
        v += product()
      } else if (peek() === '-') {
        take()
        v -= product()
      } else return v
    }
  }

  const value = sum()
  if (i !== tokens.length) throw new Error(`trailing tokens in ${JSON.stringify(source)}`)
  return value
}

describe('the CSS evaluator this file pins the placements with', () => {
  const env = { w: 1000, h: 500, scale: 0.5 }
  it.each([
    ['10px', 10],
    ['10vw', 100],
    ['10vh', 50],
    ['var(--space-2)', 4],
    ['var(--ui-scale)', 0.5],
    ['calc(10px + 2 * var(--space-2))', 18],
    ['calc(100px * var(--ui-scale))', 50],
    ['min(10vw, 300px)', 100],
    ['max(10vw, 300px)', 300],
    ['max(calc(20px * var(--ui-scale)), min(38vw, calc(50vw - 100px)))', 380],
    ['calc(1vw + calc(2px + 3px) + 1 * var(--space-2))', 19],
  ])('%s → %d', (source, expected) => {
    expect(resolveCss(source, env)).toBeCloseTo(expected, 9)
  })

  it('throws on an unknown custom property rather than skipping it', () => {
    expect(() => resolveCss('calc(var(--rail-w) + 1px)', env)).toThrow(/--rail-w/)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// The four reference viewports doc 03/04 are written against, plus the two desktop sizes the
// pre-Iteration-13 tests in this file already used. `scale` is `computeUiScale` — the SAME pure
// function `hud/UiScale.tsx` writes `:root`'s `--ui-scale` from, so "the scale a test uses" and
// "the scale the browser has" are the same definition, not two copies of a table.
// ─────────────────────────────────────────────────────────────────────────────────────────────

const REFERENCE_VIEWPORTS: [number, number, string][] = [
  [393, 852, 'phone portrait'],
  [852, 393, 'phone landscape'],
  [820, 1180, 'tablet portrait'],
  [1280, 720, 'desktop minimum'],
]

/** Every viewport at which `--ui-scale` is exactly 1 — i.e. every viewport hazard H8 says must be
 *  byte-identical to what shipped. */
const DESKTOP_VIEWPORTS: [number, number][] = [
  [1280, 720],
  [1280, 800],
  [1366, 768],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
]

function envFor(w: number, h: number): CssEnv {
  return { w, h, scale: computeUiScale(w, h) }
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Iteration 6 pins, kept. These describe WHAT each placement field means; Iteration 13 changed
// the expressions but not the meanings, so the structural claims survive verbatim and the
// numeric ones are re-stated against the evaluator (see the deliberately-broken pins below).
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('buildLayout: bar-aware bottom edge (doc 06 §2.2)', () => {
  it('RESOURCE_BUILD_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    expect(RESOURCE_BUILD_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
    expect(RESOURCE_BUILD_PLACEMENT.height).toBe('auto')
  })

  it('INVENTORY_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    // > **CORRECTION (maintainer: "on mobile make the inventory stretch over the entire height").**
    // > Both vertical terms now read through a custom property. The FALLBACK is the shipped value
    // > verbatim, which is the whole design: nothing defines these properties except one
    // > phone-sized media query in `BuildOverlay.css`, so every other viewport — and every
    // > consumer of these strings — resolves exactly what it always did. Asserted as
    // > "`var(<name>, <the old value>)`" rather than loosened to a regex, so a change to either
    // > the property name or the fallback still fails here.
    expect(INVENTORY_PLACEMENT.bottom).toBe('var(--build-inventory-bottom, var(--hud-safe-bottom))')
    expect(INVENTORY_PLACEMENT.height).toBe('auto')
  })

  it('RESOURCE_BUILD_PLACEMENT/INVENTORY_PLACEMENT keep top: 2.5vh — Resources literally, Inventory as its fallback', () => {
    expect(RESOURCE_BUILD_PLACEMENT.top).toBe('2.5vh')
    expect(INVENTORY_PLACEMENT.top).toBe('var(--build-inventory-top, 2.5vh)')
  })

  it('ONLY the Inventory is overridable — Staging and Resources stay literal, and that is load-bearing', () => {
    // `stagingRectPx`/`mapDropBandPx` compute the free map drop band from `0.025 * viewportHeightPx`
    // and Staging's own height as NUMBERS (hazard H1's whole subject). Routing those two through a
    // property a media query moves would leave the band arithmetic describing a layout that is no
    // longer on screen — and that band is what a staged unit's drag-to-map release is tested
    // against. The Inventory's vertical extent feeds none of it.
    expect(STAGING_PLACEMENT.top).not.toMatch(/var\(--build-/)
    expect(RESOURCE_BUILD_PLACEMENT.top).not.toMatch(/var\(--build-/)
    expect(RESOURCE_BUILD_PLACEMENT.bottom).not.toMatch(/var\(--build-/)
  })

  it('the phone override exists, moves ONLY those two properties, and keeps the safe-area insets', () => {
    const css = readFileSync(resolve(REPO_ROOT, 'src/hud/build/BuildOverlay.css'), 'utf8')
    const block = css.slice(css.lastIndexOf('@media (max-width'))
    expect(block).toMatch(/--build-inventory-top:\s*var\(--safe-top\)/)
    expect(block).toMatch(/--build-inventory-bottom:\s*var\(--safe-bottom\)/)
    // "Entire height" must still not put content under a notch or a home indicator.
    expect(block).not.toMatch(/--build-inventory-(top|bottom):\s*0/)
  })
})

describe('the three placements keep the field SHAPES their doc comments depend on', () => {
  it('Resources keeps left: 1vw / right: auto — only its width was ever a guess', () => {
    expect(RESOURCE_BUILD_PLACEMENT.left).toBe('1vw')
    expect(RESOURCE_BUILD_PLACEMENT.right).toBe('auto')
  })

  // ⚠️ CHANGED PIN, deliberately — docs .../iteration13/04-milestones.md §6 ("where a pre-existing
  // test must change, change it in its own commit with the reason stated"). It used to read
  // `expect(STAGING_PLACEMENT.height).toBe('30vh')`.
  //
  // The reason: the maintainer's device report asks for exactly this — *"make overall the staging
  // area a little bit bigger in height"* — and `'30vh'` alone is what could not deliver it, because
  // 30vh of a 393px-tall landscape phone is 117.9px against ≈86px of chrome that cannot scale
  // (text at doc 03 §2.3's floor), leaving a 21.7px drop canvas. `30vh` is still the PREFERRED
  // height and still the exact resolved height at every viewport ≥720px tall, which is what keeps
  // the string pin's real content — "Staging is 30vh on desktop" — true; that half is now asserted
  // NUMERICALLY below (`DESKTOP IS UNTOUCHED`, and the resolved-value pins at five scales), which
  // is strictly stronger than the string was: a string pin cannot tell `30vh` from `30vh with a
  // floor that never binds on desktop`, and it is the floor that is the whole change.
  it('Staging keeps top: 2.5vh and right: auto; its height is 30vh with an unscaled floor and cap', () => {
    expect(STAGING_PLACEMENT.top).toBe('2.5vh')
    expect(STAGING_PLACEMENT.right).toBe('auto')
    expect(STAGING_PLACEMENT.height).toBe('min(max(30vh, 168px), 55vh)')
  })

  it('the height floor does NOT scale — the panel chrome it pays for is unscalable text', () => {
    // Doc 03 §2.3 forbids scaling text at or below 16px, and every fixed vertical cost in the
    // Staging panel (title, area labels, value numbers) is such text. A `calc(168px *
    // var(--ui-scale))` floor would shrink exactly in step with the thing it exists to clear, i.e.
    // it would do nothing — the same reasoning doc 03 §6.1's correction (c) applies to the console
    // panel's width floor. Asserted against the shipped string so the shape cannot revert silently.
    expect(STAGING_PLACEMENT.height).not.toMatch(/var\(--ui-scale\)/)
  })

  it('Inventory keeps right: 1.5vw with width: auto — the trap doc 12 §2.3 documents', () => {
    // `width: auto` alongside BOTH `left` and `right` is what makes the browser compute the
    // remaining width itself. [M8] It is also what makes the panel's right edge unconditionally
    // 1.5vw from the viewport edge, so it can never overhang the screen whatever its left edge
    // does — the reason M8 enforced the Inventory's minimum WIDTH one panel to the left (in
    // Staging's own `min()`) instead of adding a `min-width` here.
    expect(INVENTORY_PLACEMENT.right).toBe('1.5vw')
    expect(INVENTORY_PLACEMENT.width).toBe('auto')
  })

  it('BUILDING_PLACEMENT is still the byte-identical alias one pre-existing consumer imports', () => {
    // buildComposition.test.ts (pre-existing, must pass unmodified) still imports the old name.
    expect(BUILDING_PLACEMENT).toBe(INVENTORY_PLACEMENT)
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 13, M8] The pins Iteration 6 wrote as verbatim `calc(...)` strings are DELIBERATELY
// broken here, in exactly the way doc 04 §6 provides for ("Where a pre-existing test must change
// (M8's `buildLayout.test.ts` band pins), change it in its own commit with the reason stated,
// exactly as iteration 6's Stream J did when it deliberately broke M6/D2's own pin").
//
// The reason: `expect(RESOURCE_BUILD_PLACEMENT.width).toBe('calc(234px + 3 * var(--space-2))')`
// pinned the STRING. It could not distinguish "the fixed term is 234px" from "the fixed term is
// 234px AND scales with --ui-scale", which is the entire content of this milestone — and it would
// have gone on passing while `mapDropBandPx` disagreed with it, since nothing compared the two.
// The replacements below pin the RESOLVED VALUE at four scales, which is strictly stronger: they
// still fail if a term is dropped or a multiplier changes, and they additionally fail on the
// drift the string pins were blind to.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('every placement resolves to what the pure helpers compute — at every scale (hazard H1)', () => {
  const CASES: [number, number][] = [
    [393, 852], // scale 0.5   — the floor
    [852, 393], // scale 0.546
    [820, 1180], // scale 0.641
    [1280, 720], // scale 1     — desktop
    [1920, 1080], // scale 1
  ]

  it.each(CASES)('at %d×%d Resources resolves left/width identically in CSS and TS', (w, h) => {
    const env = envFor(w, h)
    const edges = buildPanelEdgesPx(w, env.scale)
    expect(resolveCss(RESOURCE_BUILD_PLACEMENT.left!, env)).toBeCloseTo(edges.resources.left, 9)
    expect(resolveCss(RESOURCE_BUILD_PLACEMENT.width!, env)).toBeCloseTo(resourcesWidthPx(env.scale), 9)
    expect(edges.resources.right - edges.resources.left).toBeCloseTo(resourcesWidthPx(env.scale), 9)
  })

  it.each(CASES)('at %d×%d Staging resolves left/width identically in CSS and TS', (w, h) => {
    const env = envFor(w, h)
    const edges = buildPanelEdgesPx(w, env.scale)
    expect(resolveCss(STAGING_PLACEMENT.left!, env)).toBeCloseTo(edges.staging.left, 9)
    expect(resolveCss(STAGING_PLACEMENT.width!, env)).toBeCloseTo(stagingWidthPx(w, env.scale), 9)
    expect(resolveCss(STAGING_PLACEMENT.top!, env)).toBeCloseTo(stagingRectPx(w, h).top, 9)
    expect(resolveCss(STAGING_PLACEMENT.height!, env)).toBeCloseTo(
      stagingRectPx(w, h).bottom - stagingRectPx(w, h).top,
      9,
    )
    // …and against the named mirror directly (hazard H1's third instance): `stagingRectPx` used to
    // spell the height as a bare `0.3 * h` inline, which no test could distinguish from the CSS
    // once the CSS stopped being a single `vh` token.
    expect(resolveCss(STAGING_PLACEMENT.height!, env)).toBeCloseTo(stagingHeightPx(h), 9)
  })

  it.each(CASES)('at %d×%d Inventory resolves left/right identically in CSS and TS', (w, h) => {
    const env = envFor(w, h)
    const edges = buildPanelEdgesPx(w, env.scale)
    expect(resolveCss(INVENTORY_PLACEMENT.left!, env)).toBeCloseTo(edges.inventory.left, 9)
    expect(w - resolveCss(INVENTORY_PLACEMENT.right!, env)).toBeCloseTo(edges.inventory.right, 9)
    expect(inventoryLeftEdgePx(w, env.scale)).toBeCloseTo(edges.inventory.left, 9)
  })

  // Done-when 6, stated as its own assertion because it is the one the milestone names: the TS
  // band maths must agree with the CSS at `--ui-scale: 0.5`. `--space-2` is 4px there, not 8.
  it('the TS band maths agrees with the CSS at --ui-scale: 0.5 (done-when 6)', () => {
    const env: CssEnv = { w: 393, h: 852, scale: 0.5 }
    expect(computeUiScale(393, 852)).toBe(0.5)
    expect(space2Px(0.5)).toBe(4)

    const band = mapDropBandPx(393, 852)
    // The band's x-range IS Staging's column, and its top IS Staging's bottom edge — read out of
    // the placement strings the browser is given, not out of the helpers being checked.
    expect(band.left).toBeCloseTo(resolveCss(STAGING_PLACEMENT.left!, env), 9)
    expect(band.right).toBeCloseTo(
      resolveCss(STAGING_PLACEMENT.left!, env) + resolveCss(STAGING_PLACEMENT.width!, env),
      9,
    )
    expect(band.top).toBeCloseTo(
      resolveCss(STAGING_PLACEMENT.top!, env) + resolveCss(STAGING_PLACEMENT.height!, env),
      9,
    )
    // …and its bottom is `--bottom-h`'s own top edge, which at a TALL portrait phone lands on the
    // SCALED MAX (200 × 0.5 = 100px), not the scaled min — doc 03 §2.4's non-obvious result. The
    // pre-M8 mirror computed `clamp(120, 140.58, 200) = 140.58` here and was wrong by 40.58px.
    expect(bottomBarHeightPx(852, 0.5)).toBeCloseTo(100, 9)
    expect(band.bottom).toBeCloseTo(852 - 100, 9)
  })

  it('space2Px does NOT round — CSS calc() does not either (the scaledPx trap)', () => {
    // `state/uiScale.ts`'s `scaledPx` rounds, which is right for a `<Card width>` number and wrong
    // for a mirror of a CSS length: `calc(8px * 0.546)` is 4.368px, and rounding it to 4 would
    // reintroduce exactly the browser-vs-TS disagreement hazard H1 names.
    expect(space2Px(0.546)).toBeCloseTo(4.368, 9)
    expect(space2Px(1)).toBe(8)
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Done-when 5 / hazard H8 — the iteration's central safety claim.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('DESKTOP IS UNTOUCHED — the resolved rects at 1280×720 are today`s, to the pixel (H8)', () => {
  // These six numbers are `verify-geometry.mjs`'s own output for the SHIPPED (pre-M8) layout at
  // 1280×720, ported rather than re-derived (doc 03 §2.6: "port the assertions, do not re-derive
  // them by hand" — a hand-computed draft of these tables contained four errors).
  it('Resources 12.8 → 270.8, Staging 278.8 → 765.2, Inventory 773.2 → 1260.8', () => {
    const edges = buildPanelEdgesPx(1280, computeUiScale(1280, 720))
    expect(edges.resources.left).toBeCloseTo(12.8, 6)
    expect(edges.resources.right).toBeCloseTo(270.8, 6)
    expect(edges.staging.left).toBeCloseTo(278.8, 6)
    expect(edges.staging.right).toBeCloseTo(765.2, 6)
    expect(edges.inventory.left).toBeCloseTo(773.2, 6)
    expect(edges.inventory.right).toBeCloseTo(1260.8, 6)
  })

  it('…and the same six numbers come out of the CSS the browser is actually given', () => {
    const env = envFor(1280, 720)
    expect(resolveCss(RESOURCE_BUILD_PLACEMENT.left!, env)).toBeCloseTo(12.8, 6)
    expect(resolveCss(RESOURCE_BUILD_PLACEMENT.width!, env)).toBeCloseTo(258, 6)
    expect(resolveCss(STAGING_PLACEMENT.left!, env)).toBeCloseTo(278.8, 6)
    expect(resolveCss(STAGING_PLACEMENT.width!, env)).toBeCloseTo(486.4, 6) // exactly 38vw
    expect(resolveCss(INVENTORY_PLACEMENT.left!, env)).toBeCloseTo(773.2, 6)
    expect(1280 - resolveCss(INVENTORY_PLACEMENT.right!, env)).toBeCloseTo(1260.8, 6)
  })

  it('at 1920×1080 too: 19.2 → 277.2, 285.2 → 1014.8, 1022.8 → 1891.2', () => {
    const edges = buildPanelEdgesPx(1920, computeUiScale(1920, 1080))
    expect([edges.resources.left, edges.resources.right]).toEqual([19.2, 277.2])
    expect(edges.staging.left).toBeCloseTo(285.2, 6)
    expect(edges.staging.right).toBeCloseTo(1014.8, 6)
    expect(edges.inventory.left).toBeCloseTo(1022.8, 6)
    expect(edges.inventory.right).toBeCloseTo(1891.2, 6)
  })

  it.each(DESKTOP_VIEWPORTS)(
    'at %d×%d Staging is EXACTLY 38vw — the M8 min()/max() never binds on desktop',
    (w, h) => {
      const scale = computeUiScale(w, h)
      expect(scale).toBe(1)
      expect(stagingWidthPx(w, scale)).toBeCloseTo(0.38 * w, 9)
      // …and the Inventory's left edge is therefore still exactly `39vw + 234px + 5 * 8px`, the
      // Iteration-6 expression this milestone replaced with a chained one.
      expect(inventoryLeftEdgePx(w, scale)).toBeCloseTo(0.39 * w + 234 + 40, 9)
    },
  )

  // [live device defect — the staging height floor] The floor's whole safety argument, asserted
  // rather than assumed: `30vh` of the DOCUMENTED desktop minimum height (720px) is 216px, which
  // already exceeds the 168px floor, so at every viewport `--ui-scale` calls desktop the height is
  // exactly `30vh` and the map band below it is untouched. If someone raises the floor past 216 in
  // future, this fails before the band pins do, and says why.
  it.each(DESKTOP_VIEWPORTS)('at %d×%d Staging is EXACTLY 30vh — the height floor never binds', (w, h) => {
    expect(stagingHeightPx(h)).toBeCloseTo(0.3 * h, 9)
    expect(resolveCss(STAGING_PLACEMENT.height!, envFor(w, h))).toBeCloseTo(0.3 * h, 9)
    const rect = stagingRectPx(w, h)
    expect(rect.bottom - rect.top).toBeCloseTo(0.3 * h, 9)
  })

  it('720px tall is the exact break-even, so the desktop MINIMUM is on the safe side', () => {
    expect(stagingHeightPx(720)).toBe(216) // 30vh, the shipped value
    expect(stagingHeightPx(560)).toBe(168) // …and the floor only takes over well below it
    expect(stagingHeightPx(561)).toBeCloseTo(168.3, 6)
  })

  it.each(DESKTOP_VIEWPORTS)('at %d×%d --bottom-h resolves to its unscaled value', (w, h) => {
    expect(bottomBarHeightPx(h, computeUiScale(w, h))).toBeCloseTo(
      Math.min(Math.max(h * 0.165, 120), 200),
      9,
    )
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Done-when 1–4 and 7's precondition — the portrait-phone repairs, at the four reference
// viewports. Every "today" figure quoted is `verify-geometry.mjs`'s, ported.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('done-when 1 — mapDropBandPx clamps to the viewport and lies entirely on screen', () => {
  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) the band is inside the viewport', (w, h) => {
    const band = mapDropBandPx(w, h)
    expect(band.left).toBeGreaterThanOrEqual(0)
    expect(band.top).toBeGreaterThanOrEqual(0)
    expect(band.right).toBeLessThanOrEqual(w)
    expect(band.bottom).toBeLessThanOrEqual(h)
    expect(band.right).toBeGreaterThanOrEqual(band.left)
    expect(band.bottom).toBeGreaterThanOrEqual(band.top)
  })

  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) the band is NON-EMPTY, not merely ordered', (w, h) => {
    const band = mapDropBandPx(w, h)
    expect(band.right - band.left).toBeGreaterThan(0)
    expect(band.bottom - band.top).toBeGreaterThan(0)
  })

  // The actual defect, stated as a regression pin. TODAY (pre-M8) at 393×852 the band reported
  // 149.3px of width of which only 123.1px existed — non-empty but OPTIMISTIC. Now every reported
  // pixel is a real one, so "reported width" and "on-screen width" are the same number.
  it('at 393×852 the reported band width equals its ON-SCREEN width (the pre-M8 defect)', () => {
    const band = mapDropBandPx(393, 852)
    const onScreen = Math.max(0, Math.min(band.right, 393) - Math.max(band.left, 0))
    expect(band.right - band.left).toBeCloseTo(onScreen, 9)
    expect(onScreen).toBeCloseTo(149.34, 2) // 38vw of 393, now entirely on screen
  })

  // A clamp is only a clamp if it can be observed doing something. At an absurdly narrow viewport
  // the raw Staging column would run off the right edge; the returned rect must not.
  it('clamps rather than reporting a rect that runs off the screen', () => {
    for (const [w, h] of [
      [200, 400],
      [240, 900],
      [280, 640],
    ] as const) {
      const band = mapDropBandPx(w, h)
      expect(band.left, `${w}x${h}`).toBeGreaterThanOrEqual(0)
      expect(band.right, `${w}x${h}`).toBeLessThanOrEqual(w)
      expect(band.top, `${w}x${h}`).toBeGreaterThanOrEqual(0)
      expect(band.bottom, `${w}x${h}`).toBeLessThanOrEqual(h)
      expect(band.right, `${w}x${h}`).toBeGreaterThanOrEqual(band.left)
      expect(band.bottom, `${w}x${h}`).toBeGreaterThanOrEqual(band.top)
    }
  })

  // The LeftRail is the one piece of chrome that could eat into the band's left edge, and doc 04
  // §3's dependency graph names it ("M8 needs M6's --rail-w only for the band's left edge"). It is
  // NOT mirrored in buildLayout.ts, deliberately — a third hand-kept CSS mirror is a third thing
  // for hazard H1 to break. The bound is asserted algebraically instead: `--rail-w` is
  // `clamp(calc(140px * s), 12.5vw, calc(220px * s))`, so it can never exceed `220 * s`.
  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) the band starts past any possible --rail-w', (w, h) => {
    const railUpperBound = 220 * computeUiScale(w, h)
    expect(mapDropBandPx(w, h).left).toBeGreaterThan(railUpperBound)
  })
})

describe('done-when 2 — all three panels have non-zero on-screen width at 393×852', () => {
  // TODAY: Inventory computes to −40.2px, which CSS clamps to 0 — it mounts, occupies no space
  // and shows nothing.
  it('every panel has positive width and lies inside the viewport', () => {
    const edges = buildPanelEdgesPx(393, computeUiScale(393, 852))
    for (const [name, panel] of Object.entries(edges)) {
      expect(panel.left, name).toBeGreaterThanOrEqual(0)
      expect(panel.right, name).toBeLessThanOrEqual(393)
      expect(panel.right - panel.left, name).toBeGreaterThan(0)
    }
  })

  it('the Inventory in particular is comfortably positive, not marginally so', () => {
    const edges = buildPanelEdgesPx(393, computeUiScale(393, 852))
    const width = edges.inventory.right - edges.inventory.left
    expect(width).toBeGreaterThan(90) // ≈95.8px — was −40.2px
    // …and it clears its own content minimum (doc 03 §5.2 step 2: "one scaled tile plus padding"),
    // which is what makes it a panel that shows something rather than one that merely exists.
    expect(width).toBeGreaterThanOrEqual(inventoryMinWidthPx(0.5))
  })

  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) every panel is positive and on screen', (w, h) => {
    const edges = buildPanelEdgesPx(w, computeUiScale(w, h))
    for (const [name, panel] of Object.entries(edges)) {
      expect(panel.right - panel.left, `${name} @ ${w}x${h}`).toBeGreaterThan(0)
      expect(panel.left, `${name} @ ${w}x${h}`).toBeGreaterThanOrEqual(0)
      expect(panel.right, `${name} @ ${w}x${h}`).toBeLessThanOrEqual(w)
    }
  })

  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) every panel clears its content minimum', (w, h) => {
    const scale = computeUiScale(w, h)
    const edges = buildPanelEdgesPx(w, scale)
    // Resources' width IS its content minimum, by construction (two scaled columns + gaps +
    // padding + borders) — asserted as an equality rather than an inequality for that reason.
    expect(edges.resources.right - edges.resources.left).toBeCloseTo(resourcesWidthPx(scale), 9)
    // Staging never falls to its canvas floor at any reference viewport: its preferred 38vw wins.
    expect(stagingWidthPx(w, scale)).toBeCloseTo(0.38 * w, 9)
    expect(edges.inventory.right - edges.inventory.left).toBeGreaterThanOrEqual(inventoryMinWidthPx(scale))
  })
})

describe('done-when 3 — Staging never overhangs the right edge', () => {
  // TODAY: it overhangs by 26.3px at 393 wide.
  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s) staging.right ≤ viewport width', (w, h) => {
    expect(stagingRectPx(w, h).right).toBeLessThanOrEqual(w)
  })

  // 260px is the documented floor of the row's "always fits" invariant (`STAGING_WIDTH_CSS`
  // step 3): below ~254px even Resources' own content minimum plus both gaps exceeds the
  // viewport, and no arithmetic can make three panels fit in less space than one of them needs.
  // The narrowest real phone viewport is 320 CSS px, so the invariant covers every target device
  // with ~60px to spare.
  it('holds well below every reference viewport too — down to a 260px-wide window', () => {
    for (let w = 260; w <= 2600; w += 7) {
      const rect = stagingRectPx(w, 800)
      expect(rect.right, `${w}px wide`).toBeLessThanOrEqual(w + 1e-9)
      expect(rect.right, `${w}px wide`).toBeGreaterThan(rect.left)
    }
  })
})

describe('done-when 4 — the band does not regress on desktop', () => {
  it('mapDropBandPx(1280, 720) still covers at least 178 022 px² (today`s measured value)', () => {
    const band = mapDropBandPx(1280, 720)
    const area = (band.right - band.left) * (band.bottom - band.top)
    expect(area).toBeGreaterThanOrEqual(178_022)
    // It is in fact EXACTLY today's, because --ui-scale is 1 there and nothing moved (H8).
    expect(area).toBeCloseTo(486.4 * 366, 6)
  })

  it('the band GROWS at every non-desktop reference viewport (it was never allowed to shrink)', () => {
    // Pre-M8 areas, from verify-geometry.mjs's section 2 — hard-coded here on purpose so this is a
    // genuine before/after comparison rather than the module comparing itself.
    const TODAY: Record<string, number> = {
      '393x852': 64_891,
      '852x393': 47_034,
      '820x1180': 187_521,
    }
    for (const [key, todayArea] of Object.entries(TODAY)) {
      const [w, h] = key.split('x').map(Number)
      const band = mapDropBandPx(w, h)
      const area = (band.right - band.left) * (band.bottom - band.top)
      expect(area, key).toBeGreaterThan(todayArea)
    }
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// [live device defect] *"The staging area in the build menu is WAY too thin ... make overall the
// staging area a little bit bigger in height."*
//
// What these assertions DO prove: the resolved panel height at each reference viewport, that the
// increase is confined to short viewports, and exactly what it costs the map drop band.
//
// What they do NOT prove: that the drop CANVAS inside the panel is any particular number of pixels
// tall. That is `.staging-modal__*`'s flex layout against unscaled text metrics, and nothing in
// this repo can measure it — `BuildOverlay.css` is not processed by vitest's `node` environment and
// jsdom performs no layout (`BuildOverlay.tileOverflow.test.ts`'s header makes the same admission).
// The ≈86px chrome figure quoted in `buildLayout.ts` is an arithmetic estimate from the shipped
// rules at a 1.2 default line-height, NOT a measurement, and the floor is sized with that stated
// uncertainty. Only a device pass can confirm the canvas is comfortable.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('the Staging panel is taller where it was too thin, and nowhere else', () => {
  it('at 852×393 (landscape phone) it grows 117.9 → 168px; the drop canvas goes ~21.7 → ~82px', () => {
    expect(stagingHeightPx(393)).toBe(168)
    expect(0.3 * 393).toBeCloseTo(117.9, 6) // what shipped
  })

  it('at 393×852 and 820×1180 it is UNCHANGED — 30vh already clears the floor there', () => {
    expect(stagingHeightPx(852)).toBeCloseTo(255.6, 6)
    expect(stagingHeightPx(1180)).toBeCloseTo(354, 6)
  })

  it('the 55vh cap keeps a degenerate viewport from being eaten whole by the floor', () => {
    // Never binds at any reference viewport (55vh of the shortest, 393px, is 216.2 > 168) …
    for (const [, h] of REFERENCE_VIEWPORTS) expect(stagingHeightPx(h)).toBeLessThan(0.55 * h + 1e-9)
    // … but a 200px-tall window gets 110px of panel, not 168px of panel over a vanished map band.
    expect(stagingHeightPx(200)).toBeCloseTo(110, 9)
  })

  it('the extra height is paid for out of the map band, and the price is stated', () => {
    // The band starts at Staging's bottom edge, so this is a genuine trade, not a free win. At
    // 852×393 it is the only reference viewport that pays anything at all.
    const band = mapDropBandPx(852, 393)
    const area = (band.right - band.left) * (band.bottom - band.top)
    expect(area).toBeCloseTo(48_455, -1)
    // Still above the pre-M8 baseline the "band GROWS" pin below requires — by ~3%, which is the
    // margin a future height increase has to spend before that pin must be deliberately rebaselined.
    expect(area).toBeGreaterThan(47_034)
    expect(area / 47_034).toBeLessThan(1.05)
  })

  it('…and no other reference viewport pays anything: the band there is bit-for-bit as it was', () => {
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [393, 852],
      [820, 1180],
    ] as const) {
      const band = mapDropBandPx(w, h)
      // Band top == 2.5vh + 30vh, exactly as before the floor existed.
      expect(band.top, `${w}x${h}`).toBeCloseTo(0.025 * h + 0.3 * h, 9)
    }
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Structural claims that must survive the shrink-to-fit rule.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('Inventory never overlaps Staging, by construction, at any viewport width OR scale', () => {
  // Widening Inventory risks eating into the band "from the right" (doc 12 §2.2's own caution).
  // [M8] The Iteration-6 version of this test asserted the gap was exactly 8px; that literal was
  // `--space-2`'s UNSCALED value, and is now only correct at `--ui-scale: 1`. It is re-stated
  // against `space2Px(scale)` — which is the whole of hazard H1 in one assertion.
  it.each([1920, 1600, 1366, 1280, 1024, 800, 600, 393, 320])(
    'at %dpx wide, Inventory starts exactly one scaled panel-gap past Staging',
    (w) => {
      for (const h of [393, 720, 900, 1180]) {
        const scale = computeUiScale(w, h)
        const staging = stagingRectPx(w, h, scale)
        const inventoryLeft = inventoryLeftEdgePx(w, scale)
        expect(inventoryLeft, `${w}x${h}`).toBeGreaterThan(staging.right)
        expect(inventoryLeft - staging.right, `${w}x${h}`).toBeCloseTo(space2Px(scale), 9)
      }
    },
  )

  it('and Resources never overlaps Staging either, at the same spread', () => {
    for (let w = 320; w <= 2000; w += 13) {
      const scale = computeUiScale(w, 800)
      const edges = buildPanelEdgesPx(w, scale)
      expect(edges.staging.left - edges.resources.right, `${w}`).toBeCloseTo(space2Px(scale), 9)
    }
  })
})

describe('the shrink-to-fit rule (doc 03 §5.2 step 3, built as CSS arithmetic not a flex row)', () => {
  it('Staging yields width to the Inventory`s minimum before the Inventory can collapse', () => {
    // Below ~460px the pre-M8 arithmetic drove the Inventory negative. The `min()` in
    // STAGING_WIDTH_CSS is what replaces that: Staging gives up its preferred 38vw first.
    const w = 360
    const scale = computeUiScale(w, 800)
    expect(stagingWidthPx(w, scale)).toBeLessThan(0.38 * w)
    const edges = buildPanelEdgesPx(w, scale)
    expect(edges.inventory.right - edges.inventory.left).toBeGreaterThanOrEqual(inventoryMinWidthPx(scale))
  })

  it('…but not below its own canvas floor, and the floor is scaled', () => {
    const scale = computeUiScale(340, 800)
    expect(stagingWidthPx(340, scale)).toBeCloseTo(220 * scale, 9)
  })

  it('…and not past the row`s hard ceiling either — Staging is clipped before the row overflows', () => {
    // At 250px even the scaled canvas floor (110px) does not fit beside Resources and both gaps
    // (105.75px remain), so step 3 of `STAGING_WIDTH_CSS` takes over and the row still ends
    // inside the viewport instead of overflowing it.
    const scale = computeUiScale(250, 800)
    expect(stagingWidthPx(250, scale)).toBeLessThan(220 * scale)
    expect(buildPanelEdgesPx(250, scale).staging.right).toBeLessThanOrEqual(250)
  })

  it('the whole row always fits inside the viewport — no panel is ever pushed off screen', () => {
    for (let w = 260; w <= 2600; w += 11) {
      for (const h of [393, 720, 852, 1180]) {
        const scale = computeUiScale(w, h)
        const edges = buildPanelEdgesPx(w, scale)
        expect(edges.resources.left, `${w}x${h}`).toBeGreaterThanOrEqual(0)
        expect(edges.inventory.right, `${w}x${h}`).toBeLessThanOrEqual(w + 1e-9)
        expect(edges.staging.right, `${w}x${h}`).toBeLessThanOrEqual(w + 1e-9)
      }
    }
  })
})

describe('the H1 mirrors, pinned directly', () => {
  it('space2Px mirrors --space-2: calc(8px * var(--ui-scale))', () => {
    for (const scale of [0.5, 0.546, 0.641, 0.92, 1]) {
      expect(space2Px(scale)).toBeCloseTo(resolveCss('var(--space-2)', { w: 0, h: 0, scale }), 9)
    }
  })

  it('bottomBarHeightPx mirrors --bottom-h: clamp(calc(120px * s), 16.5vh, calc(200px * s))', () => {
    for (const [w, h] of [...REFERENCE_VIEWPORTS.map(([a, b]) => [a, b] as const), [1920, 1080] as const]) {
      const scale = computeUiScale(w, h)
      const min = 120 * scale
      const max = 200 * scale
      expect(bottomBarHeightPx(h, scale), `${w}x${h}`).toBeCloseTo(
        Math.min(Math.max(h * 0.165, min), max),
        9,
      )
    }
  })

  it('the pre-M8 mirrors were WRONG — this is the drift the milestone closed', () => {
    // Kept as an explicit demonstration rather than a comment: at the portrait phone the shipped
    // literals disagreed with the browser by 4px of gap and 40.58px of bar height, and every test
    // in this file passed anyway.
    expect(space2Px(0.5)).not.toBe(8)
    expect(bottomBarHeightPx(852, 0.5)).not.toBeCloseTo(Math.min(Math.max(852 * 0.165, 120), 200), 3)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// [Iteration 6 test audit, kept and widened] The seam between the two halves of this module.
//
// `STAGING_PLACEMENT` is the CSS the browser actually lays the Staging modal out with;
// `stagingRectPx`/`mapDropBandPx` are a SECOND, independent model of the same rectangle in pixels,
// and the map drop band is derived from the second one. Nothing used to join them, so
// `STAGING_PLACEMENT.height` could be changed to `'50vh'` and the whole file would stay green
// apart from one string echo, while `mapDropBandPx` went on claiming a band that the taller modal
// now covers: a placement release aimed at the map would land on the Staging modal and snap back
// with no message at all (`isSubmitRelease`'s "released over another modal" arm).
//
// The evaluator-based pins at the top of this file now bind BOTH edges of every panel, at four
// scales. What remains here is the band's own derived claim.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the map drop band starts exactly where the CSS puts the bottom of the Staging modal', () => {
  it.each(REFERENCE_VIEWPORTS)('at %d×%d (%s)', (w, h) => {
    const env = envFor(w, h)
    const cssBottom = resolveCss(STAGING_PLACEMENT.top!, env) + resolveCss(STAGING_PLACEMENT.height!, env)
    expect(mapDropBandPx(w, h).top).toBeCloseTo(cssBottom, 9)
  })

  it('and it ends exactly at the bottom bar`s own top edge', () => {
    for (const [w, h] of REFERENCE_VIEWPORTS) {
      const scale = computeUiScale(w, h)
      expect(mapDropBandPx(w, h).bottom, `${w}x${h}`).toBeCloseTo(h - bottomBarHeightPx(h, scale), 9)
    }
  })
})

describe('the band grew when Staging shortened (doc 12 §2.2), and still has', () => {
  /** Pre-J2 baseline, hand-computed from the values these placements carried before Iteration 6's
   *  re-tile (Staging: top 2.5vh, left 30vw, width 38vw, height 42vh) — NOT read from
   *  buildLayout.ts, so this stays a genuine before/after comparison. */
  function oldBandHeightPx(viewportHeightPx: number): number {
    const oldStagingBottomPx = 0.445 * viewportHeightPx // 2.5vh + 42vh
    const barHeightPx = Math.min(Math.max(viewportHeightPx * 0.165, 120), 200) // --bottom-h, unscaled
    return viewportHeightPx - barHeightPx - oldStagingBottomPx
  }

  it('at 16:9 (1920×1080): band width is 38vw and height grew ~30.8%', () => {
    const band = mapDropBandPx(1920, 1080)
    expect(band.right - band.left).toBeCloseTo(729.6, 5)
    const newHeight = band.bottom - band.top
    expect(oldBandHeightPx(1080)).toBeCloseTo(421.2, 5)
    expect(newHeight).toBeCloseTo(550.8, 5)
    expect((newHeight - oldBandHeightPx(1080)) / oldBandHeightPx(1080)).toBeCloseTo(0.3077, 3)
  })

  it('at a narrow window (≈1280×800, the iteration4 tiling screenshot): band also grows', () => {
    const band = mapDropBandPx(1280, 800)
    expect(band.right - band.left).toBeCloseTo(486.4, 5)
    expect(band.bottom - band.top).toBeCloseTo(408, 5)
    expect(band.bottom - band.top).toBeGreaterThan(oldBandHeightPx(800))
  })
})
