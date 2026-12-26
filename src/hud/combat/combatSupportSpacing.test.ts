import { describe, expect, it } from 'vitest'
import {
  COMBAT_AIM_Z,
  COMBAT_CAMERA_ELEVATION_DEG,
  SUPPORT_PITCH,
  combatCameraDistance,
  combatPanLimit,
  combatSlots,
  supportPosition,
  visibleHalfWidth,
} from './combatSceneLayout'
import type { CombatSlot } from './combatTypes'

const ASPECTS = { tablet: 4 / 3, laptop: 1.6, desktop: 16 / 9, phone: 844 / 390 }
const EPS = 1e-6

/** One row carries `count` supporters on each side, every other row at most one. */
function battle(rowCount: number, count: number, aspect: number) {
  const counts = Array.from({ length: rowCount }, (_, row) => (row === 0 ? count : row % 2))
  return combatSlots({ rowCount, supportCounts: { viewer: counts, opponent: counts } }, aspect)
}

const touches = (a: CombatSlot, b: CombatSlot) =>
  Math.abs(a.position[0] - b.position[0]) < a.half[0] + b.half[0] - EPS &&
  Math.abs(a.position[2] - b.position[2]) < a.half[1] + b.half[1] - EPS

const cases = Object.entries(ASPECTS).flatMap(([name, aspect]) =>
  [1, 2, 3, 4, 5].flatMap((rows) =>
    [0, 1, 2, 3, 4, 5, 6].map((count) => ({ name, aspect, rows, count })),
  ),
)

describe('spacing of support units', () => {
  it.each(cases)(
    'keeps everything on a $name with $rows skirmishes and $count supporters in one',
    ({ aspect, rows, count }) => {
      const table = battle(rows, count, aspect)
      expect(combatPanLimit(table.halfExtentX, aspect, table.distance)).toBe(0)
      const cos = Math.cos((COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180)
      for (const { position, half } of table.slots) {
        const nearer = (position[2] + half[1] - COMBAT_AIM_Z) * cos
        expect(Math.abs(position[0]) + half[0]).toBeLessThan(
          visibleHalfWidth(aspect, table.distance - nearer),
        )
      }
    },
  )

  it.each(cases)(
    'never lets models or cards overlap on a $name with $rows skirmishes and $count supporters',
    ({ aspect, rows, count }) => {
      const { slots } = battle(rows, count, aspect)
      const pairs = slots.flatMap((a, i) => slots.slice(i + 1).map((b) => [a, b] as const))
      expect(pairs.filter(([a, b]) => touches(a, b)).map(([a, b]) => `${a.id} ${b.id}`)).toEqual([])
    },
  )

  it('keeps the normal spacing and camera while there is room', () => {
    const table = battle(1, 1, ASPECTS.desktop)
    const [front, support] = table.slots.filter((s) => s.side === 'viewer')
    expect(support!.position[0] - front!.position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
    expect(support!.position[2]).toBe(front!.position[2])
    expect(table.distance).toBe(combatCameraDistance(1))
  })

  it('moves units into two lines before it moves the camera', () => {
    const table = battle(1, 3, ASPECTS.desktop)
    const z = table.slots
      .filter((s) => s.side === 'viewer' && s.kind === 'support')
      .map((s) => Math.sign(s.position[2]))
    expect(z).toEqual([-1, 1, -1])
    expect(table.distance).toBe(combatCameraDistance(1))
  })

  it('spaces each row by its own number of units', () => {
    const { slots } = combatSlots(
      { rowCount: 2, supportCounts: { viewer: [6, 1], opponent: [0, 0] } },
      ASPECTS.laptop,
    )
    const alone = slots.find((s) => s.id === 'sk1-viewer-support-0')!
    const front = slots.find((s) => s.id === 'sk1-viewer-frontline')!
    expect(alone.position[2]).toBe(front.position[2])
    expect(alone.position[0] - front.position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
  })

  it('offers the next unit a spot that is free and on screen', () => {
    for (const { aspect, rows, count } of cases) {
      const table = battle(rows, count, aspect)
      const position = supportPosition(table, 0, 'viewer', count, count)
      const units = table.slots.filter(
        (s) => s.row === 0 && (s.kind === 'support' || s.kind === 'frontline'),
      )
      const spot: CombatSlot = { ...units[0]!, position }
      expect(units.filter((u) => touches(u, spot))).toEqual([])
      expect(position[0]).toBeLessThan(visibleHalfWidth(aspect, table.distance))
    }
  })
})
