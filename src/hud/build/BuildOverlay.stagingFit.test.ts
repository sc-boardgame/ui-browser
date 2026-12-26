/** The payment meters must leave the staging area its height and never spill over the inventory
 *  beside it (a real phone defect of the earlier readout). */
import { describe, expect, it } from 'vitest'
import { cssAtRule, cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./BuildOverlay.css', import.meta.url)

describe('the payment meters fit the staging panel', () => {
  it('can shrink below their content', () => {
    const meter = cssRule(css, '.staging-modal__meter')
    expect(meter).toMatch(/flex:\s*1 1 0/)
    expect(meter).toMatch(/min-width:\s*0/)
  })

  it('wrap the bar onto its own line instead of squeezing or cutting the numbers', () => {
    expect(cssRule(css, '.staging-modal__meter')).toMatch(/flex-wrap:\s*wrap/)
    expect(cssRule(css, '.staging-modal__meter-track')).toMatch(/flex:\s*1 0 100%/)
    expect(cssRule(css, '.staging-modal__meter-value')).toMatch(/white-space:\s*nowrap/)
  })

  it('put each number beside its own icon, with a line between the two resources', () => {
    expect(cssRule(css, '.staging-modal__meter-value')).not.toMatch(/margin-left/)
    expect(css).toMatch(/\.staging-modal__meter \+ \.staging-modal__meter \{[^}]*border-left:/)
  })

  it('drop the resource name on phones, where the icon says it', () => {
    expect(cssAtRule(css, 'max-height: 479.98px')).toMatch(/\.staging-modal__meter-name/)
  })

  it('the drop area takes all remaining height', () => {
    const drop = cssRule(css, '.staging-modal__drop')
    expect(drop).toMatch(/flex:\s*1 1 auto/)
    expect(drop).toMatch(/min-height:\s*0/)
    expect(cssRule(css, '.staging-modal__resources')).toMatch(/flex-shrink:\s*0/)
  })
})
