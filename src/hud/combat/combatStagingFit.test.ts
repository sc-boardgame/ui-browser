/** The two unit panels share one band: however many units there are, they never meet or get cut. */
import { describe, expect, it } from 'vitest'
import { cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./CombatStagingArea.css', import.meta.url)

describe('the unit panels in a battle', () => {
  it('grow with their units up to half the band', () => {
    const panel = cssRule(css, '.hud-combat-staging')
    expect(panel).not.toMatch(/(?<!max-)(?<!min-)width:/)
    expect(panel).toMatch(/max-width:\s*calc\(50% - 4px\)/)
    // Two half-gaps make the band's own gap.
    expect(
      cssRule(readCss('./CombatViewport.css', import.meta.url), '.hud-combat__staging'),
    ).toMatch(/gap:\s*var\(--space-2\)/)
  })

  it('scroll sideways past that, also with a finger', () => {
    const tiles = cssRule(css, '.hud-combat-staging__tiles')
    expect(tiles).toMatch(/overflow-x:\s*auto/)
    expect(tiles).toMatch(/touch-action:\s*pan-x/)
    expect(cssRule(css, '.hud-combat-staging__tile')).toMatch(/flex:\s*0 0 auto/)
  })

  it('show whole unit names', () => {
    const label = cssRule(css, '.hud-combat-staging__tile-label')
    expect(label).toMatch(/overflow:\s*visible/)
    expect(label).toMatch(/font-size:\s*var\(--fs-12\)/)
  })

  it('yours stays on the right when the other one is gone', () => {
    expect(cssRule(css, '.hud-combat-staging--viewer')).toMatch(/margin-left:\s*auto/)
  })
})
