import { describe, expect, it } from 'vitest'
import { areaSnappoints } from '../areas'
import { PLANET_DISC_RADIUS } from '../../constants'
import { DRAG_LIFT_Y } from '../../sceneConstants'
import {
  BATTLE_MARKER_BLADES,
  BATTLE_MARKER_CROSSGUARDS,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  BATTLE_MARKER_Y,
  BLADE_LENGTH,
  CROSSGUARD_OFFSET_FRAC,
  battleMarkerPosition,
} from './battleMarkerGeometry'

describe('BATTLE_MARKER_Y — derived above DRAG_LIFT_Y, not a hand-copied literal', () => {
  it('sits strictly above DRAG_LIFT_Y (the drag-ghost plane) — a relationship, not a literal', () => {
    // Asserted against the IMPORTED constant so a future retune of DRAG_LIFT_Y is followed
    // automatically rather than silently reintroducing the same-plane collision this margin
    // exists to prevent (this file's header).
    expect(BATTLE_MARKER_Y).toBeGreaterThan(DRAG_LIFT_Y)
  })

  it('leaves a real margin above DRAG_LIFT_Y, not a razor-thin one', () => {
    expect(BATTLE_MARKER_Y - DRAG_LIFT_Y).toBeGreaterThan(0.1)
  })
})

describe('battleMarkerPosition — area-local x/z + height -> render tuple', () => {
  it('places the marker at the given local x/z, lifted to the given y, for distinct non-origin inputs', () => {
    expect(battleMarkerPosition({ x: 0.5, z: -0.3 }, 1.6)).toEqual([0.5, 1.6, -0.3])
    expect(battleMarkerPosition({ x: -1.1, z: 0.9 }, 1.6)).toEqual([-1.1, 1.6, 0.9])
  })

  it('is a pure function of its inputs alone', () => {
    expect(battleMarkerPosition({ x: 0, z: 0 }, 0)).toEqual([0, 0, 0])
    expect(battleMarkerPosition({ x: -1.2, z: 1.5 }, 1.5)).toEqual([-1.2, 1.5, 1.5])
  })
})

describe('battleMarkerPosition — against the REAL areaSnappoints(), not a hardcoded coordinate', () => {
  // Every shipped layout (2/3/4 areas), so this doesn't just exercise the identity case — the
  // repo has twice shipped geometry bugs whose tests only ever exercised area 0 / one layout.
  const layouts: Array<2 | 3 | 4> = [2, 3, 4]

  for (const areaCount of layouts) {
    const areas = areaSnappoints(areaCount, PLANET_DISC_RADIUS)

    it(`(${areaCount}-area layout) reproduces each area's own snappoint at BATTLE_MARKER_Y, for every index`, () => {
      for (const area of areas) {
        expect(battleMarkerPosition(area.local, BATTLE_MARKER_Y)).toEqual([
          area.local.x,
          BATTLE_MARKER_Y,
          area.local.z,
        ])
      }
    })

    it(`(${areaCount}-area layout) gives every area index a DISTINCT marker position`, () => {
      // Guards against a bug where the function ignores `local` and returns a fixed point (which
      // the two tests above alone would not catch, since they always pass the real snappoint).
      const positions = areas.map((a) => battleMarkerPosition(a.local, BATTLE_MARKER_Y))
      const keys = new Set(positions.map((p) => p.join(',')))
      expect(keys.size).toBe(areas.length)
    })
  }

  it('a specific non-Tarsonis, non-zero case: 4-area layout, area index 2', () => {
    const areas = areaSnappoints(4, PLANET_DISC_RADIUS)
    const area2 = areas[2]
    expect(area2.index).toBe(2)
    expect(battleMarkerPosition(area2.local, BATTLE_MARKER_Y)).toEqual([
      area2.local.x,
      BATTLE_MARKER_Y,
      area2.local.z,
    ])
  })
})

describe('BATTLE_MARKER_BLADES — the two blades genuinely cross', () => {
  it('has exactly two blades', () => {
    expect(BATTLE_MARKER_BLADES).toHaveLength(2)
  })

  it('both blades are centered at the marker origin with the same box dimensions', () => {
    for (const blade of BATTLE_MARKER_BLADES) {
      expect(blade.position).toEqual([0, 0, 0])
      expect(blade.args).toEqual(BATTLE_MARKER_BLADES[0].args)
    }
  })

  it('rotations differ by the intended crossing angle (a quarter turn each side of vertical) — a copy-paste giving both blades the same rotation fails this', () => {
    const [a, b] = BATTLE_MARKER_BLADES
    expect(a.rotationZ).not.toBeCloseTo(b.rotationZ)
    expect(Math.abs(a.rotationZ - b.rotationZ)).toBeCloseTo(Math.PI / 2, 10)
  })

  it('each blade rotation is a quarter turn off vertical (±π/4)', () => {
    for (const blade of BATTLE_MARKER_BLADES) {
      expect(Math.abs(blade.rotationZ)).toBeCloseTo(Math.PI / 4, 10)
    }
  })
})

describe('BATTLE_MARKER_CROSSGUARDS — one per blade, perpendicular, sitting ON the blade', () => {
  it('has exactly one crossguard per blade', () => {
    expect(BATTLE_MARKER_CROSSGUARDS).toHaveLength(BATTLE_MARKER_BLADES.length)
  })

  it('each crossguard is rotated a further quarter turn from its own blade (perpendicular)', () => {
    BATTLE_MARKER_CROSSGUARDS.forEach((guard, i) => {
      const blade = BATTLE_MARKER_BLADES[i]
      expect(guard.rotationZ - blade.rotationZ).toBeCloseTo(Math.PI / 2, 10)
    })
  })

  it('sits off-center along its blade, within the blade\'s own half-length (never past the tip)', () => {
    for (const guard of BATTLE_MARKER_CROSSGUARDS) {
      const distance = Math.hypot(guard.position[0], guard.position[1])
      expect(distance).toBeGreaterThan(0)
      expect(distance).toBeLessThan(BLADE_LENGTH / 2)
      // Derived from the named fraction, not a re-measured literal.
      expect(distance).toBeCloseTo(BLADE_LENGTH * CROSSGUARD_OFFSET_FRAC, 10)
    }
  })

  it('two different blades produce two different crossguard offsets (not both landing on the same spot)', () => {
    const [g0, g1] = BATTLE_MARKER_CROSSGUARDS
    expect(g0.position).not.toEqual(g1.position)
  })
})

describe('BATTLE_MARKER_SPIN_RAD_PER_SEC — a finite, forward, readable spin rate', () => {
  it('is a small positive number (a few seconds per revolution, not a stall or a blur)', () => {
    expect(BATTLE_MARKER_SPIN_RAD_PER_SEC).toBeGreaterThan(0)
    expect(BATTLE_MARKER_SPIN_RAD_PER_SEC).toBeLessThan(Math.PI * 2) // under one full turn/sec
  })
})
