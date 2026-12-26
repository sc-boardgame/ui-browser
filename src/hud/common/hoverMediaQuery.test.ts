import { describe, expect, it } from 'vitest'
import { allStylesheets, cssRules } from './cssTestkit'

// After a tap, a phone keeps `:hover` on the element until the next tap elsewhere. So hover styles
// only apply to devices that can hover, and keyboard focus styles apply everywhere.

const rules = allStylesheets().flatMap(({ file, css }) =>
  cssRules(css).map((rule) => ({ ...rule, file })),
)
const isHoverOnly = (media: string[]) => media.some((m) => /\(\s*hover\s*:\s*hover\s*\)/.test(m))

describe('hover styles', () => {
  it('are only applied on devices that can hover', () => {
    const hovers = rules.filter((r) => r.selector.includes(':hover'))
    expect(hovers.length).toBeGreaterThan(20)
    expect(
      hovers.filter((r) => !isHoverOnly(r.media)).map((r) => `${r.file} ${r.selector}`),
    ).toEqual([])
  })

  it('never hold a focus style, which a keyboard on a tablet needs', () => {
    expect(
      rules
        .filter((r) => r.selector.includes(':focus-visible') && isHoverOnly(r.media))
        .map((r) => `${r.file} ${r.selector}`),
    ).toEqual([])
  })
})
