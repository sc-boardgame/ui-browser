import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { areaSnappoints } from '../areas'
import {
  CAMERA_DEFAULT_FOCUS_DISTANCE,
  CAMERA_FOV_DEG,
  CAMERA_MAX_DISTANCE,
  CAMERA_MIN_DISTANCE,
  CAMERA_OFFSET,
  PLANET_DISC_RADIUS,
} from '../../constants'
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
  SWORD_ASSEMBLY_TILT_RAD,
  SWORD_LENGTH,
  SWORD_SPLAY_RAD,
  battleMarkerPosition,
  type BattleMarkerSword,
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

describe('SWORD_ASSEMBLY_TILT_RAD — the combined (splay + tilt) pose still reads "up", not "sideways"', () => {
  // The old design's failure mode (this file's header, the pre-redesign paragraph) was a tilt of
  // exactly ±π/4 off vertical — a 45°/45° split, maximally ambiguous between "up" and "sideways".
  // Adding SWORD_ASSEMBLY_TILT_RAD on top of SWORD_SPLAY_RAD moves each blade further from pure
  // vertical than SWORD_SPLAY_RAD alone — this suite checks the COMBINED tilt (both rotations
  // composed, not just rotationZ in isolation, which is what the "vertical dominates" suite above
  // already covers and remains true but incomplete post-fix) still clears that old failure mode.
  function combinedUpFraction(rotationZ: number): number {
    // Same composition BattleMarkerToken.tsx's render tree applies, and the projection suite below
    // reproduces: splay about Z (per-sword), then the common assembly tilt about X — the outer Y
    // spin is irrelevant here since a Y-axis rotation never changes a vector's own Y-component.
    const v = new THREE.Vector3(0, 1, 0)
    const rz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rotationZ)
    const rx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), SWORD_ASSEMBLY_TILT_RAD)
    v.applyQuaternion(rz).applyQuaternion(rx)
    return v.y
  }

  it('each blade\'s combined tilt from vertical is well under the old design\'s 45° failure mode', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      const upFraction = combinedUpFraction(sword.rotationZ)
      const tiltFromVerticalDeg = (Math.acos(upFraction) * 180) / Math.PI
      expect(tiltFromVerticalDeg).toBeLessThan(40) // old design's collapse point was 45°
    }
  })

  it('the vertical (up) component still exceeds the horizontal (sideways) component for each blade', () => {
    for (const sword of BATTLE_MARKER_SWORDS) {
      const upFraction = combinedUpFraction(sword.rotationZ)
      const sidewaysFraction = Math.sqrt(1 - upFraction * upFraction)
      expect(upFraction).toBeGreaterThan(sidewaysFraction)
    }
  })

  it('is strictly less than a quarter turn, and distinct from SWORD_SPLAY_RAD (a genuinely separate knob)', () => {
    expect(SWORD_ASSEMBLY_TILT_RAD).toBeGreaterThan(0)
    expect(SWORD_ASSEMBLY_TILT_RAD).toBeLessThan(Math.PI / 2)
    expect(SWORD_ASSEMBLY_TILT_RAD).not.toBeCloseTo(SWORD_SPLAY_RAD, 5)
  })
})

describe('The projected screen-space angle between the two blades — the actual fix, verified under the REAL camera transform (not on paper)', () => {
  // This suite computes, for a full revolution of the spin, the two blades' PROJECTED 2D
  // screen-space directions under the game's real, frozen-tilt camera (`CAMERA_FOV_DEG`/
  // `CAMERA_OFFSET`/`CAMERA_DEFAULT_FOCUS_DISTANCE`, `constants.ts` — imported, never hand-copied)
  // and asserts the angle between them never collapses. A live browser check found the marker reads
  // as a single rotating line, never a clean X; the numbers below reproduce that collapse for the
  // PRE-FIX geometry (tiltRad=0) and prove it is gone for the shipped geometry
  // (tiltRad=SWORD_ASSEMBLY_TILT_RAD) — see `battleMarkerGeometry.ts`'s header, "CORRECTION"/"The
  // fix", for the full derivation this suite is the proof of.

  /** Builds a camera exactly the way `cameraController.ts`'s real `update()` does: eye = target +
   *  offsetDir * distance, looking at target, where `offsetDir` is `CAMERA_OFFSET`'s frozen base
   *  direction rotated about world Y by `azimuth` (`orbit.ts`'s `rotateOffsetDir`, reproduced here
   *  since that module isn't three-independent-importable without the full controller). Tilt
   *  (elevation) is NEVER touched — only azimuth and distance vary across this suite's cases,
   *  exactly the two things `cameraController.ts` actually allows the camera to vary. */
  function buildRealCamera(
    azimuthRad: number,
    distance: number,
    target: THREE.Vector3,
  ): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 16 / 9, 0.1, 100)
    const base = new THREE.Vector3(0, CAMERA_OFFSET.y, CAMERA_OFFSET.z).normalize()
    const offsetDir = base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), azimuthRad)
    camera.position.copy(target).addScaledVector(offsetDir, distance)
    camera.lookAt(target)
    camera.updateMatrixWorld(true)
    camera.updateProjectionMatrix()
    return camera
  }

  /** The sword's own full pommel-to-tip extent, in its OWN local frame (y=0 at the crossing point,
   *  same convention `battleMarkerGeometry.ts`'s parts use) — reconstructed from the real rendered
   *  parts' own `position`/`args`, the exact same reach the hit-proxy suite above reconstructs, not
   *  a re-guessed literal. */
  function swordLocalExtent(sword: BattleMarkerSword): { bottomY: number; topY: number } {
    const bottomY = sword.pommel.position[1] - sword.pommel.args[0]
    const topY = sword.tip.position[1] + sword.tip.args[1] / 2
    return { bottomY, topY }
  }

  /** World-space endpoints (bottom, top) of one sword's full blade extent at spin phase `phi` and
   *  assembly tilt `tiltRad`, offset by the marker's own world position. Composition order matches
   *  `BattleMarkerToken.tsx`'s ACTUAL nested `<group>` render tree exactly — outer Y-spin, then the
   *  assembly X-tilt, then the sword's own Z-splay — never a different (and therefore unfaithful)
   *  order. Each step is a SINGLE-axis rotation, same as the real render tree (never a multi-axis
   *  Euler whose composition order this file would have to get right on paper — see
   *  `battleMarkerGeometry.ts`'s header on the `CardMarker.tsx` H8 trap). */
  function bladeWorldEndpoints(
    sword: BattleMarkerSword,
    phi: number,
    tiltRad: number,
    markerWorldPos: THREE.Vector3,
  ): [THREE.Vector3, THREE.Vector3] {
    const { bottomY, topY } = swordLocalExtent(sword)
    const bottom = new THREE.Vector3(0, bottomY, 0)
    const top = new THREE.Vector3(0, topY, 0)

    const splay = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sword.rotationZ)
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltRad)
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), phi)
    const q = spin.clone().multiply(tilt).multiply(splay)

    bottom.applyQuaternion(q).add(markerWorldPos)
    top.applyQuaternion(q).add(markerWorldPos)
    return [bottom, top]
  }

  /** Projects a world point to NDC via the real camera's own perspective projection matrix
   *  (`THREE.Vector3.project`) — the actual camera transform, not an orthographic approximation. */
  function projectedScreenDelta(
    camera: THREE.PerspectiveCamera,
    from: THREE.Vector3,
    to: THREE.Vector3,
  ): { x: number; y: number } {
    const pFrom = from.clone().project(camera)
    const pTo = to.clone().project(camera)
    return { x: pTo.x - pFrom.x, y: pTo.y - pFrom.y }
  }

  /** The angle (degrees) between the two blades' projected screen-space directions at spin phase
   *  `phi`. 0° means the two blades are perfectly collinear on screen — indistinguishable from a
   *  single line, exactly the reported defect. */
  function projectedIncludedAngleDeg(
    camera: THREE.PerspectiveCamera,
    phi: number,
    tiltRad: number,
    markerWorldPos: THREE.Vector3,
  ): number {
    const [swordA, swordB] = BATTLE_MARKER_SWORDS
    const [aFrom, aTo] = bladeWorldEndpoints(swordA, phi, tiltRad, markerWorldPos)
    const [bFrom, bTo] = bladeWorldEndpoints(swordB, phi, tiltRad, markerWorldPos)
    const dA = projectedScreenDelta(camera, aFrom, aTo)
    const dB = projectedScreenDelta(camera, bFrom, bTo)
    const lenA = Math.hypot(dA.x, dA.y)
    const lenB = Math.hypot(dB.x, dB.y)
    const dot = (dA.x * dB.x + dA.y * dB.y) / (lenA * lenB)
    const clamped = Math.min(1, Math.max(-1, dot))
    return (Math.acos(clamped) * 180) / Math.PI
  }

  /** 48 samples across a full revolution — dense enough that the near-zero collapse the pre-fix
   *  geometry produces (measured, during development of this fix, at spin phase 90°/270° exactly)
   *  cannot hide between samples. */
  const PHI_SAMPLES = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2)

  // A real marker world position (not the origin) — an actual area snappoint at BATTLE_MARKER_Y,
  // the exact tuple `battleMarkerPosition` produces and `BattleAreaMarker.tsx` renders the marker
  // `<group position=...>` at. Exercises the real position math too, not a stand-in. Also used as
  // every camera's look-at TARGET below — "the player is currently looking at this battle," the
  // representative framing this fix is for (a marker far off-center, under the camera's own
  // insetAdjustedTarget/focusOn framing, is always re-centered toward the visible region — see
  // `cameraController.ts`'s `focusOn` — so a directly-targeted camera is the realistic case, not a
  // simplification).
  const realMarkerPos = (() => {
    const area = areaSnappoints(3, PLANET_DISC_RADIUS)[1]!
    const [x, y, z] = battleMarkerPosition(area.local, BATTLE_MARKER_Y)
    return new THREE.Vector3(x, y, z)
  })()

  it('PRE-FIX regression check: with no assembly tilt (tiltRad=0), the projected angle collapses to ~0° twice per revolution — reproduces the reported defect', () => {
    const camera = buildRealCamera(0, CAMERA_DEFAULT_FOCUS_DISTANCE, realMarkerPos)
    const angles = PHI_SAMPLES.map((phi) => projectedIncludedAngleDeg(camera, phi, 0, realMarkerPos))
    const min = Math.min(...angles)
    // Confirms the bug is real and this test technique actually detects it (not a tautology) — the
    // pre-fix geometry collapses to within a hair of 0°.
    expect(min).toBeLessThan(1)
  })

  it('THE FIX: with SWORD_ASSEMBLY_TILT_RAD applied, the projected angle never collapses — stays comfortably above a "reads as an X" threshold for every sampled spin phase, at the default camera distance and azimuth', () => {
    const camera = buildRealCamera(0, CAMERA_DEFAULT_FOCUS_DISTANCE, realMarkerPos)
    for (const phi of PHI_SAMPLES) {
      const angle = projectedIncludedAngleDeg(camera, phi, SWORD_ASSEMBLY_TILT_RAD, realMarkerPos)
      // Measured minimum during development was ~30°; 15° leaves real margin for future retuning
      // while still being far from "collapsed" (a few degrees) or "ambiguous" (well under 10°).
      expect(angle).toBeGreaterThan(15)
    }
  })

  it('THE FIX holds across camera azimuths — the user CAN rotate azimuth (cameraController.ts\'s right-drag), and this fix does not depend on which azimuth is current', () => {
    // The whole configuration (marker spin + camera) is symmetric about world Y: rotating camera
    // azimuth is equivalent to phase-shifting the spin, so the WORST angle over a full spin should
    // be (near-)identical across azimuths, not just individually above the threshold.
    const azimuths = [0, Math.PI / 6, Math.PI / 3, Math.PI / 2, 2.1]
    const minByAzimuth = azimuths.map((azimuth) => {
      const camera = buildRealCamera(azimuth, CAMERA_DEFAULT_FOCUS_DISTANCE, realMarkerPos)
      const angles = PHI_SAMPLES.map((phi) =>
        projectedIncludedAngleDeg(camera, phi, SWORD_ASSEMBLY_TILT_RAD, realMarkerPos),
      )
      return Math.min(...angles)
    })
    for (const min of minByAzimuth) {
      expect(min).toBeGreaterThan(15)
    }
    // Every azimuth's own worst case lands within a tight band of the others (the invariance claim
    // itself, not just "each one individually happens to pass").
    const spread = Math.max(...minByAzimuth) - Math.min(...minByAzimuth)
    expect(spread).toBeLessThan(3)
  })

  it('THE FIX holds across the camera\'s full zoom range (CAMERA_MIN_DISTANCE..CAMERA_MAX_DISTANCE), not just the default focus distance', () => {
    for (const distance of [CAMERA_MIN_DISTANCE, CAMERA_DEFAULT_FOCUS_DISTANCE, CAMERA_MAX_DISTANCE]) {
      const camera = buildRealCamera(0, distance, realMarkerPos)
      const angles = PHI_SAMPLES.map((phi) =>
        projectedIncludedAngleDeg(camera, phi, SWORD_ASSEMBLY_TILT_RAD, realMarkerPos),
      )
      expect(Math.min(...angles)).toBeGreaterThan(15)
    }
  })
})
