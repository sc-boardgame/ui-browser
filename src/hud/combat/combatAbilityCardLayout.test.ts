/**
 * combatAbilityCardLayout.test.ts — the ability tile's sizing formula
 * (`docs/agents/tasks/start-of-battle-abilities/PLAN.md` §3, item 2).
 *
 * The reference table in that module's header, reproduced as assertions so a retune has to update
 * both or fail — the `bottomCardSizes.test.ts` discipline. The two properties that make the formula
 * correct rather than merely plausible get their own tests: the `vh` term must bind on a
 * wide-but-short viewport (a phone in landscape, which the `vw` term alone would give a card taller
 * than the screen), and the floor/cap must actually clamp.
 */
import { describe, expect, it } from 'vitest'
import {
  ABILITY_CARD_MAX_W_PX,
  ABILITY_CARD_MIN_W_PX,
  startOfBattleCardWidthPx,
} from './combatAbilityCardLayout'
import { CARD_ASPECT } from '../common/cardGeometry'

describe('startOfBattleCardWidthPx — the reference viewports', () => {
  it.each([
    ['1920x1080 desktop', 1920, 1080, ABILITY_CARD_MAX_W_PX],
    ['1280x720 desktop', 1280, 720, 216],
    ['1024x768', 1024, 768, 230.4],
    ['768x1024 tablet portrait', 768, 1024, ABILITY_CARD_MAX_W_PX],
    ['393x852 phone portrait', 393, 852, 133.62],
    ['852x393 phone landscape', 852, 393, 117.9],
    ['320x568 small phone', 320, 568, 108.8],
  ])('%s', (_name, vw, vh, expected) => {
    expect(startOfBattleCardWidthPx(vw, vh)).toBeCloseTo(expected, 5)
  })
})

describe('the three terms each do their job', () => {
  it('the vh term binds on a wide-but-short viewport — the phone-in-landscape case', () => {
    // Without it the `vw` term alone would give 852 * 0.34 = 289.68px, a card ~406px tall at
    // CARD_ASPECT inside a 393px-tall screen — and this surface has strictly less height than that,
    // since it floats between the header band and the hands band.
    const vw = 852
    const vh = 393
    expect(0.34 * vw).toBeGreaterThan(startOfBattleCardWidthPx(vw, vh))
    expect(startOfBattleCardWidthPx(vw, vh)).toBeCloseTo(0.3 * vh, 5)
    expect(startOfBattleCardWidthPx(vw, vh) / CARD_ASPECT).toBeLessThan(vh)
  })

  it('the vw term binds on a tall-but-narrow viewport — the phone-in-portrait case', () => {
    expect(startOfBattleCardWidthPx(393, 852)).toBeCloseTo(0.34 * 393, 5)
  })

  it('the cap binds on a large display and the floor on a tiny one', () => {
    expect(startOfBattleCardWidthPx(3840, 2160)).toBe(ABILITY_CARD_MAX_W_PX)
    expect(startOfBattleCardWidthPx(200, 200)).toBe(ABILITY_CARD_MIN_W_PX)
  })

  it('is monotonic in both axes — a bigger viewport never yields a smaller card', () => {
    const sizes = [
      startOfBattleCardWidthPx(320, 568),
      startOfBattleCardWidthPx(393, 852),
      startOfBattleCardWidthPx(1024, 768),
      startOfBattleCardWidthPx(1920, 1080),
    ]
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]!).toBeGreaterThanOrEqual(sizes[i - 1]!)
  })

  it('two tiles and a gap fit across a phone in portrait — the vw term’s design intent', () => {
    // This module's header: two tiles per row on a phone, deliberately not three (a third would
    // fit only by shrinking the card to near its floor, trading away "big, readable" for a column
    // the stack's own scrolling already provides).
    const vw = 393
    const GAP_PX = 14
    expect(2 * startOfBattleCardWidthPx(vw, 852) + GAP_PX).toBeLessThanOrEqual(vw)
    expect(3 * startOfBattleCardWidthPx(vw, 852)).toBeGreaterThan(vw)
  })

  it('four tiles and their gaps fit across a 1280-wide desktop', () => {
    const vw = 1280
    const GAP_PX = 14
    expect(4 * startOfBattleCardWidthPx(vw, 720) + 3 * GAP_PX).toBeLessThanOrEqual(vw)
  })
})
