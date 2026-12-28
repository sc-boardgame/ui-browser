import { describe, expect, it, vi } from 'vitest'
import { AREA_HIGHLIGHT_RADIUS } from '../sceneConstants'
import { PLANET_DISC_RADIUS } from '../constants'
import type { AreaCount } from '../../engine/types'
import { AreaHighlight } from './AreaHighlight'
import { areaSnappoints } from './areas'

describe('AreaHighlight', () => {
  it('takes a tap, but not the click that ends moving the map', () => {
    const onClick = vi.fn()
    const click = AreaHighlight({ position: [0, 0, 0], onClick }).props.onClick

    click({ delta: 40 })
    expect(onClick).not.toHaveBeenCalled()
    click({ delta: 2 })
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each([2, 3, 4, 5] as AreaCount[])('circles do not overlap on a planet with %i areas', (n) => {
    const points = areaSnappoints(n, PLANET_DISC_RADIUS).map((a) => a.local)
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(AREA_HIGHLIGHT_RADIUS * 2)
      }
    }
  })
})
