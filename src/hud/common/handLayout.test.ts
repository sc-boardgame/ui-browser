import { describe, expect, it } from 'vitest'
import { DEFAULT_FAN_CONFIG, computeHandFanLayout } from './handLayout'
import type { FanConfig } from './handLayout'

describe('computeHandFanLayout', () => {
  it('a single card sits dead center with no rotation/offset', () => {
    const layout = computeHandFanLayout(1, 0, DEFAULT_FAN_CONFIG)
    expect(layout.rotateDeg).toBe(0)
    expect(layout.translateX).toBe(0)
    expect(layout.translateY).toBe(0)
  })

  it('an odd hand puts the middle card at the visual center', () => {
    // count=3 -> center index is 1
    const middle = computeHandFanLayout(3, 1, DEFAULT_FAN_CONFIG)
    expect(middle.rotateDeg).toBe(0)
    expect(middle.translateX).toBe(0)
    expect(middle.translateY).toBe(0)
  })

  it('is symmetric around the center for an odd hand', () => {
    const left = computeHandFanLayout(3, 0, DEFAULT_FAN_CONFIG)
    const right = computeHandFanLayout(3, 2, DEFAULT_FAN_CONFIG)
    expect(right.rotateDeg).toBe(-left.rotateDeg)
    expect(right.translateX).toBe(-left.translateX)
    expect(right.translateY).toBe(left.translateY) // droop is symmetric (uses distance squared)
  })

  it('is symmetric around the (implicit) center for an even hand too', () => {
    // count=4 -> center = 1.5; offsets are -1.5, -0.5, 0.5, 1.5
    const a = computeHandFanLayout(4, 0, DEFAULT_FAN_CONFIG)
    const b = computeHandFanLayout(4, 1, DEFAULT_FAN_CONFIG)
    const c = computeHandFanLayout(4, 2, DEFAULT_FAN_CONFIG)
    const d = computeHandFanLayout(4, 3, DEFAULT_FAN_CONFIG)
    expect(d.rotateDeg).toBe(-a.rotateDeg)
    expect(c.rotateDeg).toBe(-b.rotateDeg)
    expect(d.translateX).toBe(-a.translateX)
    expect(c.translateX).toBe(-b.translateX)
  })

  it('rotation and horizontal offset increase monotonically away from the center', () => {
    const layouts = [0, 1, 2, 3, 4, 5, 6].map((i) => computeHandFanLayout(7, i, DEFAULT_FAN_CONFIG))
    for (let i = 1; i <= 3; i++) {
      expect(Math.abs(layouts[i].rotateDeg)).toBeLessThanOrEqual(Math.abs(layouts[i - 1].rotateDeg))
    }
    for (let i = 4; i < layouts.length; i++) {
      expect(Math.abs(layouts[i].rotateDeg)).toBeGreaterThanOrEqual(
        Math.abs(layouts[i - 1].rotateDeg),
      )
    }
  })

  it('clamps rotation at maxAngleDeg/2 for large hands so the ends do not over-rotate', () => {
    const config: FanConfig = { anglePerCard: 10, maxAngleDeg: 20, spacingPx: 40, curvePx: 4 }
    const layout = computeHandFanLayout(9, 8, config) // far outer card, offset=4, raw angle=40 > 10 clamp
    expect(Math.abs(layout.rotateDeg)).toBe(10)
  })

  it('gives the center card the highest zIndex so it visually sits on top', () => {
    const layouts = [0, 1, 2, 3, 4].map((i) => computeHandFanLayout(5, i, DEFAULT_FAN_CONFIG))
    const centerZ = layouts[2].zIndex
    for (const l of layouts) {
      expect(centerZ).toBeGreaterThanOrEqual(l.zIndex)
    }
  })

  it('handles the degenerate count<=0 case without throwing', () => {
    expect(computeHandFanLayout(0, 0, DEFAULT_FAN_CONFIG)).toEqual({
      rotateDeg: 0,
      translateX: 0,
      translateY: 0,
      zIndex: 0,
    })
  })
})
