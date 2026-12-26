// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { ResourceValueNumber } from './ResourceValueNumber'

function render(value: number, type: 'crystal' | 'gas'): SVGSVGElement {
  const host = document.createElement('div')
  act(() =>
    createRoot(host).render(<ResourceValueNumber value={value} type={type} heightPx={32} />),
  )
  return host.querySelector('svg')!
}

describe('ResourceValueNumber', () => {
  it('draws one numeral per digit, widening with the digit count', () => {
    expect(render(2, 'crystal').querySelectorAll('g')).toHaveLength(1)
    const twelve = render(12, 'gas')
    expect(twelve.querySelectorAll('g')).toHaveLength(2)
    expect(twelve.getAttribute('width')).toBe('59.733333333333334')
  })

  it('colours the numeral by resource: blue minerals, green gas, both outlined in white', () => {
    const strokes = (svg: SVGSVGElement) =>
      [...svg.querySelectorAll('path')].map((p) => p.getAttribute('stroke'))
    expect(strokes(render(1, 'crystal'))).toEqual(['#fff', '#18467f', '#3d9be6'])
    expect(strokes(render(1, 'gas'))).toEqual(['#fff', '#2c5f10', '#76c02d'])
  })
})
