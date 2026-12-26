import { describe, expect, it } from 'vitest'
import {
  COMBAT_BACKDROP,
  COMBAT_HANDS_H,
  COMBAT_HEADER_PX,
  COMBAT_PLACEMENT,
  COMBAT_STAGING_VH,
  combatBandVars,
  combatTitle,
} from './combatLayout'

describe('the battle fills the window', () => {
  it('uses the dynamic viewport height, so a phone’s browser bar never covers the hand', () => {
    expect(COMBAT_PLACEMENT).toEqual({
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
      width: '100vw',
      height: '100dvh',
    })
  })

  it.each([375, 390, 720, 1080])(
    'leaves at least a third of a %ipx high screen to the battlefield',
    (height) => {
      const taken =
        COMBAT_HEADER_PX + ((COMBAT_STAGING_VH + Number.parseFloat(COMBAT_HANDS_H)) / 100) * height
      expect((height - taken) / height).toBeGreaterThan(1 / 3)
    },
  )

  it('hands its sizes to the stylesheet, clear of a phone’s notch', () => {
    expect(combatBandVars()).toEqual({
      '--combat-header-h': `calc(var(--safe-top) + ${COMBAT_HEADER_PX}px)`,
      '--combat-staging-h': `${COMBAT_STAGING_VH}vh`,
      '--combat-hands-h': COMBAT_HANDS_H,
      '--combat-backdrop': COMBAT_BACKDROP,
    })
  })
})

describe('combatTitle', () => {
  it('names the planet and the area, counted from 1', () => {
    expect(combatTitle('Tarsonis', 0)).toBe('Tarsonis, area 1')
  })

  it.each([null, '', '   '])('falls back to the area alone for the planet name %j', (name) => {
    expect(combatTitle(name, 2)).toBe('area 3')
  })
})
