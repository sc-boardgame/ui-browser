import { describe, expect, it } from 'vitest'
import { areaSnappoints } from '../areas'
import { PLANET_DISC_RADIUS } from '../../constants'
import { DRAG_LIFT_Y, ROUTE_MARKER_COLOR } from '../../sceneConstants'
import {
  BATTLE_MARKER_BLADE_COLOR,
  BATTLE_MARKER_HALO,
  BATTLE_MARKER_HALO_PULSE_AMPLITUDE,
  BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY,
  BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC,
  BATTLE_MARKER_HIT_PROXY,
  BATTLE_MARKER_HIT_PROXY_RADIUS,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  BATTLE_MARKER_SWORDS,
  BATTLE_MARKER_Y,
  CROSS_FRAC,
  SWORD_LENGTH,
  SWORD_SPLAY_RAD,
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

describe('SWORD_LENGTH — iteration8 "a bit larger" (second maintainer pass)', () => {
  it('is derived from PLANET_DISC_RADIUS at the new 0.27 fraction, not a hand-copied literal', () => {
    expect(SWORD_LENGTH).toBeCloseTo(PLANET_DISC_RADIUS * 0.27, 10)
  })

  it('is strictly larger than the old 0.22 fraction (the maintainer\'s "larger" ask), by a modest amount', () => {
    const oldLength = PLANET_DISC_RADIUS * 0.22
    expect(SWORD_LENGTH).toBeGreaterThan(oldLength)
    // "a bit larger," not "huge" — bound the increase to a modest range (roughly 10%-50% bigger).
    const ratio = SWORD_LENGTH / oldLength
    expect(ratio).toBeGreaterThan(1.1)
    expect(ratio).toBeLessThan(1.5)
  })
})

describe('SWORD_SPLAY_RAD — the orientation fix: HALF the old ±π/4 tilt, not a re-guess', () => {
  it('is strictly less than the old design’s π/4 — a regression guard against re-introducing the "sideways" tilt', () => {
    expect(SWORD_SPLAY_RAD).toBeGreaterThan(0)
    expect(SWORD_SPLAY_RAD).toBeLessThan(Math.PI / 4)
  })

  it('is exactly half of the old ±π/4 tilt (π/8)', () => {
    expect(SWORD_SPLAY_RAD).toBeCloseTo(Math.PI / 8, 10)
  })
})

describe('BATTLE_MARKER_SWORDS — the two swords genuinely cross, and lean toward vertical not horizontal', () => {
  it('has exactly two swords', () => {
    expect(BATTLE_MARKER_SWORDS).toHaveLength(2)
  })

  it('rotations differ, by exactly twice SWORD_SPLAY_RAD — a copy-paste giving both the same angle fails this', () => {
    const [a, b] = BATTLE_MARKER_SWORDS
    expect(a.rotationZ).not.toBeCloseTo(b.rotationZ)
    expect(Math.abs(a.rotationZ - b.rotationZ)).toBeCloseTo(2 * SWORD_SPLAY_RAD, 10)
  })

  it('each sword tilts exactly ±SWORD_SPLAY_RAD off vertical', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      expect(Math.abs(sword.rotationZ)).toBeCloseTo(SWORD_SPLAY_RAD, 10)
    }
  })

  it('the vertical component of each blade dominates the horizontal one (reads as "up", not "sideways")', () => {
    // cos(rotationZ) is the fraction of the blade's own length lying along local Y (up);
    // sin(rotationZ) is the fraction lying along local X (sideways). The fix requires up > sideways
    // by a comfortable margin, not a bare majority.
    for (const sword of BATTLE_MARKER_SWORDS) {
      const upFraction = Math.cos(sword.rotationZ)
      const sidewaysFraction = Math.sin(Math.abs(sword.rotationZ))
      expect(upFraction).toBeGreaterThan(sidewaysFraction * 2)
    }
  })

  it('the guard sits exactly at the crossing point (local origin) for both swords', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      expect(sword.guard.position).toEqual([0, 0, 0])
    }
  })

  it('blade + tip sit at POSITIVE local y (toward the tip); grip + pommel sit at NEGATIVE local y (toward the butt) — "tips up" encoded structurally, not only via rotation', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      expect(sword.blade.position[1]).toBeGreaterThan(0)
      expect(sword.tip.position[1]).toBeGreaterThan(sword.blade.position[1])
      expect(sword.grip.position[1]).toBeLessThan(0)
      expect(sword.pommel.position[1]).toBeLessThan(sword.grip.position[1])
    }
  })

  it('the crossing point sits nearer the bottom than the middle — "near the lower third", not centered', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      const bottom = sword.pommel.position[1] - sword.pommel.args[0] // pommel radius
      const top = sword.tip.position[1] + sword.tip.args[1] / 2 // tip cone height / 2
      const total = top - bottom
      const belowCrossing = 0 - bottom
      // Reproduces SWORD_LENGTH from the rendered parts alone (not re-reading the constant),
      // proving the derived GRIP_LENGTH/BLADE_SHAFT_LENGTH stack up correctly.
      expect(total).toBeCloseTo(SWORD_LENGTH, 5)
      expect(belowCrossing / total).toBeCloseTo(CROSS_FRAC, 2)
      expect(belowCrossing).toBeLessThan(total / 2)
    }
  })
})

describe('BATTLE_MARKER_HALO — a flat ring, always face-on to a mostly-downward camera', () => {
  it('lies in the XZ plane (rotated π/2 about X from a torus’ default XY face)', () => {
    expect(BATTLE_MARKER_HALO.rotation).toEqual([Math.PI / 2, 0, 0])
  })

  it('is centered on the crossing point', () => {
    expect(BATTLE_MARKER_HALO.position).toEqual([0, 0, 0])
  })

  it('has a positive radius and tube thickness, sized relative to the swords (not a stray literal)', () => {
    const [radius, tube] = BATTLE_MARKER_HALO.args
    expect(radius).toBeGreaterThan(0)
    expect(tube).toBeGreaterThan(0)
    expect(tube).toBeLessThan(radius)
    expect(radius).toBeLessThan(SWORD_LENGTH) // a halo around the crossing point, not dwarfing it
  })
})

describe('BATTLE_MARKER_HIT_PROXY — a forgiving, non-rotating hit area (iteration8 second maintainer pass)', () => {
  it('is a sphere centered on the crossing point (the marker\'s own local origin)', () => {
    expect(BATTLE_MARKER_HIT_PROXY.position).toEqual([0, 0, 0])
    const [, widthSegments, heightSegments] = BATTLE_MARKER_HIT_PROXY.args
    expect(widthSegments).toBeGreaterThan(0)
    expect(heightSegments).toBeGreaterThan(0)
  })

  it('BATTLE_MARKER_HIT_PROXY.args[0] is exactly BATTLE_MARKER_HIT_PROXY_RADIUS', () => {
    expect(BATTLE_MARKER_HIT_PROXY.args[0]).toBe(BATTLE_MARKER_HIT_PROXY_RADIUS)
  })

  it('the radius is derived from SWORD_LENGTH, not an independent literal (relationship, not a fixed number)', () => {
    expect(BATTLE_MARKER_HIT_PROXY_RADIUS).toBeCloseTo(SWORD_LENGTH * 0.85, 10)
  })

  it('the radius comfortably clears each sword\'s own farthest reach from the crossing point (the tip apex) — covers the full swept volume with real margin', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      // The tip apex: same reconstruction the "crossing point sits nearer the bottom" test above
      // uses. A pure rotation about the crossing point (the sword's own splay, or the marker's
      // spin) never changes a point's distance FROM that point, so this is the sword's true
      // farthest reach at every angle, not just its static pose.
      const farthestReach = sword.tip.position[1] + sword.tip.args[1] / 2
      expect(BATTLE_MARKER_HIT_PROXY_RADIUS).toBeGreaterThan(farthestReach)
      // "Comfortable margin," not a hairline clearance — at least 15% beyond the farthest reach.
      expect(BATTLE_MARKER_HIT_PROXY_RADIUS / farthestReach).toBeGreaterThan(1.15)
    }
  })

  it('is meaningfully larger than the halo (a decorative accent, not the click target)', () => {
    expect(BATTLE_MARKER_HIT_PROXY_RADIUS).toBeGreaterThan(BATTLE_MARKER_HALO.args[0])
  })

  it('stays a sane multiple of SWORD_LENGTH — forgiving, not absurdly oversized', () => {
    expect(BATTLE_MARKER_HIT_PROXY_RADIUS).toBeLessThan(SWORD_LENGTH * 1.5)
  })
})

describe('BATTLE_MARKER_SPIN_RAD_PER_SEC — a finite, forward, readable spin rate', () => {
  it('is a small positive number (a few seconds per revolution, not a stall or a blur)', () => {
    expect(BATTLE_MARKER_SPIN_RAD_PER_SEC).toBeGreaterThan(0)
    expect(BATTLE_MARKER_SPIN_RAD_PER_SEC).toBeLessThan(Math.PI * 2) // under one full turn/sec
  })
})

describe('Halo pulse constants — finite, positive, and never mistaken for the spin', () => {
  it('base, amplitude, and speed are all positive', () => {
    expect(BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY).toBeGreaterThan(0)
    expect(BATTLE_MARKER_HALO_PULSE_AMPLITUDE).toBeGreaterThan(0)
    expect(BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC).toBeGreaterThan(0)
  })

  it('the pulse speed is not the same value as the spin speed (independent animations)', () => {
    expect(BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC).not.toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC, 5)
  })
})

describe('Color reuse', () => {
  it('the blade color reuses ROUTE_MARKER_COLOR verbatim (palette consistency, unchanged from the old design)', () => {
    expect(BATTLE_MARKER_BLADE_COLOR).toBe(ROUTE_MARKER_COLOR)
  })
})
