import { describe, expect, it } from 'vitest'
import { COMBAT_HAND_CONFIG } from './combatHandConfig'
import { combatHandStrip, HAND_STRIP_STEP_MIN, hiddenCards } from './combatHandStrip'

const CARD = COMBAT_HAND_CONFIG.cardWidth
const WINDOWS = [
  [667, 375],
  [844, 390],
  [932, 430],
  [1024, 768],
  [1440, 900],
] as const

describe('combatHandStrip', () => {
  it.each(WINDOWS)('keeps every card readable and reachable at %i x %i', (width, height) => {
    for (let count = 2; count <= 40; count++) {
      const strip = combatHandStrip(count, width, height)
      if (!strip) continue
      expect(strip.step).toBeGreaterThanOrEqual(HAND_STRIP_STEP_MIN)
      expect(strip.width + strip.scrollMax).toBeCloseTo(strip.step * (count - 1) + CARD, 6)
      expect(strip.total).toBeLessThan(width * 0.65)
    }
  })

  it('leaves a phone at least 250 px for the action bar', () => {
    for (const [width, height] of WINDOWS.slice(0, 3)) {
      expect(width - combatHandStrip(40, width, height)!.total).toBeGreaterThan(250)
    }
  })

  it('takes over from the fan on a desktop only for a long hand', () => {
    expect(combatHandStrip(8, 1440, 900)).toBeNull()
    expect(combatHandStrip(20, 1440, 900)!.scrollMax).toBeGreaterThan(0)
  })

  it('needs no scrolling for an ordinary hand on a phone', () => {
    expect(combatHandStrip(6, 844, 390)!.scrollMax).toBe(0)
    expect(combatHandStrip(1, 667, 375)).toMatchObject({ width: CARD, scrollMax: 0 })
  })
})

describe('hiddenCards', () => {
  const strip = combatHandStrip(20, 844, 390)!

  it('counts the cards out of sight on each side', () => {
    const [none, all] = hiddenCards(strip, 0)
    expect(none).toBe(0)
    expect(all).toBeGreaterThan(5)
    expect(hiddenCards(strip, strip.scrollMax)).toEqual([all, 0])
    const [before, after] = hiddenCards(strip, strip.scrollMax / 2)
    expect(before + after).toBe(all)
  })
})
