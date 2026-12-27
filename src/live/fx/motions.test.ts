import { afterEach, describe, expect, it } from 'vitest'
import {
  clearMotions,
  drawnSpots,
  forgetSpot,
  hurryMotions,
  landsAt,
  motionOf,
  poseAt,
  recordSpot,
  setMotion,
  spotOf,
  type Motion,
  type MotionStyle,
} from './motions'

const target = { x: 10, z: 4 }
const motion = (style: MotionStyle, from: Motion['from'] = null): Motion => ({
  style,
  from,
  start: 1000,
  duration: 500,
})

afterEach(clearMotions)

describe('poseAt', () => {
  it.each(['drop', 'stamp', 'rise'] as const)('hides a new piece until its %s starts', (style) => {
    expect(poseAt(motion(style), target, 999)).toMatchObject({ scale: 0, done: false })
    expect(poseAt(motion(style), target, 1100).scale).toBeGreaterThan(0)
  })

  it.each(['fly', 'slide', 'settle'] as const)('leaves from the old place in a %s', (style) => {
    const m = motion(style, { x: 2, z: 0 })
    expect(poseAt(m, target, 900)).toMatchObject({ x: 2, z: 0, scale: 1, done: false })
    expect(poseAt(m, target, 1250).x).toBeGreaterThan(2)
  })

  it.each(['fly', 'deploy', 'slide', 'settle', 'drop', 'stamp', 'rise'] as const)(
    'ends a %s exactly at the real place',
    (style) => {
      const pose = poseAt(motion(style, { x: 2, z: 0 }), target, 1500)
      expect(pose).toEqual({ x: null, z: null, y: 0, scale: 1, done: true })
    },
  )

  it('brings a built piece from the card, unseen until it starts and at its own size in the end', () => {
    const m = motion('deploy', { x: 2, z: 0 })
    expect(poseAt(m, target, 999).scale).toBe(0)
    expect(poseAt(m, target, 1001).scale).toBeGreaterThan(2)
    expect(poseAt(m, target, 1499).scale).toBeCloseTo(1, 1)
  })

  it('is on the board at the moment the landing ring starts', () => {
    const at = 1000 + 500 * landsAt('drop')
    expect(poseAt(motion('drop'), target, at).y).toBeCloseTo(0, 5)
  })
})

describe('hurryMotions', () => {
  it('ends everything soon, without a jump', () => {
    const running = { ...motion('slide', { x: 0, z: 0 }), duration: 4000 }
    setMotion('running', running)
    setMotion('waiting', { ...motion('drop'), start: 9000 })
    const before = poseAt(running, target, 2000).x!
    hurryMotions(2000)
    expect(poseAt(motionOf('running')!, target, 2000).x).toBeCloseTo(before, 5)
    for (const id of ['running', 'waiting'])
      expect(poseAt(motionOf(id)!, target, 2200).done).toBe(true)
  })
})

describe('spots', () => {
  const spot = { x: 1, z: 1, yaw: 0, scale: 1 }

  it('reports a piece where it is drawn, not where it is going', () => {
    recordSpot('a', { ...spot, x: 10 })
    setMotion('a', motion('slide', { x: 0, z: 0 }))
    expect(drawnSpots(1000).get('a')).toMatchObject({ x: 0, z: 0 })
    forgetSpot('a', spotOf('a')!)
  })

  it('keeps a spot that another piece took over in the meantime', () => {
    const later = { ...spot, x: 5 }
    recordSpot('a', spot)
    recordSpot('a', later)
    forgetSpot('a', spot)
    expect(spotOf('a')).toBe(later)
    forgetSpot('a', later)
    expect(spotOf('a')).toBeUndefined()
  })
})
