import { describe, expect, it } from 'vitest'
import {
  COMBAT_HAND_OVERFLOW,
  HAND_OVERFLOW,
  IN_PLAY_OVERFLOW,
  PILE_OVERFLOW,
  hiddenPx,
  visiblePx,
} from './bottomOverflow'
import type { OverflowSpec, OverflowState } from './bottomOverflow'

const SPECS: Record<string, OverflowSpec> = {
  PILE_OVERFLOW,
  HAND_OVERFLOW,
  IN_PLAY_OVERFLOW,
  // [The combat-hand unification task] The fourth SURFACE, and — the point of adding it here rather
  // than to a combat-local module — the fourth SETTING of this one mechanism. Every invariant this
  // file already asserts for the other three now covers it too, automatically.
  COMBAT_HAND_OVERFLOW,
}
const STATES: OverflowState[] = ['rest', 'clusterHover', 'cardHover']

describe('monotonicity — rest <= clusterHover <= cardHover, for every spec', () => {
  for (const [name, spec] of Object.entries(SPECS)) {
    it(`${name} is monotone`, () => {
      expect(spec.rest).toBeLessThanOrEqual(spec.clusterHover)
      expect(spec.clusterHover).toBeLessThanOrEqual(spec.cardHover)
    })
  }
})

describe('the numbers quoted from the ask, verbatim', () => {
  it('PILE_OVERFLOW — "overflow the screen on the bottom by ~2/3" — all three states are 1/3, by design', () => {
    expect(PILE_OVERFLOW.rest).toBe(1 / 3)
    expect(PILE_OVERFLOW.clusterHover).toBe(1 / 3)
    expect(PILE_OVERFLOW.cardHover).toBe(1 / 3)
  })

  it('HAND_OVERFLOW.clusterHover — "almost fully visible... 4/5 visible" — is 0.8', () => {
    expect(HAND_OVERFLOW.clusterHover).toBe(0.8)
  })

  it('HAND_OVERFLOW.cardHover — "fully visible (no overflow)" — is 1.0', () => {
    expect(HAND_OVERFLOW.cardHover).toBe(1.0)
  })
})

describe('HAND_OVERFLOW.rest — the one number here that is OURS, not a quote', () => {
  // [Live feedback] *"Also make the overflow of the hand outside of the screen a bit more"* —
  // 0.55 -> 0.48, i.e. just over half the card is hidden at rest rather than just under it.
  it('is 0.48', () => {
    expect(HAND_OVERFLOW.rest).toBeCloseTo(0.48, 6)
  })

  it('still leaves a legible card face, not iteration 13\'s sliver — the floor this number has', () => {
    // The regression this guards is the ORIGINAL problem 04 §1 describes: an 84px card at 0.85
    // overlap showing a 19.4px sliver of face. At 1280x720 the hand card is 156px tall, so 0.48
    // shows 75px — the title bar and most of the art. Anything under a third of the card would be
    // heading back toward the sliver, so that is where the guard sits.
    const cardHeightAt1280 = 156
    expect(visiblePx(cardHeightAt1280, HAND_OVERFLOW, 'rest')).toBe(75)
    expect(HAND_OVERFLOW.rest).toBeGreaterThan(1 / 3)
  })
})

describe('COMBAT_HAND_OVERFLOW — the combat viewport\'s two fans (the unification task)', () => {
  it('hides a real slice at rest — the combat hand DID hang off nothing before this', () => {
    // The whole behavioural change on the combat side: its cards used to be centred in a
    // `cardHeight`-tall cluster, i.e. fully visible with no overflow at all, and their only hover
    // feedback was a flat 24px CSS lift. Now they hang off the bottom edge like every other cluster.
    expect(COMBAT_HAND_OVERFLOW.rest).toBeLessThan(1)
    expect(COMBAT_HAND_OVERFLOW.rest).toBe(0.72)
  })

  it('hides much LESS than the bottom-HUD hand — this one is the primary instrument and a drag source', () => {
    expect(COMBAT_HAND_OVERFLOW.rest).toBeGreaterThan(HAND_OVERFLOW.rest)
  })

  it('reaches FULL visibility on the per-card tier, reproducing exactly where the shipped hand sat at rest', () => {
    // `cardHover: 1` is not a new maximum — it is the combat hand's OLD resting position (bottom
    // edge on the cluster's line, nothing hidden). So the unified fan never rises above where the
    // pre-change one already sat, and the deleted 24px lift is subsumed rather than stacked on.
    expect(COMBAT_HAND_OVERFLOW.cardHover).toBe(1)
    expect(hiddenPx(185, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(0)
  })

  it('gives a materially larger rest -> full lift than the 24px it replaces, at the shipped card size', () => {
    // `handCardHeight(COMBAT_HAND_CONFIG)` rounds to 185px at `cardWidth: 120`.
    const COMBAT_CARD_H = 185
    const lift =
      hiddenPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'rest') -
      hiddenPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'cardHover')
    expect(lift).toBe(52)
    expect(lift).toBeGreaterThan(24)
  })

  it('leaves a legible resting slice — the floor this number has', () => {
    // The same guard `HAND_OVERFLOW.rest` carries, applied to a card that is also a drag target:
    // 133px of a 185px card, i.e. the title bar, the art and the printed values under it.
    expect(visiblePx(185, COMBAT_HAND_OVERFLOW, 'rest')).toBe(133)
  })
})

describe('hiddenPx', () => {
  it('is 0 at cardHover for the two HANDS only — the piles and the in-play strips have no fully-visible tier', () => {
    const h = 200
    expect(hiddenPx(h, HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(hiddenPx(h, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(hiddenPx(h, PILE_OVERFLOW, 'cardHover')).toBeGreaterThan(0)
    expect(hiddenPx(h, IN_PLAY_OVERFLOW, 'cardHover')).toBeGreaterThan(0)
  })

  it('is exactly 2/3 of the card height for the pile at rest, matching the ask\'s "~2/3"', () => {
    const h = 300
    expect(hiddenPx(h, PILE_OVERFLOW, 'rest')).toBe(Math.round(h * (2 / 3)))
  })

  it('is monotonically non-increasing across rest -> clusterHover -> cardHover, for every spec', () => {
    const h = 173
    for (const spec of Object.values(SPECS)) {
      const hiddenByState = STATES.map((state) => hiddenPx(h, spec, state))
      expect(hiddenByState[1]).toBeLessThanOrEqual(hiddenByState[0])
      expect(hiddenByState[2]).toBeLessThanOrEqual(hiddenByState[1])
    }
  })
})

describe('visiblePx + hiddenPx === h (within rounding)', () => {
  // Both `visiblePx` and `hiddenPx` independently round to the nearest WHOLE pixel, so their
  // sum can differ from the unrounded `h` by up to ~1px (each term can round by up to 0.5px in
  // the same direction) — "within rounding" means within that one-pixel band, not
  // `toBeCloseTo`'s much tighter default tolerance.
  const withinOnePixel = (sum: number, h: number) => expect(Math.abs(sum - h)).toBeLessThanOrEqual(1)

  for (const [name, spec] of Object.entries(SPECS)) {
    for (const state of STATES) {
      it(`${name} / ${state}`, () => {
        const h = 161.3
        const visible = visiblePx(h, spec, state)
        const hidden = hiddenPx(h, spec, state)
        withinOnePixel(visible + hidden, h)
      })
    }
  }

  it('holds across a range of heights, not just one fixture', () => {
    for (const h of [1, 50, 94.7, 161.1, 258.3, 999.5]) {
      for (const spec of Object.values(SPECS)) {
        for (const state of STATES) {
          withinOnePixel(visiblePx(h, spec, state) + hiddenPx(h, spec, state), h)
        }
      }
    }
  })
})

describe('degenerate / edge inputs', () => {
  it('a zero-height card is fully hidden and fully visible-as-zero at every state', () => {
    for (const spec of Object.values(SPECS)) {
      for (const state of STATES) {
        expect(visiblePx(0, spec, state)).toBe(0)
        expect(hiddenPx(0, spec, state)).toBe(0)
      }
    }
  })

  it('is deterministic — same inputs, same output', () => {
    expect(hiddenPx(150, HAND_OVERFLOW, 'clusterHover')).toBe(hiddenPx(150, HAND_OVERFLOW, 'clusterHover'))
    expect(visiblePx(150, HAND_OVERFLOW, 'clusterHover')).toBe(visiblePx(150, HAND_OVERFLOW, 'clusterHover'))
  })
})
