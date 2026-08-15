import { describe, expect, it } from 'vitest'
import {
  COMBAT_HAND_OVERFLOW,
  HAND_OVERFLOW,
  IN_PLAY_OVERFLOW,
  PILE_OVERFLOW,
  cardLiftPx,
  hiddenPx,
  overflowTranslateYPx,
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

  it('HAND_OVERFLOW.cardHover — "fully visible (no overflow)" — is still 1.0, but it is no longer the whole tier: SUPERSEDED by later feedback', () => {
    // ⚠ This case is deliberately amended, not broken. The original ask said *"the individual card
    // that is hovered over should appear even higher so it is fully visible (no overflow)"*, and
    // 1.0 is the most a VISIBLE-FRACTION can say. Later feedback from the same user asked for more
    // than the maximum: *"On the desktop (not on mobile), when hovering over a specific combat
    // card, the card needs to move up HIGHER (1/2 of a card higher!)"*. The quoted 1.0 survives
    // unchanged — the card is still fully visible — and the follow-up rides on top of it as a
    // separate lift term, so `hiddenPx`/`visiblePx` keep meaning what they say (see the spec's own
    // header for why a `cardHover: 1.5` would have been the wrong shape).
    expect(HAND_OVERFLOW.cardHover).toBe(1.0)
    expect(HAND_OVERFLOW.cardHoverLift).toBe(0.25)
  })
})

describe('HAND_OVERFLOW.cardHoverLift — originally "1/2 of a card higher!", halved by a follow-up live feedback ("goes up a bit too much. Half that distance it goes up!") to a quarter card height above full visibility', () => {
  it('is a quarter card height (shipped at half, then halved again), and BOTH hands now carry it', () => {
    expect(HAND_OVERFLOW.cardHoverLift).toBe(0.25)
    // ⭐ [Live feedback, *"the 'move card 1/4 up when hovering over it on desktop' only applies in
    // normal ui, not in combat ui"*] `COMBAT_HAND_OVERFLOW.cardHoverLift` was asserted
    // `toBeUndefined()` here, on the note that "the combat hand is another agent's surface and the
    // ask said *on the normal ui*". The user has since named that difference as the defect, so the
    // two hands carry the SAME ratio — deliberately the same number, not a combat-specific feel.
    expect(COMBAT_HAND_OVERFLOW.cardHoverLift).toBe(HAND_OVERFLOW.cardHoverLift)
    // The piles and the in-play strips still have no per-card hover tier to lift in the first place.
    expect(PILE_OVERFLOW.cardHoverLift).toBeUndefined()
    expect(IN_PLAY_OVERFLOW.cardHoverLift).toBeUndefined()
  })

  it('lifts the card CLEAR of the bottom edge — the translateY goes NEGATIVE, which nothing else here does', () => {
    // 156px is the hand card's height at 1280x720 (`Math.round(handCardHeight(cfg))`).
    const h = 156
    expect(cardLiftPx(h, HAND_OVERFLOW, 'cardHover')).toBe(39)
    expect(overflowTranslateYPx(h, HAND_OVERFLOW, 'cardHover')).toBe(-39)
    // …and it is exactly a quarter of a card, which is the whole content of the follow-up ask.
    expect(-overflowTranslateYPx(h, HAND_OVERFLOW, 'cardHover')).toBe(Math.round(h / 4))
  })

  it('applies at the cardHover tier ONLY — rest and clusterHover are untouched', () => {
    const h = 156
    for (const state of ['rest', 'clusterHover'] as const) {
      expect(cardLiftPx(h, HAND_OVERFLOW, state)).toBe(0)
      expect(overflowTranslateYPx(h, HAND_OVERFLOW, state)).toBe(hiddenPx(h, HAND_OVERFLOW, state))
    }
  })

  it('does not disturb hiddenPx/visiblePx — the two functions every other cluster reads', () => {
    // The load-bearing claim of the "separate term, not a fraction above 1" decision: the hand's
    // resting/cluster geometry, the fit invariant's `visiblePx`, and the `visible + hidden = h`
    // identity are all exactly what they were before the lift existed.
    const h = 156
    expect(hiddenPx(h, HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(visiblePx(h, HAND_OVERFLOW, 'cardHover')).toBe(h)
    expect(visiblePx(h, HAND_OVERFLOW, 'rest')).toBe(75)
  })

  it('scales with the card, at all four reference card heights (852x393 is 85px — hazard H9, not 39)', () => {
    // The component-rounded hand card heights from verify-geometry.mjs, per viewport.
    for (const [cardHeight, lift] of [
      [156, 39], // 1280x720
      [233, 58], // 1920x1080  (odd height — Math.round decides, not a floor)
      [62, 16], // 393x852
      [85, 21], // 852x393, --ui-scale 0.546
    ] as const) {
      expect(cardLiftPx(cardHeight, HAND_OVERFLOW, 'cardHover')).toBe(lift)
      expect(overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'cardHover')).toBe(-lift)
    }
  })
})

describe('overflowTranslateYPx IS hiddenPx for every spec that declares no lift', () => {
  // A spec without the field is numerically identical under both functions, at every state and
  // every height. If a future edit ever moves the lift into `hiddenPx` itself, this fails.
  //
  // ⭐ [Live feedback] `COMBAT_HAND_OVERFLOW` is no longer one of them — see below. This block used
  // to be titled "(the combat guarantee)" and exempted only `HAND_OVERFLOW`; the combat hand now
  // has a lift too, on the user's own report that its absence was the bug.
  const LIFTED = new Set(['HAND_OVERFLOW', 'COMBAT_HAND_OVERFLOW'])
  for (const [name, spec] of Object.entries(SPECS)) {
    if (LIFTED.has(name)) continue
    it(`${name}`, () => {
      for (const h of [0, 1, 62, 85, 156, 185, 233, 999]) {
        for (const state of STATES) {
          expect(cardLiftPx(h, spec, state)).toBe(0)
          expect(overflowTranslateYPx(h, spec, state)).toBe(hiddenPx(h, spec, state))
        }
      }
    })
  }

  it('…and for the two LIFTED specs it is hiddenPx at every state EXCEPT cardHover', () => {
    for (const name of LIFTED) {
      const spec = SPECS[name as keyof typeof SPECS]
      for (const h of [0, 1, 62, 85, 156, 162, 185, 233, 999]) {
        for (const state of STATES) {
          if (state === 'cardHover') continue
          expect(cardLiftPx(h, spec, state)).toBe(0)
          expect(overflowTranslateYPx(h, spec, state)).toBe(hiddenPx(h, spec, state))
        }
      }
    }
  })

  it('COMBAT_HAND_OVERFLOW is pinned as a whole object — its three visible fractions are byte-identical to what the combat unification shipped, and the fourth field is the ONE deliberate addition', () => {
    // ⭐ Pinned as an object specifically so ADDING a field fails here too, not just changing one.
    // That guard did its job: it is what this task had to come and update deliberately, and the
    // three original numbers are re-asserted unchanged in the same breath. [Live feedback, *"the
    // 'move card 1/4 up when hovering over it on desktop' only applies in normal ui, not in combat
    // ui"*] `cardHoverLift: 0.25` is the addition, matching `HAND_OVERFLOW`'s own ratio exactly.
    expect(COMBAT_HAND_OVERFLOW).toEqual({
      rest: 0.72,
      clusterHover: 0.88,
      cardHover: 1,
      cardHoverLift: 0.25,
    })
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

  /**
   * ⭐ [Live feedback — *"the 'move card 1/4 up when hovering over it on desktop' only applies in
   * normal ui, not in combat ui"*] The fourth field, and why it is the same 0.25 rather than a
   * combat-specific number.
   */
  describe('cardHoverLift — the per-card desktop lift, brought over from the bottom hand', () => {
    /** `Math.round(handCardHeight(COMBAT_HAND_CONFIG))` at the shipped `cardWidth: 105`. Written as
     *  a literal here rather than imported, so this module's test does not depend on the combat
     *  config — the same discipline the 185px figure above already used at the old card width. */
    const COMBAT_CARD_H = 162

    it('is exactly the bottom hand’s ratio — one feel, two surfaces, not two tunings', () => {
      expect(COMBAT_HAND_OVERFLOW.cardHoverLift).toBe(0.25)
      expect(COMBAT_HAND_OVERFLOW.cardHoverLift).toBe(HAND_OVERFLOW.cardHoverLift)
    })

    it('lifts the combat card 41px clear of the anchor line — a quarter of its 162px height', () => {
      expect(cardLiftPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(41)
      // …which is within 2px of the bottom hand's own 39px at 1280×720 (156px card). The two hands
      // are not the same size, and that is exactly why the LIFT is expressed as a ratio.
      expect(cardLiftPx(156, HAND_OVERFLOW, 'cardHover')).toBe(39)
    })

    it('the translate goes NEGATIVE at cardHover, and ONLY at cardHover', () => {
      expect(overflowTranslateYPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(-41)
      for (const state of ['rest', 'clusterHover'] as const) {
        expect(overflowTranslateYPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, state)).toBe(
          hiddenPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, state),
        )
        expect(overflowTranslateYPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, state)).toBeGreaterThan(0)
      }
    })

    it('does not disturb hiddenPx / visiblePx / their identity — the whole reason the lift is a separate field', () => {
      for (const state of STATES) {
        expect(
          visiblePx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, state) +
            hiddenPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, state),
        ).toBe(COMBAT_CARD_H)
      }
      // The quoted "fully visible, no overflow" is still exactly that.
      expect(hiddenPx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(0)
      expect(visiblePx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'cardHover')).toBe(COMBAT_CARD_H)
      // …and the RESTING tier — the one 07-testing.md §3.1's fit invariant is written in — did not
      // move by a pixel.
      expect(visiblePx(COMBAT_CARD_H, COMBAT_HAND_OVERFLOW, 'rest')).toBe(117)
    })

    it('the hit-area identity `translateY + cardHeight + band === hiddenPx(cardHover) + cardHeight` holds — the band re-claims exactly the vacated box, no more', () => {
      // `.hud-combat-hands__card--lifted::after` is `cardLiftPx` tall and hangs from `top: 100%`.
      // So the card PLUS its band occupies precisely the un-lifted card's box: the hit area grows
      // UPWARD only and cannot swallow a click below where the card already reached.
      for (const h of [62, 85, 156, 162, 185, 233]) {
        const translateY = overflowTranslateYPx(h, COMBAT_HAND_OVERFLOW, 'cardHover')
        const band = cardLiftPx(h, COMBAT_HAND_OVERFLOW, 'cardHover')
        expect(translateY + h + band).toBe(hiddenPx(h, COMBAT_HAND_OVERFLOW, 'cardHover') + h)
      }
    })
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
