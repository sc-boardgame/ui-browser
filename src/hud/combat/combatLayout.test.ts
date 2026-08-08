/**
 * combatLayout.test.ts — A.4 (Iteration 8 part one, doc 02 / doc 07 §3).
 *
 * Covers: `COMBAT_PLACEMENT`'s exact shape, the band-height relationship (not just the shipped
 * literals — a retune of the exported tokens must keep this test meaningful), `combatBandVars()`'s
 * key set against doc 02 §6.1's corrected 7-token budget, `areaLabel`, and `combatTitle`'s
 * absent-data honesty rule.
 *
 * Deliberately NOT covered here: anything row-count-dependent. This module's bands are pure
 * viewport-height/DOM layout with no knowledge of skirmish rows at all — "zero rows" is a
 * `combatSceneLayout.ts` (A.3) degenerate case, not this file's. What *is* viewport-relative here is
 * height alone (every band token is `vh`/px-clamped; `COMBAT_PLACEMENT`'s only `vw` term is the
 * full-bleed `100vw` width, which doesn't enter the band-height arithmetic at all) — so the
 * "more than one aspect" half of the acceptance note is satisfied by construction: band heights are
 * proven independent of viewport width below, rather than re-asserted at several widths that could
 * never change the answer.
 */
import { describe, expect, it } from 'vitest'
import {
  COMBAT_BACKDROP,
  COMBAT_BATTLEFIELD_MIN_H_PX,
  COMBAT_GROUND,
  COMBAT_HANDS_H,
  COMBAT_HEADER_H,
  COMBAT_MODULES_H,
  COMBAT_PANEL_BG,
  COMBAT_PLACEMENT,
  COMBAT_STAGING_H,
  areaLabel,
  combatBandVars,
  combatTitle,
} from './combatLayout'

// -------------------------------------------------------------------------------------------
// Shared resolver: turns the exported CSS-length tokens into px at a given viewport height, so
// the acceptance line ("sum to <=100vh, band 3 >= its floor") is asserted as a RELATIONSHIP
// against the real exported constants, not as separately-hardcoded literals that could silently
// drift out of agreement with a retune.
// -------------------------------------------------------------------------------------------

function resolveVh(token: string, viewportHeightPx: number): number {
  const m = /^([\d.]+)vh$/.exec(token)
  if (!m) throw new Error(`expected a bare vh token, got ${JSON.stringify(token)}`)
  return (Number(m[1]) / 100) * viewportHeightPx
}

function resolveClamp(token: string, viewportHeightPx: number): number {
  const m = /^clamp\(([\d.]+)px,\s*([\d.]+)vh,\s*([\d.]+)px\)$/.exec(token)
  if (!m) throw new Error(`expected a clamp(px, vh, px) token, got ${JSON.stringify(token)}`)
  const [, minPx, vh, maxPx] = m
  const uncapped = (Number(vh) / 100) * viewportHeightPx
  return Math.min(Math.max(uncapped, Number(minPx)), Number(maxPx))
}

/** The four DOM bands' combined height (header + staging + modules + hands) at a viewport height —
 *  everything band 3 does NOT get, i.e. what it must share 100vh with. */
function fixedBandsHeightPx(viewportHeightPx: number): number {
  return (
    resolveClamp(COMBAT_HEADER_H, viewportHeightPx) +
    resolveVh(COMBAT_STAGING_H, viewportHeightPx) +
    resolveVh(COMBAT_MODULES_H, viewportHeightPx) +
    resolveVh(COMBAT_HANDS_H, viewportHeightPx)
  )
}

/** Band 3's own resolved height (the remainder, `flex: 1`) at a viewport height. May go negative at
 *  an extreme viewport — doc 02 §7 explicitly permits overflow rather than a negative-height crash;
 *  the degenerate-viewport test below asserts that "negative is fine, NaN/throw is not". */
function battlefieldHeightPx(viewportHeightPx: number): number {
  return viewportHeightPx - fixedBandsHeightPx(viewportHeightPx)
}

describe('COMBAT_PLACEMENT', () => {
  it('is exactly the full-screen placement doc 02 §3 specifies', () => {
    // Iteration 13, M1 pin update (docs/agents/tasks/iteration13/04-milestones.md §6's
    // "change it in its own commit with the reason stated"): `height` moved from '100vh' to
    // '100dvh'. `COMBAT_PLACEMENT` is a FILL to the true bottom edge (a full-screen modal), not a
    // proportion, so it takes `dvh` under 02-platform-foundations.md §1.2's rule ("dvh for
    // anything that must reach the bottom edge, vh for anything that is a proportion"). The four
    // band heights below (COMBAT_HEADER_H/COMBAT_STAGING_H/COMBAT_MODULES_H/COMBAT_HANDS_H) stay
    // `vh` deliberately and are NOT part of this change — making them dynamic would re-derive the
    // battlefield projection mid-drag every time the address bar slides (hazard H6).
    expect(COMBAT_PLACEMENT).toEqual({
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
      width: '100vw',
      height: '100dvh',
    })
  })
})

describe('band heights sum to <=100vh with band 3 >= its floor', () => {
  // Doc 02 §7 names 600px as the "very short viewport" threshold below which graceful overflow is
  // explicitly allowed; everything at or above it must fit cleanly. 1080/900/768 cover ordinary
  // desktop heights.
  const ordinaryHeights = [1080, 900, 768, 600]

  it.each(ordinaryHeights)('at viewport height %ipx, the four DOM bands + the floor fit inside 100vh', (h) => {
    const fixed = fixedBandsHeightPx(h)
    // The relationship the acceptance line asks for: room remains for band 3 to be at least its
    // floor without the total exceeding the viewport.
    expect(fixed + COMBAT_BATTLEFIELD_MIN_H_PX).toBeLessThanOrEqual(h)
  })

  it.each(ordinaryHeights)('at viewport height %ipx, the resolved battlefield band meets its floor', (h) => {
    expect(battlefieldHeightPx(h)).toBeGreaterThanOrEqual(COMBAT_BATTLEFIELD_MIN_H_PX)
  })

  it('is independent of viewport WIDTH — no band token is width-relative', () => {
    // Every band token is vh or px; COMBAT_PLACEMENT's only vw term (100vw) is the full-bleed
    // modal width, which never enters the band-height computation. Asserting this directly is
    // what makes "more than one aspect" a proven property here rather than an untested assumption.
    expect(COMBAT_HEADER_H).not.toMatch(/vw/)
    expect(COMBAT_STAGING_H).not.toMatch(/vw/)
    expect(COMBAT_MODULES_H).not.toMatch(/vw/)
    expect(COMBAT_HANDS_H).not.toMatch(/vw/)
  })

  it('a retune that shrinks the fixed bands only WIDENS the margin (relationship, not literals)', () => {
    // Proves the test discriminates rather than trivially passing: halving each vh share still
    // satisfies the relationship, and by a larger margin, at the doc's own 600px threshold.
    const shrink = (token: string) => `${Number(/^([\d.]+)vh$/.exec(token)![1]) / 2}vh`
    const h = 600
    const before = fixedBandsHeightPx(h)
    const after =
      resolveClamp(COMBAT_HEADER_H, h) + // header is clamp-bound, not shrunk by this probe
      resolveVh(shrink(COMBAT_STAGING_H), h) +
      resolveVh(shrink(COMBAT_MODULES_H), h) +
      resolveVh(shrink(COMBAT_HANDS_H), h)
    expect(after).toBeLessThan(before)
    expect(h - after).toBeGreaterThan(h - before)
  })

  it('degenerate: a very short viewport (300px, well below the 600px threshold) never throws or produces NaN', () => {
    const h = 300
    expect(Number.isFinite(fixedBandsHeightPx(h))).toBe(true)
    expect(Number.isFinite(battlefieldHeightPx(h))).toBe(true)
    // The header's own px floor (44px) still holds even when 7vh alone would resolve smaller —
    // doc 02 §7's "the header/hands never vanish" promise, exercised at the token level.
    expect(resolveClamp(COMBAT_HEADER_H, h)).toBeGreaterThanOrEqual(44)
    // Doc 02 §7 explicitly permits overflow this short; the floor itself need not be met here —
    // asserting that is a stronger, false claim the doc never makes.
  })

  it('degenerate: a zero-height viewport resolves every band to its own minimum, not NaN', () => {
    expect(fixedBandsHeightPx(0)).toBeCloseTo(44, 5) // header's px floor; the three vh bands are 0
    expect(resolveClamp(COMBAT_HEADER_H, 0)).toBe(44)
  })
})

describe('M9 (doc 04 §2 done-when #1): the four fixed bands + the 120px battlefield floor fit within 100dvh at 393×852 and at 852×393', () => {
  // The two phone reference viewports (doc 03 §1's table), both orientations. `dvh` and `vh` resolve
  // to the identical NUMBER for a given viewport height — `dvh` only differs from `vh` in how it
  // TRACKS a live address-bar resize (hazard H6, doc 02 §1.2) — so this is the exact same
  // relationship the degenerate-viewport case above already proves, evaluated at these two real
  // reference heights instead of the round desktop numbers. Uses the SAME `fixedBandsHeightPx`/
  // `battlefieldHeightPx` helpers as every other test in this file — no separate arithmetic to drift
  // out of agreement with them.
  //
  // No `--ui-scale` term enters here: `combatLayout.ts`'s own header now records why
  // `COMBAT_HEADER_H` (the only band with a fixed-px term at all) was investigated for scaling and
  // found both unnecessary (this describe block is the proof) and blocked (a pin in a file outside
  // M9's ownership) — see that file's comment for the full argument.

  it('852 tall (phone PORTRAIT, 393×852): fixed bands + floor <= viewport height', () => {
    expect(fixedBandsHeightPx(852) + COMBAT_BATTLEFIELD_MIN_H_PX).toBeLessThanOrEqual(852)
  })

  it('393 tall (phone LANDSCAPE, 852×393): fixed bands + floor <= viewport height', () => {
    // Below doc 02 §7's own 600px "very short viewport" threshold, where the doc explicitly
    // tolerates SOME overflow — this asserts the shipped bands clear the budget anyway, with real
    // margin, not merely that the plan would forgive missing it.
    expect(fixedBandsHeightPx(393) + COMBAT_BATTLEFIELD_MIN_H_PX).toBeLessThanOrEqual(393)
  })

  it('battlefield band still meets its own floor at both reference heights', () => {
    expect(battlefieldHeightPx(852)).toBeGreaterThanOrEqual(COMBAT_BATTLEFIELD_MIN_H_PX)
    expect(battlefieldHeightPx(393)).toBeGreaterThanOrEqual(COMBAT_BATTLEFIELD_MIN_H_PX)
  })

  it('the exact resolved numbers, pinned so a future band retune fails HERE first, not on a phone', () => {
    // 852: header clamp(44,7vh,64) -> 59.64 (unclamped); staging 178.92; modules 85.2; hands 127.8.
    expect(fixedBandsHeightPx(852)).toBeCloseTo(451.56, 5)
    // 393: header clamp(44,7vh,64) -> 27.51 uncapped, floored to 44; staging 82.53; modules 39.3;
    // hands 58.95.
    expect(fixedBandsHeightPx(393)).toBeCloseTo(224.78, 5)
  })
})

describe('M9 hazard H8: desktop >=1280x720 resolves identically to before this milestone', () => {
  // M9 made no functional change to any band-height constant (see combatLayout.ts's own comment on
  // COMBAT_HEADER_H) — these are regression pins recording that fact directly in THIS milestone's
  // owned test file, alongside (not instead of) CombatViewport.test.tsx's own literal pin.
  it('the fixed-bands total at 1280x720 is unchanged', () => {
    expect(fixedBandsHeightPx(720)).toBeCloseTo(381.6, 5)
  })

  it('the fixed-bands total at 1920x1080 is unchanged', () => {
    expect(fixedBandsHeightPx(1080)).toBeCloseTo(560.8, 5)
  })
})

describe('combatBandVars()', () => {
  it('returns exactly doc 02 §6.1\'s corrected 7-token budget, each key matching its constant', () => {
    expect(combatBandVars()).toEqual({
      '--combat-header-h': COMBAT_HEADER_H,
      '--combat-staging-h': COMBAT_STAGING_H,
      '--combat-modules-h': COMBAT_MODULES_H,
      '--combat-hands-h': COMBAT_HANDS_H,
      '--combat-panel-bg': COMBAT_PANEL_BG,
      '--combat-ground': COMBAT_GROUND,
      '--combat-backdrop': COMBAT_BACKDROP,
    })
  })

  it('introduces no more than the corrected budget of 7 keys', () => {
    expect(Object.keys(combatBandVars())).toHaveLength(7)
  })
})

describe('areaLabel', () => {
  it('areaLabel(0) === "Area 1" — the 0-based-wire to 1-based-print conversion', () => {
    expect(areaLabel(0)).toBe('Area 1')
  })

  it('converts every index consistently', () => {
    expect(areaLabel(1)).toBe('Area 2')
    expect(areaLabel(4)).toBe('Area 5')
  })
})

describe('combatTitle', () => {
  it('the happy path matches doc 02 §4\'s exact Figma string', () => {
    expect(combatTitle('Tarsonis', 1)).toBe('Combat — Tarsonis Area 2')
  })

  it('areaIndex 0 renders as "Area 1"', () => {
    expect(combatTitle('Tarsonis', 0)).toBe('Combat — Tarsonis Area 1')
  })

  // The honesty rule (doc 02 §4 / doc 07 §3): every absent-data path collapses to "Combat" alone,
  // never a string that leaks the absence ("undefined", a bare dash, a double space before "Area").
  it('null planet name -> "Combat" alone, never "Combat — undefined"', () => {
    expect(combatTitle(null, 0)).toBe('Combat')
  })

  it('empty-string planet name -> "Combat" alone, never "Combat — "', () => {
    expect(combatTitle('', 2)).toBe('Combat')
  })

  it('whitespace-only planet name -> "Combat" alone', () => {
    expect(combatTitle('   ', 2)).toBe('Combat')
  })

  it('never contains the literal substring "undefined"', () => {
    expect(combatTitle(null, 0)).not.toMatch(/undefined/)
    expect(combatTitle('', 0)).not.toMatch(/undefined/)
  })
})
