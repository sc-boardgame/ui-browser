/** Inventory tiles must never overlap and must always show their whole name and requirement. */
import { describe, expect, it } from 'vitest'
import { cssRule, readCss } from '../common/cssTestkit'

const css = readCss('./BuildOverlay.css', import.meta.url)

describe('Inventory tiles never overlap', () => {
  it('a tile takes its column width instead of its content width', () => {
    expect(cssRule(css, '.build-purchase-tile')).toMatch(/align-items:\s*stretch/)
    expect(cssRule(css, '.build-purchase-tile')).toMatch(/min-width:\s*0/)
    expect(cssRule(css, '.build-model-tile')).toMatch(/min-width:\s*0/)
  })

  it.each(['.build-modal__unit-grid', '.build-modal__flat'])(
    '%s keeps a gap between tiles',
    (selector) => {
      expect(cssRule(css, selector)).toMatch(/gap:\s*var\(--space-2\)/)
    },
  )

  it('building tiles are larger than unit tiles', () => {
    const min = (selector: string) => Number(/calc\((\d+)px/.exec(cssRule(css, selector))![1])
    expect(min('.build-modal__unit-grid--buildings')).toBeGreaterThan(
      min('.build-modal__unit-grid'),
    )
    expect(min('.build-model-tile--building .build-model-tile__canvas')).toBeGreaterThan(
      min('.build-model-tile__canvas'),
    )
  })
})

describe('Inventory tiles are readable without hovering', () => {
  it('a long name wraps inside the tile and is not cut', () => {
    const label = cssRule(css, '.build-model-tile__label')
    expect(label).toMatch(/max-width:\s*100%/)
    expect(label).toMatch(/overflow-wrap:\s*anywhere/)
    expect(label).not.toMatch(/ellipsis|nowrap|overflow:\s*hidden/)
  })

  it('the requirement of a locked tile is always visible', () => {
    const hint = cssRule(css, '.build-model-tile__hint')
    expect(hint).not.toMatch(/position:\s*absolute|opacity:\s*0|display:\s*none/)
  })
})
