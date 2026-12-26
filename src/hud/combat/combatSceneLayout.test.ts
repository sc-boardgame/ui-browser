/**
 * Tests for the combat scene's geometry (Iteration 8 part one, doc 03; doc 08 §5.2's mandate).
 *
 * ## Why this file is shaped the way it is (hazard H5)
 *
 * Iteration 7's plan doc specified a ghost pre-rotation that double-applied a rotation. A negative
 * control measured **192 of 256** cases disagreeing with reality — and *the 64 that agreed were
 * exactly the identity case*, so a fixture that only ever exercised one rotation would have passed
 * while shipping the bug. Doc 03's geometry was in the same position: written against a rough PNG,
 * never rendered. So this suite is built on four rules:
 *
 * 1. **The forward projection below is written INDEPENDENTLY of the module.** It uses the basis by
 *    inspection — azimuth is 0, so `forward = (0, -sin e, -cos e)`, `right = (1, 0, 0)`,
 *    `up = (0, cos e, -sin e)` — where `combatGroundPoint` builds the same basis with the cross
 *    products it ported from `stagingGroundPoint`. The round trip therefore cross-checks two
 *    derivations against each other; it is not the inverse of an inverse, which would pass
 *    tautologically.
 * 2. **Negative controls with counted disagreements.** Four of them (`rowZ` uncentred, `cardColumnX`
 *    per-row, an aspect-blind forward projection, a pan-blind inverse). Each asserts an exact
 *    disagreement count AND identifies the cases that still agree — every time, they are exactly
 *    the degenerate/identity ones, which is the H5 signature.
 * 3. **Non-identity everywhere.** `rowCount` ∈ {0, 1, 2, 3, 5, 8, 12}, supporters ∈ {0, 1, 4} per
 *    side and asymmetric between them, aspect ∈ {0.6, 1.0, 2.4}, `panX` ≠ 0, two distances.
 * 4. **Relationships, not literals.** Doc 07 §8 R1 promises a retune of the seven constants against
 *    a real screenshot after B.5. Almost every assertion here is an ordering, a difference, a
 *    symmetry or a fit — so the retune changes `combatSceneLayout.ts` and nothing here. The three
 *    places a literal is unavoidable (the band-3 window, and the two exact counts that depend on
 *    the fixture's shape) are named constants at the top of their block.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { UNIT_MODEL_SCALE } from '../../scene/map/tokens/unitModels'
import {
  BACKDROP_SETBACK,
  COMBAT_UNIT_HEIGHT_ALLOWANCE,
  CARD_GAP,
  CARD_PITCH,
  CARD_W,
  COMBAT_AIM_Z,
  COMBAT_CAMERA_DISTANCE_BASE,
  COMBAT_CAMERA_DISTANCE_MAX,
  COMBAT_CAMERA_ELEVATION_DEG,
  COMBAT_CAMERA_FOV,
  COMBAT_CAMERA_TARGET_Y,
  COMBAT_DESIGN_ROWS,
  COMBAT_DISTANCE_ROW_BACKOFF,
  COMBAT_PAN_MARGIN,
  COMBAT_SNAP_RADIUS,
  COMBAT_UNIT_SCALE,
  FRONTLINE_X,
  MAX_RENDERED_ROWS,
  MIN_HALF_EXTENT,
  ROW_PITCH,
  SUPPORT_PITCH,
  UNIT_SLOT_HALF,
  UNIT_SLOT_HALF_Z,
  combatCameraDistance,
  combatCameraPosition,
  combatCameraTarget,
  combatGroundPoint,
  combatPanLimit,
  combatSlots,
  nearestSlot,
  rowZ,
  sideSign,
  visibleHalfWidth,
} from './combatSceneLayout'
import type { CombatLayoutInput, CombatSide, CombatSlot } from './combatTypes'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8
const cardColumnX = (supporters: number) =>
  combatSlots({ rowCount: 1, supportCounts: { viewer: [supporters], opponent: [0] } }, ROOMY).cardColumn
    .viewer

// ---------------------------------------------------------------------------------------------
// The INDEPENDENT forward projection — see rule 1 in this file's header
// ---------------------------------------------------------------------------------------------

const ELEVATION = (COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180
const TAN_HALF_FOV = Math.tan((COMBAT_CAMERA_FOV * Math.PI) / 360)

/** The camera, written straight from the four constants — not via `combatCameraPosition`, so a
 *  transcription error in that function is a test failure rather than a shared blind spot. */
function analyticCamera(panX: number, distance: number): [number, number, number] {
  return [
    panX,
    COMBAT_CAMERA_TARGET_Y + distance * Math.sin(ELEVATION),
    COMBAT_AIM_Z + distance * Math.cos(ELEVATION),
  ]
}

/**
 * World → NDC. The basis is written by inspection: azimuth is fixed at 0, so the camera's right
 * vector is exactly `+X`, forward tilts down by the elevation, and up is their completion. No cross
 * products, no normalization — a genuinely separate derivation from the module's ported one.
 */
function projectToNdc(
  p: readonly [number, number, number],
  aspect: number,
  panX: number,
  distance: number,
): { ndcX: number; ndcY: number } {
  const sin = Math.sin(ELEVATION)
  const cos = Math.cos(ELEVATION)
  const c = analyticCamera(panX, distance)
  const dx = p[0] - c[0]
  const dy = p[1] - c[1]
  const dz = p[2] - c[2]
  const depth = dy * -sin + dz * -cos // · forward
  const across = dx // · right
  const upward = dy * cos + dz * -sin // · up
  return {
    ndcX: across / depth / (TAN_HALF_FOV * aspect),
    ndcY: upward / depth / TAN_HALF_FOV,
  }
}

/** NDC → the same 0..1 canvas pair `combatGroundPoint` consumes (y measured downward). */
const ndcToCanvas = (ndc: { ndcX: number; ndcY: number }): [number, number] => [
  (ndc.ndcX + 1) / 2,
  (1 - ndc.ndcY) / 2,
]

// The round-trip grid: 5 x 5 canvas points x 3 aspects x 3 pan offsets x 2 distances = 450 cases.
// Deliberately off-centre and near the edges in both axes; `0.5` is present exactly once per axis
// so the negative controls below can point at the cases it makes degenerate.
const GRID_X = [0.02, 0.25, 0.5, 0.75, 0.98]
const GRID_Y = [0.05, 0.3, 0.5, 0.7, 0.95]
const ASPECTS = [0.6, 1.0, 2.4]
const PANS = [-2.5, 0, 1.75]
const DISTANCES = [COMBAT_CAMERA_DISTANCE_BASE, combatCameraDistance(COMBAT_DESIGN_ROWS + 2)]

interface Case {
  x: number
  y: number
  aspect: number
  panX: number
  distance: number
}

function everyCase(): Case[] {
  const out: Case[] = []
  for (const aspect of ASPECTS) {
    for (const panX of PANS) {
      for (const distance of DISTANCES) {
        for (const x of GRID_X) for (const y of GRID_Y) out.push({ x, y, aspect, panX, distance })
      }
    }
  }
  return out
}

const CASES = everyCase()

// ---------------------------------------------------------------------------------------------

describe('the camera (doc 03 §2)', () => {
  it('derives its position from the constants — never a hand-written vector', () => {
    for (const panX of PANS) {
      for (const distance of DISTANCES) {
        const pos = combatCameraPosition(panX, distance)
        const expected = analyticCamera(panX, distance)
        expect(pos[0]).toBeCloseTo(expected[0], 12)
        expect(pos[1]).toBeCloseTo(expected[1], 12)
        expect(pos[2]).toBeCloseTo(expected[2], 12)
      }
    }
  })

  it('sits above the ground plane and on the camera side of the aim point', () => {
    const pos = combatCameraPosition(0, COMBAT_CAMERA_DISTANCE_BASE)
    expect(pos[1]).toBeGreaterThan(0)
    expect(pos[2]).toBeGreaterThan(COMBAT_AIM_Z)
  })

  it('is exactly `distance` from its target, at every pan and distance', () => {
    for (const panX of PANS) {
      for (const distance of DISTANCES) {
        const c = combatCameraPosition(panX, distance)
        const t = combatCameraTarget(panX)
        expect(Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2])).toBeCloseTo(distance, 10)
      }
    }
  })

  it('aims AT the ground plane it inverts (target y === 0)', () => {
    expect(combatCameraTarget(3.1)[1]).toBe(0)
    expect(COMBAT_CAMERA_TARGET_Y).toBe(0)
  })

  it('pans as a pure lateral dolly: camera and target both shift by panX, direction unchanged', () => {
    const d = COMBAT_CAMERA_DISTANCE_BASE
    const base = combatCameraPosition(0, d)
    const baseDir = combatCameraTarget(0).map((v, i) => v - base[i])
    for (const panX of [-4.5, -1, 2.75]) {
      const moved = combatCameraPosition(panX, d)
      expect(moved[0] - base[0]).toBeCloseTo(panX, 12)
      expect(moved[1]).toBeCloseTo(base[1], 12)
      expect(moved[2]).toBeCloseTo(base[2], 12)
      const dir = combatCameraTarget(panX).map((v, i) => v - moved[i])
      dir.forEach((v, i) => expect(v).toBeCloseTo(baseDir[i], 12))
    }
  })

  it('is TOTAL: non-finite pan/distance degrade instead of producing NaN', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(combatCameraPosition(bad, COMBAT_CAMERA_DISTANCE_BASE).every(Number.isFinite)).toBe(true)
      expect(combatCameraPosition(0, bad).every(Number.isFinite)).toBe(true)
      expect(combatCameraTarget(bad).every(Number.isFinite)).toBe(true)
    }
    expect(combatCameraPosition(0, 0).every(Number.isFinite)).toBe(true)
    expect(combatCameraPosition(0, -5).every(Number.isFinite)).toBe(true)
  })
})

describe('combatCameraDistance (doc 03 §2.3)', () => {
  it('is constant up to the design row count and strictly increasing past it', () => {
    for (let n = 1; n <= COMBAT_DESIGN_ROWS; n++) {
      expect(combatCameraDistance(n)).toBe(COMBAT_CAMERA_DISTANCE_BASE)
    }
    expect(combatCameraDistance(COMBAT_DESIGN_ROWS + 1)).toBeGreaterThan(
      COMBAT_CAMERA_DISTANCE_BASE,
    )
    expect(combatCameraDistance(COMBAT_DESIGN_ROWS + 2)).toBeGreaterThan(
      combatCameraDistance(COMBAT_DESIGN_ROWS + 1),
    )
  })

  it('backs off by exactly ROW_PITCH * COMBAT_DISTANCE_ROW_BACKOFF per extra row', () => {
    const a = combatCameraDistance(COMBAT_DESIGN_ROWS + 1)
    const b = combatCameraDistance(COMBAT_DESIGN_ROWS + 2)
    expect(b - a).toBeCloseTo(ROW_PITCH * COMBAT_DISTANCE_ROW_BACKOFF, 10)
  })

  it('never exceeds the clamp, and is monotone non-decreasing over the whole legal range', () => {
    let previous = 0
    for (let n = 0; n <= MAX_RENDERED_ROWS + 4; n++) {
      const d = combatCameraDistance(n)
      expect(d).toBeLessThanOrEqual(COMBAT_CAMERA_DISTANCE_MAX)
      expect(d).toBeGreaterThanOrEqual(previous)
      previous = d
    }
    expect(combatCameraDistance(1000)).toBe(COMBAT_CAMERA_DISTANCE_MAX)
  })

  it('is TOTAL for zero, negative and non-finite row counts', () => {
    for (const bad of [0, -3, NaN]) {
      const d = combatCameraDistance(bad)
      expect(Number.isFinite(d)).toBe(true)
      expect(d).toBe(COMBAT_CAMERA_DISTANCE_BASE)
    }
    expect(combatCameraDistance(Infinity)).toBe(COMBAT_CAMERA_DISTANCE_BASE)
  })
})

// ---------------------------------------------------------------------------------------------

describe('combatGroundPoint — THE round trip (doc 03 §4)', () => {
  it('survives 450 cases (25 canvas points x 3 aspects x 3 pans x 2 distances) within 1e-6', () => {
    expect(CASES).toHaveLength(450)
    for (const c of CASES) {
      const world = combatGroundPoint(c.x, c.y, c.aspect, c.panX, c.distance)
      expect(world[1]).toBe(0) // it is a GROUND point, by construction
      const [backX, backY] = ndcToCanvas(projectToNdc(world, c.aspect, c.panX, c.distance))
      expect(Math.abs(backX - c.x)).toBeLessThan(1e-6)
      expect(Math.abs(backY - c.y)).toBeLessThan(1e-6)
    }
  })

  it('returns a finite ground point for every case (no NaN reaches a THREE matrix)', () => {
    for (const c of CASES) {
      expect(combatGroundPoint(c.x, c.y, c.aspect, c.panX, c.distance).every(Number.isFinite)).toBe(
        true,
      )
    }
  })

  it('depends on panX by a single additive term and on nothing else', () => {
    for (const c of CASES) {
      const at0 = combatGroundPoint(c.x, c.y, c.aspect, 0, c.distance)
      const atPan = combatGroundPoint(c.x, c.y, c.aspect, c.panX, c.distance)
      expect(atPan[0] - at0[0]).toBeCloseTo(c.panX, 10)
      expect(atPan[2]).toBeCloseTo(at0[2], 10)
    }
  })

  it('maps screen-right to +X (the viewer) and screen-down to +Z (toward the camera)', () => {
    const left = combatGroundPoint(0.2, 0.5, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE)
    const right = combatGroundPoint(0.8, 0.5, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE)
    expect(left[0]).toBeLessThan(0)
    expect(right[0]).toBeGreaterThan(0)
    const top = combatGroundPoint(0.5, 0.2, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE)
    const bottom = combatGroundPoint(0.5, 0.8, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE)
    expect(top[2]).toBeLessThan(bottom[2])
    // ...which is why row 0 (most negative z) is the FAR row, at the top of the screen.
    expect(rowZ(0, 3)).toBeLessThan(rowZ(2, 3))
  })

  it('is TOTAL: a degenerate aspect/distance/point degrades sanely, never to NaN', () => {
    for (const badAspect of [0, -1, NaN, Infinity]) {
      const p = combatGroundPoint(0.3, 0.7, badAspect, 1.5, COMBAT_CAMERA_DISTANCE_BASE)
      expect(p.every(Number.isFinite)).toBe(true)
      expect(p[1]).toBe(0)
    }
    // A distance of 0 would collapse the camera onto its own target and leave no ray at all, so
    // `safeDistance` degrades it (and every non-finite distance) to the design distance instead —
    // the mapping stays usable rather than snapping every drop to one point.
    for (const badDistance of [0, -2, NaN, Infinity]) {
      expect(combatGroundPoint(0.3, 0.7, 16 / 9, 1.5, badDistance)).toEqual(
        combatGroundPoint(0.3, 0.7, 16 / 9, 1.5, COMBAT_CAMERA_DISTANCE_BASE),
      )
    }
    // The pan still lands where it should under a degraded distance.
    expect(combatGroundPoint(0.5, 0.5, 16 / 9, 1.5, 0)[0]).toBeCloseTo(1.5, 9)
    for (const badCoord of [NaN, Infinity]) {
      expect(
        combatGroundPoint(badCoord, 0.5, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE).every(
          Number.isFinite,
        ),
      ).toBe(true)
      expect(
        combatGroundPoint(0.5, badCoord, 16 / 9, 0, COMBAT_CAMERA_DISTANCE_BASE).every(
          Number.isFinite,
        ),
      ).toBe(true)
    }
  })
})

describe('NEGATIVE CONTROL: an aspect-blind forward projection (the exact stagingLayout defect)', () => {
  // `stagingLayout.ts`'s header records the shipped defect this models: a mapping that ignored the
  // canvas aspect produced "a systematic offset that grew toward the edges". If the suite above
  // could not tell the two apart, it would not have caught that defect either.
  const EXPECTED_DISAGREEMENTS = 240

  function aspectBlindNdcX(
    p: readonly [number, number, number],
    panX: number,
    distance: number,
  ): number {
    const c = analyticCamera(panX, distance)
    const depth = (p[1] - c[1]) * -Math.sin(ELEVATION) + (p[2] - c[2]) * -Math.cos(ELEVATION)
    return (p[0] - c[0]) / depth / TAN_HALF_FOV // <- the missing `* aspect`
  }

  it(`disagrees with the real projection on ${EXPECTED_DISAGREEMENTS} of ${CASES.length} cases`, () => {
    let disagreed = 0
    const agreedOn: Case[] = []
    for (const c of CASES) {
      const world = combatGroundPoint(c.x, c.y, c.aspect, c.panX, c.distance)
      const real = projectToNdc(world, c.aspect, c.panX, c.distance).ndcX
      const blind = aspectBlindNdcX(world, c.panX, c.distance)
      if (Math.abs(real - blind) > 1e-9) disagreed++
      else agreedOn.push(c)
    }
    expect(disagreed).toBe(EXPECTED_DISAGREEMENTS)
    // ...and, exactly as in Iteration 7, every case that still AGREES is a degenerate one:
    // a square canvas (aspect 1 — the identity) or a point dead-centre horizontally.
    expect(agreedOn).toHaveLength(CASES.length - EXPECTED_DISAGREEMENTS)
    for (const c of agreedOn) expect(c.aspect === 1 || c.x === 0.5).toBe(true)
  })
})

describe('NEGATIVE CONTROL: a pan-blind inverse projection', () => {
  const EXPECTED_DISAGREEMENTS = 300

  it(`disagrees on ${EXPECTED_DISAGREEMENTS} of ${CASES.length} cases — all of them the panX !== 0 ones`, () => {
    let disagreed = 0
    const agreedOn: Case[] = []
    for (const c of CASES) {
      const real = combatGroundPoint(c.x, c.y, c.aspect, c.panX, c.distance)
      const blind = combatGroundPoint(c.x, c.y, c.aspect, 0, c.distance) // <- forgot the pan
      if (Math.abs(real[0] - blind[0]) > 1e-9) disagreed++
      else agreedOn.push(c)
    }
    expect(disagreed).toBe(EXPECTED_DISAGREEMENTS)
    for (const c of agreedOn) expect(c.panX).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------

describe('rowZ (doc 03 §3.2)', () => {
  const ROW_COUNTS = [1, 2, 3, 5, 8]

  it('centres every battle about z = 0, whatever the row count', () => {
    for (const n of ROW_COUNTS) {
      let sum = 0
      for (let r = 0; r < n; r++) sum += rowZ(r, n)
      expect(sum).toBeCloseTo(0, 10)
      expect(rowZ(0, n) + rowZ(n - 1, n)).toBeCloseTo(0, 10)
    }
  })

  it('spaces adjacent rows by exactly ROW_PITCH, far row first', () => {
    for (const n of ROW_COUNTS) {
      for (let r = 1; r < n; r++) {
        expect(rowZ(r, n) - rowZ(r - 1, n)).toBeCloseTo(ROW_PITCH, 10)
      }
      expect(rowZ(0, n)).toBeLessThanOrEqual(rowZ(n - 1, n))
    }
  })

  it('NEGATIVE CONTROL: dropping the (rowCount - 1) / 2 centring disagrees on 18 of 19 cases', () => {
    // Doc 08 §5.2 names this exact wrong formula. The ONE case it still gets right is
    // rowCount === 1 — the identity case, precisely the H5 signature from Iteration 7.
    let disagreed = 0
    let total = 0
    const agreedOn: Array<{ row: number; rowCount: number }> = []
    for (const n of ROW_COUNTS) {
      for (let r = 0; r < n; r++) {
        total++
        const wrong = r * ROW_PITCH // <- no centring
        if (Math.abs(rowZ(r, n) - wrong) > 1e-12) disagreed++
        else agreedOn.push({ row: r, rowCount: n })
      }
    }
    expect(total).toBe(19)
    expect(disagreed).toBe(18)
    expect(agreedOn).toEqual([{ row: 0, rowCount: 1 }])
  })
})

describe('cardColumnX (doc 03 §3.3)', () => {
  it('steps outward by exactly SUPPORT_PITCH per additional supporter', () => {
    for (let m = 0; m < 6; m++) {
      expect(cardColumnX(m + 1) - cardColumnX(m)).toBeCloseTo(SUPPORT_PITCH, 10)
    }
  })

  it('leaves a whole SUPPORT_PITCH of clearance even with zero supporters (doc 03 §3.4)', () => {
    expect(cardColumnX(0) - FRONTLINE_X).toBeGreaterThanOrEqual(SUPPORT_PITCH)
    expect(cardColumnX(0)).toBeCloseTo(FRONTLINE_X + SUPPORT_PITCH + CARD_GAP, 10)
  })

  it('always sits beyond the outermost supporter, by CARD_GAP', () => {
    for (const m of [0, 1, 4, 9]) {
      const outermostSupport = m === 0 ? FRONTLINE_X : FRONTLINE_X + SUPPORT_PITCH * m
      expect(cardColumnX(m)).toBeGreaterThan(outermostSupport)
      if (m > 0) expect(cardColumnX(m) - outermostSupport).toBeCloseTo(SUPPORT_PITCH + CARD_GAP, 10)
    }
  })

  it('is TOTAL for negative and non-finite supporter counts', () => {
    expect(cardColumnX(-3)).toBe(cardColumnX(0))
    expect(cardColumnX(NaN)).toBe(cardColumnX(0))
  })
})

// ---------------------------------------------------------------------------------------------

function layout(rowCount: number, viewer: number[], opponent: number[]): CombatLayoutInput {
  return { rowCount, supportCounts: { viewer, opponent } }
}

const of = (slots: CombatSlot[], side: CombatSide, kind: CombatSlot['kind']): CombatSlot[] =>
  slots.filter((s) => s.side === side && s.kind === kind)

describe('combatSlots (doc 03 §3)', () => {
  it('emits front line + supporters + two cards per side per row, for an asymmetric battle', () => {
    // 3 rows; viewer 0/2/4 supporters, opponent 1/1/1 — nothing symmetric, nothing constant.
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY)
    expect(t.rowCount).toBe(3)
    expect(of(t.slots, 'viewer', 'frontline')).toHaveLength(3)
    expect(of(t.slots, 'opponent', 'frontline')).toHaveLength(3)
    expect(of(t.slots, 'viewer', 'support')).toHaveLength(6) // 0 + 2 + 4
    expect(of(t.slots, 'opponent', 'support')).toHaveLength(3) // 1 + 1 + 1
    expect(of(t.slots, 'viewer', 'standardCard')).toHaveLength(3)
    expect(of(t.slots, 'viewer', 'reinforcementCard')).toHaveLength(3)
    expect(t.slots).toHaveLength(3 * 2 * 3 + 9) // 3 singletons per side per row, + 9 supporters
  })

  it('gives every slot a unique, documented id and a ground-plane position', () => {
    const t = combatSlots(layout(2, [1, 3], [4, 0]), ROOMY)
    expect(new Set(t.slots.map((s) => s.id)).size).toBe(t.slots.length)
    expect(t.slots.find((s) => s.id === 'sk1-viewer-support-0')).toBeDefined()
    expect(t.slots.find((s) => s.id === 'sk0-opponent-frontline')).toBeDefined()
    expect(t.slots.find((s) => s.id === 'sk1-opponent-reinforcementCard')).toBeDefined()
    for (const s of t.slots) {
      expect(s.position[1]).toBe(0)
      expect(s.position.every(Number.isFinite)).toBe(true)
      expect(s.half.every((h) => h > 0)).toBe(true)
      expect(s.index).toBe(s.kind === 'support' ? s.index : 0)
    }
  })

  it('puts the viewer at +X and the opponent at -X, always (README D3)', () => {
    expect(sideSign('viewer')).toBe(1)
    expect(sideSign('opponent')).toBe(-1)
    for (const t of [combatSlots(layout(1, [4], [0]), ROOMY), combatSlots(layout(5, [0, 1, 2, 3, 4], [2, 2, 2, 2, 2]), ROOMY)]) {
      for (const s of t.slots) {
        if (s.side === 'viewer') expect(s.position[0]).toBeGreaterThan(0)
        else expect(s.position[0]).toBeLessThan(0)
      }
    }
  })

  it('mirrors the two sides exactly when the battle is symmetric', () => {
    const t = combatSlots(layout(3, [2, 2, 2], [2, 2, 2]), ROOMY)
    for (const v of t.slots.filter((s) => s.side === 'viewer')) {
      const o = t.slots.find(
        (s) => s.side === 'opponent' && s.row === v.row && s.kind === v.kind && s.index === v.index,
      )
      expect(o).toBeDefined()
      expect(o?.position[0]).toBeCloseTo(-v.position[0], 12)
      expect(o?.position[2]).toBeCloseTo(v.position[2], 12)
    }
  })

  it('places supporters outward from the front line, one SUPPORT_PITCH apart', () => {
    const t = combatSlots(layout(1, [4], [0]), ROOMY)
    const supports = of(t.slots, 'viewer', 'support').sort((a, b) => a.index - b.index)
    const front = of(t.slots, 'viewer', 'frontline')[0]
    expect(supports[0].position[0] - front.position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
    for (let k = 1; k < supports.length; k++) {
      expect(supports[k].position[0] - supports[k - 1].position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
    }
  })

  it('puts the reinforcement card exactly CARD_PITCH outboard of the standard card', () => {
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY)
    for (const side of ['viewer', 'opponent'] as const) {
      for (let row = 0; row < 3; row++) {
        const std = t.slots.find((s) => s.row === row && s.side === side && s.kind === 'standardCard')
        const rei = t.slots.find(
          (s) => s.row === row && s.side === side && s.kind === 'reinforcementCard',
        )
        expect(Math.abs(rei?.position[0] ?? 0) - Math.abs(std?.position[0] ?? 0)).toBeCloseTo(
          CARD_PITCH,
          10,
        )
      }
    }
  })

  it('aligns the card columns across rows, from a BATTLE-WIDE max (doc 03 §3.3)', () => {
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY)
    for (const side of ['viewer', 'opponent'] as const) {
      const xs = of(t.slots, side, 'standardCard').map((s) => s.position[0])
      expect(new Set(xs.map((x) => x.toFixed(9))).size).toBe(1)
    }
    // The viewer's widest row has 4 supporters, so EVERY viewer row's cards sit at cardColumnX(4).
    expect(of(t.slots, 'viewer', 'standardCard')[0].position[0]).toBeCloseTo(cardColumnX(4), 10)
  })

  it('keeps the max PER SIDE, not globally — a light side is not padded for a heavy one', () => {
    const t = combatSlots(layout(2, [4, 4], [0, 0]), ROOMY)
    const viewerCard = of(t.slots, 'viewer', 'standardCard')[0].position[0]
    const opponentCard = of(t.slots, 'opponent', 'standardCard')[0].position[0]
    expect(viewerCard).toBeCloseTo(cardColumnX(4), 10)
    expect(Math.abs(opponentCard)).toBeCloseTo(cardColumnX(0), 10)
    expect(Math.abs(opponentCard)).toBeLessThan(viewerCard)
  })

  it('NEGATIVE CONTROL: a PER-ROW card column disagrees on 4 of the 12 card slots', () => {
    // Doc 08 §5.2 names this exact wrong formula. The fixture is asymmetric on purpose: the
    // opponent's rows all have the same supporter count, so its 6 card slots agree — and the
    // viewer's widest row agrees too. Those 8 agreements are the identity cases; if the count came
    // back 0, this test (and the alignment test above) would be proving nothing.
    const EXPECTED_DISAGREEMENTS = 4
    const input = layout(3, [0, 2, 4], [1, 1, 1])
    const t = combatSlots(input, ROOMY)
    const cards = t.slots.filter(
      (s) => s.kind === 'standardCard' || s.kind === 'reinforcementCard',
    )
    expect(cards).toHaveLength(12)

    let disagreed = 0
    const agreedOn: CombatSlot[] = []
    for (const s of cards) {
      const perRowMax = input.supportCounts[s.side][s.row]
      const wrongStandard = cardColumnX(perRowMax) // <- per row, not battle-wide
      const wrong = s.kind === 'standardCard' ? wrongStandard : wrongStandard + CARD_PITCH
      if (Math.abs(Math.abs(s.position[0]) - wrong) > 1e-9) disagreed++
      else agreedOn.push(s)
    }
    expect(disagreed).toBe(EXPECTED_DISAGREEMENTS)
    expect(agreedOn.every((s) => s.side === 'opponent' || s.row === 2)).toBe(true)
  })

  it('a card slot\'s footprint is LANDSCAPE — wider across X than deep across Z — matching the rotated render (post-G.2 live-review fix)', () => {
    // The maintainer found this live: "the card slots for friendly combat cards are still vertical."
    // A placed card is rotated ±90° in-plane (item 3, doc 10 §2.3), so its WORLD footprint must be
    // landscape too, or the drop hit test / highlight ring / click target all disagree with what's
    // actually drawn. `CARD_ASPECT` > 1 (a portrait card is taller than wide), so a card slot's own
    // `half[0]` (X) must exceed `half[1]` (Z).
    //
    // > **UPDATED (THIRD PASS).** A unit slot is ALSO anisotropic now, wider across X than deep
    // > across Z — for a different reason than a card's (`COMBAT_UNIT_FACING`'s render rotation, not
    // > an in-plane spin), but the same shape.
    const t = combatSlots(layout(1, [0], [0]), ROOMY)
    for (const s of t.slots) {
      if (s.kind === 'standardCard' || s.kind === 'reinforcementCard') {
        expect(s.half[0]).toBeGreaterThan(s.half[1])
        expect(s.half[0]).toBeCloseTo((CARD_W * CARD_ASPECT) / 2, 10)
        expect(s.half[1]).toBeCloseTo(CARD_W / 2, 10)
      } else {
        // Unit slots (frontline/support): X is `UNIT_SLOT_HALF`, Z is `UNIT_SLOT_HALF_Z` — the
        // THIRD PASS's measured, anisotropic footprint (see `UNIT_SLOT_HALF_Z`'s own comment).
        expect(s.half[0]).toBeGreaterThan(s.half[1])
        expect(s.half[0]).toBeCloseTo(UNIT_SLOT_HALF, 10)
        expect(s.half[1]).toBeCloseTo(UNIT_SLOT_HALF_Z, 10)
      }
    }
  })

  it('halfExtentX reaches the outer edge of the outermost card (doc 03 §5.1)', () => {
    for (const input of [
      layout(3, [0, 2, 4], [1, 1, 1]),
      layout(1, [0], [0]),
      layout(5, [1, 1, 1, 1, 1], [0, 4, 0, 0, 0]),
    ]) {
      const t = combatSlots(input, ROOMY)
      const outermost = Math.max(...t.slots.map((s) => Math.abs(s.position[0]) + s.half[0]))
      expect(t.halfExtentX).toBeCloseTo(outermost, 10)
      // ...and the outermost thing IS a card, never a unit — which is what makes the ground plane
      // and the pan bound derivable from one number.
      const widest = t.slots.filter((s) => Math.abs(Math.abs(s.position[0]) + s.half[0] - outermost) < 1e-9)
      expect(widest.every((s) => s.kind === 'reinforcementCard')).toBe(true)
    }
  })

  it('grows halfExtentX monotonically with the widest row', () => {
    let previous = 0
    for (const m of [0, 1, 2, 4, 7]) {
      const t = combatSlots(layout(2, [m, 0], [0, 0]), ROOMY)
      expect(t.halfExtentX).toBeGreaterThan(previous)
      previous = t.halfExtentX
    }
  })

  it('emits slots in a deterministic order (nearestSlot ties are defined against it)', () => {
    const a = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY).slots.map((s) => s.id)
    const b = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY).slots.map((s) => s.id)
    expect(a).toEqual(b)
    expect(a.slice(0, 5)).toEqual([
      'sk0-opponent-frontline',
      'sk0-opponent-support-0',
      'sk0-opponent-standardCard',
      'sk0-opponent-reinforcementCard',
      'sk0-viewer-frontline',
    ])
  })
})

describe('combatSlots — the three degenerate inputs (doc 03 §3.4)', () => {
  it('DEGENERATE 1: rowCount === 0 returns an empty table with MIN_HALF_EXTENT, never NaN', () => {
    const t = combatSlots(layout(0, [], []), ROOMY)
    expect(t).toMatchObject({ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT })
    expect(t.distance).toBe(combatCameraDistance(0))
    expect(Number.isFinite(t.halfExtentX)).toBe(true)
    // Reachable (doc 01 §4's empty-side case), so it must also produce a sane camera and pan.
    expect(Number.isFinite(combatCameraDistance(t.rowCount))).toBe(true)
    expect(combatPanLimit(t.halfExtentX, 16 / 9, combatCameraDistance(0))).toBe(0)
  })

  it('DEGENERATE 2: rows beyond MAX_RENDERED_ROWS are dropped AND logged, never silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const t = combatSlots(layout(12, Array(12).fill(1), Array(12).fill(1)), ROOMY)
      expect(t.rowCount).toBe(MAX_RENDERED_ROWS)
      expect(Math.max(...t.slots.map((s) => s.row))).toBe(MAX_RENDERED_ROWS - 1)
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0][0])).toContain('12')
    } finally {
      warn.mockRestore()
    }
  })

  it('DEGENERATE 2b: a battle at exactly the cap does not warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(combatSlots(layout(MAX_RENDERED_ROWS, [], []), ROOMY).rowCount).toBe(MAX_RENDERED_ROWS)
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('DEGENERATE 2c: a dropped row cannot widen the visible card columns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const rendered = Array(MAX_RENDERED_ROWS).fill(0)
      const t = combatSlots(layout(12, [...rendered, 9, 9, 9, 9], Array(12).fill(0)), ROOMY)
      expect(of(t.slots, 'viewer', 'standardCard')[0].position[0]).toBeCloseTo(cardColumnX(0), 10)
    } finally {
      warn.mockRestore()
    }
  })

  it('DEGENERATE 3: a side with 0 supporters still gets a readable support band', () => {
    const t = combatSlots(layout(2, [0, 0], [3, 3]), ROOMY)
    expect(of(t.slots, 'viewer', 'support')).toHaveLength(0)
    const card = Math.abs(of(t.slots, 'viewer', 'standardCard')[0].position[0])
    const front = Math.abs(of(t.slots, 'viewer', 'frontline')[0].position[0])
    expect(card - front).toBeGreaterThanOrEqual(SUPPORT_PITCH)
    // ...and both card slots still exist, because an EMPTY card slot renders an outline (doc 03 §6.3)
    expect(of(t.slots, 'viewer', 'standardCard')).toHaveLength(2)
    expect(of(t.slots, 'viewer', 'reinforcementCard')).toHaveLength(2)
  })

  it('is TOTAL for ragged, negative and non-finite fixture input', () => {
    for (const input of [
      layout(3, [], []), // shorter than rowCount
      layout(3, [1], [2, 2]), // ragged
      layout(-2, [1], [1]),
      layout(NaN, [1], [1]),
      layout(2, [-4, 1.7], [NaN, 2]),
      { rowCount: 2, supportCounts: {} as Record<CombatSide, number[]> },
    ]) {
      const t = combatSlots(input, ROOMY)
      expect(Number.isFinite(t.halfExtentX)).toBe(true)
      expect(t.rowCount).toBeGreaterThanOrEqual(0)
      for (const s of t.slots) expect(s.position.every(Number.isFinite)).toBe(true)
    }
    expect(combatSlots(layout(2, [-4, 1.7], [NaN, 2]), ROOMY).slots.filter((s) => s.kind === 'support')).toHaveLength(3)
  })
})

// ---------------------------------------------------------------------------------------------

describe('geometry invariants that must survive the post-B.5 retune (doc 07 §8 R1)', () => {
  it('every tuning constant is positive and finite', () => {
    for (const v of [
      ROW_PITCH, FRONTLINE_X, SUPPORT_PITCH, CARD_GAP, CARD_PITCH, CARD_W, UNIT_SLOT_HALF,
      UNIT_SLOT_HALF_Z, BACKDROP_SETBACK, COMBAT_PAN_MARGIN, COMBAT_UNIT_SCALE, MIN_HALF_EXTENT,
      COMBAT_SNAP_RADIUS,
    ]) {
      expect(Number.isFinite(v)).toBe(true)
      expect(v).toBeGreaterThan(0)
    }
  })

  it('a card lying flat does not bleed into the neighbouring row', () => {
    // This is what forced CARD_W and ROW_PITCH to move together; doc 03's 0.45 / 0.95 left 0.03.
    //
    // > **NOTE (post-G.2 live-review fix, item 3's rotation).** This bound is now CONSERVATIVE, not
    // > tight: since a placed card lies landscape, its real Z depth is `CARD_W` (0.6), not
    // > `CARD_W * CARD_ASPECT` (0.926) — row clearance actually IMPROVED once the card was rotated.
    // > The stricter (portrait) bound is kept here rather than loosened, because this axis is the
    // > vertical/depth fit H7 freezes this wave — `ROW_PITCH` does not move as a side effect of the
    // > X/Z footprint fix, and this assertion still holds (0.926 < 1.05), just with more headroom
    // > than it states.
    expect(CARD_W * CARD_ASPECT).toBeLessThan(ROW_PITCH)
  })

  it('the two card columns do not overlap each other', () => {
    // > **CORRECTED (post-G.2 live-review fix).** A placed card's real X-width is
    // > `CARD_W * CARD_ASPECT` (landscape, item 3's rotation) — `CARD_W` alone was the pre-rotation
    // > width and no longer bounds what actually sits between two adjacent card columns. Checked, not
    // > grown: 0.96 - 0.9256 = 0.0344, thin but positive (see `CARD_PITCH`'s own comment for the full
    // > arithmetic and why it was kept rather than widened).
    expect(CARD_W * CARD_ASPECT).toBeLessThan(CARD_PITCH)
  })

  it('two adjacent unit footprints do not overlap, and the front line clears the dividing line', () => {
    // X axis (`UNIT_SLOT_HALF`) — the axis `SUPPORT_PITCH`/`FRONTLINE_X` actually govern.
    expect(2 * UNIT_SLOT_HALF).toBeLessThan(SUPPORT_PITCH)
    expect(UNIT_SLOT_HALF).toBeLessThan(FRONTLINE_X)
  })

  it('a unit footprint is anisotropic, and its Z half stays under its X half (THIRD PASS)', () => {
    // Not a style choice: `COMBAT_UNIT_FACING`'s render rotation makes X and Z measure two different
    // things about a model (see `UNIT_SLOT_HALF_Z`'s own comment), and the measured worst case on
    // each axis genuinely differs (ultralisk 0.496 on X, battlecruiser 0.340 on Z) — this is not
    // required to hold for every future model, but recording it catches an accidental swap of the
    // two constants, which would silently reintroduce this task's own defect.
    expect(UNIT_SLOT_HALF_Z).toBeLessThan(UNIT_SLOT_HALF)
    // ...and two adjacent ROWS (Z axis) never overlap either, with more margin than X ever had.
    expect(2 * UNIT_SLOT_HALF_Z).toBeLessThan(ROW_PITCH)
  })

  it('the snap radius covers the gap between rows without a dead zone', () => {
    expect(COMBAT_SNAP_RADIUS).toBeGreaterThanOrEqual(ROW_PITCH / 2)
    expect(COMBAT_SNAP_RADIUS).toBeLessThan(ROW_PITCH)
  })

  it('MIN_HALF_EXTENT is at least as wide as the smallest real battle', () => {
    expect(MIN_HALF_EXTENT).toBeCloseTo(combatSlots(layout(1, [0], [0]), ROOMY).halfExtentX, 10)
  })
})

// ---------------------------------------------------------------------------------------------

/**
 * THIRD PASS — the live-defect fix (a Siege Tank support clipping a Marine front-liner,
 * `/tmp/verify10-shots/58-row0-crop.png`). This file's header explains the method: every `.obj`
 * under `public/assets/models/units/` is parsed directly for its raw bounding box (no renderer, no
 * `three` import — the same technique `unitModels.test.ts` and `CombatUnitSlots.tsx`'s
 * `COMBAT_UNIT_FACING` derivation already use), scaled the same way `useUnitModel.ts` scales it
 * (uniform, to `UNIT_MODEL_HEIGHT`, times `UNIT_MODEL_SCALE`), and then the render's own ±90°
 * `COMBAT_UNIT_FACING` rotation is applied — which SWAPS a model's local X/Z extents into world Z/X.
 * `scv`/`probe`/`drone` (workers) are excluded: they have no `UnitId` in the rules engine
 * (`WorkerPool.java` is a bare integer count) and can never occupy a combat slot, and their `.obj`
 * files are 64-vertex flat placeholder discs that would corrupt the measurement rather than just
 * being conservative.
 *
 * This is INDEPENDENT of `combatSceneLayout.ts`'s own constants — it re-derives the worst case from
 * the asset files themselves, so a future model addition or a `UNIT_MODEL_SCALE` bump that produces a
 * bigger real footprint fails THIS suite and names the two constants to retune, rather than silently
 * reintroducing the clip a screenshot would eventually catch again.
 */
describe('THIRD PASS: the measured unit footprint (live-defect fix)', () => {
  const __dirname = dirname(fileURLToPath(import.meta.url))
  const UNITS_DIR = resolve(__dirname, '..', '..', '..', 'public', 'assets', 'models', 'units')
  const WORKERS = new Set(['scv', 'probe', 'drone'])

  interface Measured {
    id: string
    /** World-X half-extent, POST the ±90° `COMBAT_UNIT_FACING` rotation (from the model's raw
     *  local-Z depth — the rotation swaps X and Z). */
    worldXHalf: number
    /** World-Z half-extent, POST rotation (from the model's raw local-X width). */
    worldZHalf: number
  }

  function measureAll(): Measured[] {
    const files = readdirSync(UNITS_DIR).filter((f) => f.endsWith('.obj'))
    const out: Measured[] = []
    for (const file of files) {
      const id = file.replace(/\.obj$/, '')
      if (WORKERS.has(id)) continue // never a combat occupant — see this block's header
      const text = readFileSync(resolve(UNITS_DIR, file), 'utf8')
      let minX = Infinity, minY = Infinity, minZ = Infinity
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
      for (const line of text.split('\n')) {
        if (!line.startsWith('v ')) continue
        const [, xs, ys, zs] = line.trim().split(/\s+/)
        const x = Number(xs), y = Number(ys), z = Number(zs)
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
      const rawW = maxX - minX
      const rawH = maxY - minY
      const rawD = maxZ - minZ
      const cs = (UNIT_MODEL_HEIGHT / rawH) * (UNIT_MODEL_SCALE[id] ?? 1) * COMBAT_UNIT_SCALE
      // The facing rotation swaps local X <-> world Z (see this block's header): world-X comes from
      // raw depth, world-Z comes from raw width.
      out.push({ id, worldXHalf: (rawD * cs) / 2, worldZHalf: (rawW * cs) / 2 })
    }
    return out
  }

  const MEASURED = measureAll()

  it('measured every non-worker combat-eligible model (33 of the 36 registered)', () => {
    // 32/35 → 33/36: the Archon fix registered `archon`, which is combat-eligible and so is
    // measured here. The two worst-case rows below are the ones that matter and both still hold
    // unchanged (ultralisk in X, battlecruiser in Z) — i.e. this guard did its job: a new model
    // landed and it was checked against the slot bounds rather than assumed to fit.
    expect(MEASURED).toHaveLength(33)
    expect(MEASURED.some((m) => m.id === 'ultralisk')).toBe(true)
    expect(MEASURED.some((m) => m.id === 'battlecruiser')).toBe(true)
  })

  it('UNIT_SLOT_HALF (X) covers the real worst case, measured off the assets, not typed in', () => {
    const worstX = Math.max(...MEASURED.map((m) => m.worldXHalf))
    const worstId = MEASURED.find((m) => m.worldXHalf === worstX)?.id
    // The regression this catches: a bigger model landing in `unitModels.ts` (or a bigger
    // `UNIT_MODEL_SCALE` entry) that `UNIT_SLOT_HALF` no longer covers.
    expect(UNIT_SLOT_HALF).toBeGreaterThan(worstX)
    expect(worstId).toBe('ultralisk')
    expect(worstX).toBeCloseTo(0.496, 2)
  })

  it('UNIT_SLOT_HALF_Z (Z) covers the real worst case, measured off the assets, not typed in', () => {
    const worstZ = Math.max(...MEASURED.map((m) => m.worldZHalf))
    const worstId = MEASURED.find((m) => m.worldZHalf === worstZ)?.id
    expect(UNIT_SLOT_HALF_Z).toBeGreaterThan(worstZ)
    expect(worstId).toBe('battlecruiser')
    expect(worstZ).toBeCloseTo(0.34, 2)
  })

  it('no two occupied slots\' footprints overlap — realistic worst case: the biggest measured model in EVERY slot, at MAX_RENDERED_ROWS', () => {
    // "Realistic worst case" per the task: largest model in every slot, maximum row count. The slot
    // TABLE doesn't know unit identity (`combatSlots`'s own header), so it already assigns every
    // unit slot the same conservative `[UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z]` footprint — this test
    // proves THAT footprint, sized off the real measurement above, produces zero overlaps even when
    // every single slot is imagined to hold the biggest model that exists (ultralisk on X,
    // battlecruiser on Z; `UNIT_SLOT_HALF`/`_Z` already bound both simultaneously since the table
    // uses one pair of constants for every slot).
    //
    // 5 supporters a side, asymmetric, at the hard cap — the widest, deepest legal battle.
    const rowCount = MAX_RENDERED_ROWS
    const viewerCounts = Array.from({ length: rowCount }, (_, i) => (i % 5) + 1) // 1..5, varying
    const opponentCounts = Array.from({ length: rowCount }, (_, i) => 5 - (i % 5)) // 5..1, varying
    const t = combatSlots({ rowCount, supportCounts: { viewer: viewerCounts, opponent: opponentCounts } }, ROOMY)
    const unitSlots = t.slots.filter((s) => s.kind === 'frontline' || s.kind === 'support')
    expect(unitSlots.length).toBeGreaterThan(20) // sanity: the fixture actually exercises many slots

    const overlaps: Array<[string, string]> = []
    for (let i = 0; i < unitSlots.length; i++) {
      for (let j = i + 1; j < unitSlots.length; j++) {
        const a = unitSlots[i]!
        const b = unitSlots[j]!
        const dx = Math.abs(a.position[0] - b.position[0])
        const dz = Math.abs(a.position[2] - b.position[2])
        const overlapsX = dx < a.half[0] + b.half[0]
        const overlapsZ = dz < a.half[1] + b.half[1]
        if (overlapsX && overlapsZ) overlaps.push([a.id, b.id])
      }
    }
    expect(overlaps).toEqual([])
  })

  it('no two occupied slots\' footprints overlap — every row FULLY loaded on both sides (the densest legal shape)', () => {
    // A second worst case, orthogonal to the first: not the widest single row, but every row at once
    // carrying a large, equal supporter count on both sides (the front lines of every row are also
    // then at their closest to the dividing line simultaneously).
    const rowCount = MAX_RENDERED_ROWS
    const counts = Array(rowCount).fill(6)
    const t = combatSlots({ rowCount, supportCounts: { viewer: counts, opponent: counts } }, ROOMY)
    const unitSlots = t.slots.filter((s) => s.kind === 'frontline' || s.kind === 'support')

    for (let i = 0; i < unitSlots.length; i++) {
      for (let j = i + 1; j < unitSlots.length; j++) {
        const a = unitSlots[i]!
        const b = unitSlots[j]!
        const dx = Math.abs(a.position[0] - b.position[0])
        const dz = Math.abs(a.position[2] - b.position[2])
        const overlapsX = dx < a.half[0] + b.half[0]
        const overlapsZ = dz < a.half[1] + b.half[1]
        expect(overlapsX && overlapsZ).toBe(false)
      }
    }
  })

  /**
   * FOURTH PASS (coordinator review). The X-axis half of the "widening must not push units outside
   * the visible frame" requirement — the Z half was already covered by `UNIT_SLOT_HALF_Z` staying
   * under the card's own Z reach (asserted above and in the camera-fit block below). This is X:
   * `SUPPORT_PITCH`/`UNIT_SLOT_HALF` more than doubled, and nothing upstream proved a widened UNIT
   * (as opposed to a widened CARD) can't end up the thing sticking out past the frame at full pan.
   *
   * The argument: a CARD is always further out on X than any unit, by construction, at every
   * supporter count — `sideHalfExtentX`'s trailing card term exceeds the outermost unit's own reach
   * by a fixed, `m`-independent amount (both the card term and the unit term grow by exactly one
   * `SUPPORT_PITCH` per extra supporter). `halfExtentX` — and so `combatPanLimit`'s "a full pan
   * brings the outermost card inside the frame" guarantee, already proved above — is therefore always
   * set by a card. These tests make that a direct assertion on the UNIT position, not an inference.
   */
  it('a card is always further out on X than the outermost unit, by a fixed margin, at every supporter count', () => {
    // The algebraic claim from this file's header (FOURTH PASS): the gap is CONSTANT in m.
    const gaps = [0, 1, 2, 4, 7, 12].map((m) => {
      const cardEdge = cardColumnX(m) + CARD_PITCH + (CARD_W * CARD_ASPECT) / 2
      const outermostSupportEdge = FRONTLINE_X + SUPPORT_PITCH * m + UNIT_SLOT_HALF
      return cardEdge - outermostSupportEdge
    })
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(2) // comfortably positive at every m — not a near thing
      expect(gap).toBeCloseTo(gaps[0]!, 9) // and genuinely constant, not just "still positive"
    }
  })

  it('the outermost UNIT (not just the outermost card) stays inside the frame at full pan, worst case', () => {
    // Worst case per the brief: MAX_RENDERED_ROWS, a large supporter count on the widest row, both
    // sides asymmetric (the side that actually sets halfExtentX must be the one whose outermost UNIT
    // this test checks).
    const rowCount = MAX_RENDERED_ROWS
    const m = 7
    const t = combatSlots({
      rowCount,
      supportCounts: { viewer: Array(rowCount).fill(m), opponent: Array(rowCount).fill(0) },
    }, ROOMY)
    const distance = combatCameraDistance(rowCount)
    for (const aspect of [0.6, 1.0, 16 / 9, 2.4]) {
      const limit = combatPanLimit(t.halfExtentX, aspect, distance)
      const visible = visibleHalfWidth(aspect, distance)
      const outermostUnit = Math.max(
        ...t.slots
          .filter((s) => s.kind === 'frontline' || s.kind === 'support')
          .map((s) => Math.abs(s.position[0]) + s.half[0]),
      )
      // Panned fully toward the viewer's (wider) side, the outermost unit's edge sits inside the
      // visible half-width — the same claim the existing card test makes, now on the unit itself.
      expect(outermostUnit - limit).toBeLessThan(visible)
    }
  })

  it('the outermost unit never crosses into the card-slot band, at every supporter count', () => {
    // "Into the card-slot band" means past where the standard card's own inner (support-facing) edge
    // sits — checked directly, not inferred from the constant margin above.
    for (const m of [0, 1, 2, 5, 10]) {
      const outermostSupportEdge = FRONTLINE_X + SUPPORT_PITCH * m + UNIT_SLOT_HALF
      const standardCardInnerEdge = cardColumnX(m) - (CARD_W * CARD_ASPECT) / 2
      expect(outermostSupportEdge).toBeLessThan(standardCardInnerEdge)
    }
  })
})

describe('the framing fits the battlefield window (doc 02 §2, doc 03 §2.2/§6.1)', () => {
  /**
   * ⚠ These four numbers are **measured off the live smoke run**, not read out of doc 02 §2.
   *
   * Doc 02 §2's band table (band 3 = 320…770 of 1026) is the rough mock's proportions. The shipped
   * CSS produces something else, and not even a constant: band 4's top sits at 0.651 / 0.681 /
   * 0.703 of canvas height on 800 / 900 / 1000 px-tall viewports, because band 5 (hands) exceeds
   * its `15vh` flex-basis and band 3 is the `flex: 1` remainder that absorbs it. The *tightest*
   * measured window is what the geometry must fit, so that is what is encoded here.
   *
   * `TOP` is the bottom edge of the opaque staging PANELS (244/900 px), not the band boundary —
   * the panels are the actual occluder and they stop ~8 px short of it.
   *
   * If band 3's real geometry changes, this test fails and doc 03 §2.2's instruction applies:
   * retune `COMBAT_AIM_Z` (and, if the window's HEIGHT changed, the distance) and nothing else.
   */
  const BAND3_TOP_Y = 0.271
  const BAND4_TOP_Y = 0.651
  /** The pan rail is a 22 px DOM strip in band 3's bottom gutter (`align-items: flex-end`),
   *  measured off the wide fixture's screenshot. It only renders when `combatPanLimit > 0`, but the
   *  framing budgets for it unconditionally — a card clipped by the rail is still a clipped card.
   *  Expressed against the SHORTEST viewport measured, where a fixed pixel height costs the most. */
  const PAN_RAIL_Y = 22 / 800
  const FLOOR_Y = BAND4_TOP_Y - PAN_RAIL_Y
  /** Every row count must keep this much of the canvas height clear at BOTH edges. ~20 px on the
   *  shortest viewport measured. A relationship, not a fitted value: raise it and the camera must
   *  back off further; the suite will say so. */
  const MIN_CLEARANCE = 0.02

  // `aspect` defaults to the 16:9 this whole block was originally solved against — every call site
  // below that omits it is therefore byte-identical to before M9. M9 threads a real `aspect`
  // parameter through instead of hardcoding it, so the SAME fit can be evaluated at a portrait
  // aspect too (see the "M9" block at the end of this describe) — `projectToNdc`'s `ndcY` has no
  // `aspect` term at all (only `ndcX` does), so this parameter is expected to be provable as a
  // no-op on every assertion below, not just passed through for form's sake.
  const screenYof = (z: number, distance: number, height = 0, aspect = 16 / 9): number =>
    (1 - projectToNdc([0, height, z], aspect, 0, distance).ndcY) / 2

  const cardHalfDepth = (CARD_W * CARD_ASPECT) / 2
  /** The topmost thing on screen at row 0: the taller of a standing unit and the far card edge. */
  const topmostY = (n: number, d: number, aspect = 16 / 9): number =>
    Math.min(
      screenYof(rowZ(0, n), d, COMBAT_UNIT_HEIGHT_ALLOWANCE, aspect),
      screenYof(rowZ(0, n) - cardHalfDepth, d, 0, aspect),
    )
  /** The bottommost: the near row's card edge, which reaches further toward the camera than any
   *  unit footprint (CARD_W * CARD_ASPECT / 2 > UNIT_SLOT_HALF — asserted below). */
  const bottommostY = (n: number, d: number, aspect = 16 / 9): number =>
    screenYof(rowZ(n - 1, n) + cardHalfDepth, d, 0, aspect)

  it('COMBAT_UNIT_HEIGHT_ALLOWANCE really is the tallest model the catalog can produce', () => {
    // Pins the hand-held constant to reality without importing the catalog into the pure module.
    const tallest = Math.max(...Object.values(UNIT_MODEL_SCALE), 1)
    expect(COMBAT_UNIT_HEIGHT_ALLOWANCE).toBeCloseTo(
      UNIT_MODEL_HEIGHT * tallest * COMBAT_UNIT_SCALE,
      6,
    )
  })

  it('a card reaches further toward the camera than a unit does — so the CARD binds below', () => {
    // The smoke run's hypothesis was that a unit model overhangs further down-screen than a flat
    // card. It does not, and this is why: the near-row clipping was a window error, not a
    // unit-extent error. (Upward is the opposite — see the unit-clearance test below.)
    //
    // The Z axis is `UNIT_SLOT_HALF_Z`, not `UNIT_SLOT_HALF` (X) — see the THIRD PASS: a unit's
    // reach TOWARD THE CAMERA is governed by its measured world-Z half-extent, and the two now
    // differ on purpose (`COMBAT_UNIT_FACING`'s render rotation).
    expect(cardHalfDepth).toBeGreaterThan(UNIT_SLOT_HALF_Z)
  })

  it('COMBAT_AIM_Z centres the battlefield on the measured window, not on the canvas', () => {
    const mid = (BAND3_TOP_Y + FLOOR_Y) / 2
    const n = COMBAT_DESIGN_ROWS
    const d = combatCameraDistance(n)
    expect((topmostY(n, d) + bottommostY(n, d)) / 2).toBeCloseTo(mid, 1)
  })

  it('every battle from 1 to COMBAT_DESIGN_ROWS + 2 rows fits, cards AND standing units', () => {
    // The regression this locks down: at the shipped 7.2 / -0.25 the near row's unit feet projected
    // to 0.708 against a floor of 0.623, and the live smoke run cut them off at the ankles.
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const d = combatCameraDistance(n)
      expect(topmostY(n, d)).toBeGreaterThan(BAND3_TOP_Y + MIN_CLEARANCE)
      expect(bottommostY(n, d)).toBeLessThan(FLOOR_Y - MIN_CLEARANCE)
      expect(topmostY(n, d)).toBeLessThan(bottommostY(n, d))
    }
  })

  it('the near row’s unit models clear the modules band with room to spare, at every row count', () => {
    // The defect the smoke run actually reported, asserted directly on the thing that was clipped.
    // `UNIT_SLOT_HALF_Z` (not `UNIT_SLOT_HALF`, the X-axis constant) is how far a unit's own
    // footprint reaches toward the camera — the THIRD PASS split the two on purpose.
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const footY = screenYof(rowZ(n - 1, n) + UNIT_SLOT_HALF_Z, combatCameraDistance(n))
      expect(footY).toBeLessThan(FLOOR_Y - MIN_CLEARANCE)
      expect(footY).toBeLessThan(BAND4_TOP_Y - MIN_CLEARANCE)
    }
  })

  it('a standing unit in the FAR row clears the staging panels at every row count', () => {
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const headY = screenYof(rowZ(0, n), combatCameraDistance(n), COMBAT_UNIT_HEIGHT_ALLOWANCE)
      expect(headY).toBeGreaterThan(BAND3_TOP_Y + MIN_CLEARANCE)
    }
  })

  it('BACKDROP_SETBACK leaves a strip of wall visible, and keeps it behind the far row', () => {
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const d = combatCameraDistance(n)
      const wallBaseY = screenYof(rowZ(0, n) - BACKDROP_SETBACK, d)
      // Inside band 3 — otherwise the wall hides behind the staging band and a horizon shows.
      expect(wallBaseY).toBeGreaterThan(BAND3_TOP_Y)
      // ...and further from the camera than the far row's cards, so it never occludes them.
      expect(BACKDROP_SETBACK).toBeGreaterThan(cardHalfDepth)
      expect(wallBaseY).toBeLessThan(screenYof(rowZ(0, n) - cardHalfDepth, d))
    }
  })

  // -------------------------------------------------------------------------------------------
  // Iteration 13, M9 (doc 04 §2's done-when #3): "at a portrait aspect (~0.46), no unit model
  // clips at the feet — the exact defect iteration 8's one live smoke run found, at a different
  // aspect... verify the ARITHMETIC is sane at portrait aspects; the visual confirmation belongs
  // to M12 and is not [M9's] to claim."
  //
  // `combatSceneLayout.ts`'s "aspect handling" (M9's slice of file ownership) turns out to consist
  // of exactly one thing: `visibleHalfWidth`'s `aspect` parameter, which only ever multiplies the
  // X-axis (`combatGroundPoint`'s `ndcX` term). The vertical fit this whole describe block proves —
  // the one the iteration-8 smoke run's feet-clip defect was actually about — has NO `aspect` term
  // anywhere in its derivation (`projectToNdc`'s `ndcY` line, and `combatGroundPoint`'s matching
  // `up`-axis term in the module itself, neither multiply by `aspect`). So the fit proven above at
  // 16:9 is not merely "probably fine" at portrait — it is the SAME NUMBER, which is what the tests
  // below assert directly rather than re-deriving the fit from scratch at a second aspect.
  // -------------------------------------------------------------------------------------------

  /** doc 03's own worked portrait example (393×852), the aspect the M9 done-when line names
   *  "~0.46" for. */
  const PORTRAIT_ASPECT = 393 / 852

  /** The other M9 reference viewport, landscape phone (852×393) — checked too, since nothing in
   *  the argument above is specific to portrait; a genuinely aspect-blind Y axis must hold at ANY
   *  aspect, not just the one the done-when line happens to name. */
  const LANDSCAPE_PHONE_ASPECT = 852 / 393

  it('M9: topmostY/bottommostY at the portrait aspect are the IDENTICAL number to 16:9 — aspect enters the X axis only, never Y', () => {
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const d = combatCameraDistance(n)
      expect(topmostY(n, d, PORTRAIT_ASPECT)).toBeCloseTo(topmostY(n, d), 10)
      expect(bottommostY(n, d, PORTRAIT_ASPECT)).toBeCloseTo(bottommostY(n, d), 10)
    }
  })

  it('M9: every battle from 1 to COMBAT_DESIGN_ROWS + 2 rows still fits, cards AND standing units, AT the portrait aspect', () => {
    // The same assertion as "every battle ... fits, cards AND standing units" above, now run
    // against `PORTRAIT_ASPECT` explicitly — not merely inferred from the identity proven in the
    // previous test, so a future change that broke ONLY the portrait path (impossible today, since
    // there is no portrait-specific code path, but not asserted as impossible by the identity test
    // alone) would still be caught here.
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const d = combatCameraDistance(n)
      expect(topmostY(n, d, PORTRAIT_ASPECT)).toBeGreaterThan(BAND3_TOP_Y + MIN_CLEARANCE)
      expect(bottommostY(n, d, PORTRAIT_ASPECT)).toBeLessThan(FLOOR_Y - MIN_CLEARANCE)
      expect(topmostY(n, d, PORTRAIT_ASPECT)).toBeLessThan(bottommostY(n, d, PORTRAIT_ASPECT))
    }
  })

  it('M9: the near row’s unit feet clear the modules band at the portrait aspect too (the exact iteration-8 defect, re-checked at this aspect)', () => {
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const footY = screenYof(
        rowZ(n - 1, n) + UNIT_SLOT_HALF_Z,
        combatCameraDistance(n),
        0,
        PORTRAIT_ASPECT,
      )
      expect(footY).toBeLessThan(FLOOR_Y - MIN_CLEARANCE)
      expect(footY).toBeLessThan(BAND4_TOP_Y - MIN_CLEARANCE)
    }
  })

  it('M9: the landscape-phone aspect (852×393, ~2.17) also produces the identical Y fit — the property is aspect-blind, not portrait-specific', () => {
    const n = COMBAT_DESIGN_ROWS
    const d = combatCameraDistance(n)
    expect(topmostY(n, d, LANDSCAPE_PHONE_ASPECT)).toBeCloseTo(topmostY(n, d), 10)
    expect(bottommostY(n, d, LANDSCAPE_PHONE_ASPECT)).toBeCloseTo(bottommostY(n, d), 10)
  })
})

// ---------------------------------------------------------------------------------------------

describe('visibleHalfWidth + combatPanLimit (doc 03 §5.1)', () => {
  it('is EXACT: a point at the visible half width projects to ndcX === 1', () => {
    for (const aspect of ASPECTS) {
      for (const panX of PANS) {
        for (const distance of DISTANCES) {
          const edge: [number, number, number] = [
            panX + visibleHalfWidth(aspect, distance),
            0,
            COMBAT_AIM_Z,
          ]
          expect(projectToNdc(edge, aspect, panX, distance).ndcX).toBeCloseTo(1, 12)
        }
      }
    }
  })

  it('agrees with the inverse projection at the right edge of the screen', () => {
    for (const aspect of ASPECTS) {
      for (const panX of PANS) {
        const d = COMBAT_CAMERA_DISTANCE_BASE
        const [x, , z] = combatGroundPoint(1, 0.5, aspect, panX, d)
        expect(x - panX).toBeCloseTo(visibleHalfWidth(aspect, d), 9)
        expect(z).toBeCloseTo(COMBAT_AIM_Z, 9)
      }
    }
  })

  it('scales linearly with aspect and with distance', () => {
    expect(visibleHalfWidth(2.4, 7.2) / visibleHalfWidth(1.2, 7.2)).toBeCloseTo(2, 10)
    expect(visibleHalfWidth(1.6, 12) / visibleHalfWidth(1.6, 6)).toBeCloseTo(2, 10)
  })

  it('is 0 for a battle narrower than the viewport and > 0 for a wide one', () => {
    // Stated as a RELATIONSHIP, not as a supporter count. The crossover moved from 3 supporters to
    // 6 when the smoke-run retune backed the camera off from 7.2 to 9.6 (a further camera sees more
    // ground), and a test that hard-coded "4 supporters pans" would have been asserting the old
    // camera rather than the rule. Find the crossover, then assert it behaves like one.
    const aspect = 16 / 9
    const d = combatCameraDistance(3)
    const halfFor = (m: number): number => combatSlots(layout(3, [m, m, m], [0, 0, 0]), ROOMY).halfExtentX
    const limits = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => combatPanLimit(halfFor(m), aspect, d))
    const firstPanning = limits.findIndex((l) => l > 0)
    expect(firstPanning).toBeGreaterThan(0) // a small battle NEVER pans...
    expect(firstPanning).toBeLessThan(limits.length) // ...and a big enough one always does.
    // Below the crossover: exactly 0, so the rail is not rendered at all.
    for (let m = 0; m < firstPanning; m++) expect(limits[m]).toBe(0)
    // At and above it: strictly increasing, one SUPPORT_PITCH of extra pan per extra supporter.
    for (let m = firstPanning + 1; m < limits.length; m++) {
      expect(limits[m] - limits[m - 1]).toBeCloseTo(SUPPORT_PITCH, 10)
    }
  })

  it('engages readily on a narrow/tall viewport, which is where a long row runs out of room', () => {
    // The retune's known consequence: at 16:9 the battlefield now simply fits until 6 supporters.
    // The pan must still do its job on the aspect where it is actually needed.
    const d = combatCameraDistance(3)
    const half = combatSlots(layout(3, [1, 1, 1], [1, 1, 1]), ROOMY).halfExtentX
    expect(combatPanLimit(half, 0.6, d)).toBeGreaterThan(0)
    expect(combatPanLimit(half, 1.0, d)).toBeGreaterThan(0)
  })

  it('is 0 exactly while the battlefield plus its margin fits the visible width', () => {
    const aspect = 16 / 9
    const d = combatCameraDistance(3)
    const visible = visibleHalfWidth(aspect, d)
    for (const m of [0, 1, 2, 3, 4, 6]) {
      const half = combatSlots(layout(1, [m], [0]), ROOMY).halfExtentX
      const limit = combatPanLimit(half, aspect, d)
      if (half + COMBAT_PAN_MARGIN <= visible) expect(limit).toBe(0)
      else expect(limit).toBeCloseTo(half + COMBAT_PAN_MARGIN - visible, 10)
    }
  })

  it('shrinks as the canvas gets wider and grows as the battlefield does', () => {
    const d = COMBAT_CAMERA_DISTANCE_BASE
    const half = combatSlots(layout(1, [12], [12]), ROOMY).halfExtentX
    let previous = Infinity
    for (const aspect of [0.6, 1.0, 1.6, 2.4]) {
      const limit = combatPanLimit(half, aspect, d)
      expect(limit).toBeLessThan(previous)
      previous = limit
    }
    let growing = -1
    for (const m of [8, 9, 11, 14]) {
      const limit = combatPanLimit(combatSlots(layout(1, [m], [0]), ROOMY).halfExtentX, 16 / 9, d)
      expect(limit).toBeGreaterThan(growing)
      growing = limit
    }
  })

  it('a full pan brings the outermost card inside the frame, with COMBAT_PAN_MARGIN to spare', () => {
    const aspect = 16 / 9
    const d = combatCameraDistance(3)
    // Wide enough to pan at ANY aspect the crossover lands at — the assertion is about what a full
    // pan achieves, not about which battle triggers one.
    const t = combatSlots(layout(3, [12, 12, 12], [12, 12, 12]), ROOMY)
    const limit = combatPanLimit(t.halfExtentX, aspect, d)
    expect(limit).toBeGreaterThan(0)
    // Panned fully right, the right-hand edge of the battlefield is inside the visible width.
    expect(t.halfExtentX - limit).toBeLessThanOrEqual(visibleHalfWidth(aspect, d))
  })

  it('is TOTAL for degenerate aspect, distance and extent', () => {
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(Number.isFinite(visibleHalfWidth(bad, 7.2))).toBe(true)
      expect(Number.isFinite(visibleHalfWidth(1.6, bad))).toBe(true)
      expect(Number.isFinite(combatPanLimit(bad, 1.6, 7.2))).toBe(true)
    }
    expect(combatPanLimit(NaN, 16 / 9, 7.2)).toBe(0)
    expect(combatPanLimit(-10, 16 / 9, 7.2)).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------

describe('nearestSlot (doc 04 §4) — mirrors snapRegistry.ts’s nearestSnap contract', () => {
  const slot = (id: string, x: number, z: number): CombatSlot => ({
    id,
    row: 0,
    side: 'viewer',
    kind: 'support',
    index: 0,
    position: [x, 0, z],
    half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF],
  })

  it('returns the nearest slot within the radius', () => {
    const slots = [slot('a', 0, 0), slot('b', 1, 0), slot('c', 10, 0)]
    expect(nearestSlot({ x: 0.7, z: 0 }, slots, 2)?.id).toBe('b')
  })

  it('returns null when nothing is in range, and for an empty table', () => {
    expect(nearestSlot({ x: 5, z: 5 }, [slot('a', 0, 0)], 1)).toBeNull()
    expect(nearestSlot({ x: 0, z: 0 }, [], 100)).toBeNull()
  })

  it('includes a slot exactly on the radius boundary (<= radius)', () => {
    expect(nearestSlot({ x: 0, z: 0 }, [slot('edge', 0, 2)], 2)?.id).toBe('edge')
  })

  it('breaks exact ties in favour of the earlier slot — proven by reversing the input', () => {
    const ab = [slot('a', 1, 0), slot('b', -1, 0)]
    expect(nearestSlot({ x: 0, z: 0 }, ab, 10)?.id).toBe('a')
    const ba = [slot('b', -1, 0), slot('a', 1, 0)]
    expect(nearestSlot({ x: 0, z: 0 }, ba, 10)?.id).toBe('b')
  })

  it('measures distance on the ground plane, in BOTH axes', () => {
    const slots = [slot('a', 0.3, 0.4), slot('b', 0.6, 0)]
    expect(nearestSlot({ x: 0, z: 0 }, slots, 10)?.id).toBe('a')
    expect(nearestSlot({ x: 0, z: 0 }, [slot('deep', 0, 3)], 2)).toBeNull()
  })

  it('resolves a real slot table: a point on a slot returns that exact slot', () => {
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]), ROOMY)
    for (const s of t.slots) {
      const hit = nearestSlot({ x: s.position[0], z: s.position[2] }, t.slots, COMBAT_SNAP_RADIUS)
      expect(hit?.id).toBe(s.id)
    }
  })

  it('round-trips through the inverse projection: a screen point over a slot resolves to it', () => {
    const aspect = 16 / 9
    const t = combatSlots(layout(3, [1, 1, 1], [1, 1, 1]), ROOMY)
    const d = combatCameraDistance(t.rowCount)
    for (const panX of [-0.8, 0, 1.2]) {
      for (const s of t.slots) {
        const [sx, sy] = ndcToCanvas(projectToNdc(s.position, aspect, panX, d))
        const world = combatGroundPoint(sx, sy, aspect, panX, d)
        expect(nearestSlot({ x: world[0], z: world[2] }, t.slots, COMBAT_SNAP_RADIUS)?.id).toBe(s.id)
      }
    }
  })

  it('is TOTAL for non-finite points and radii', () => {
    const slots = [slot('a', 0, 0)]
    expect(nearestSlot({ x: NaN, z: 0 }, slots, 1)?.id).toBe('a')
    expect(nearestSlot({ x: 0, z: 0 }, slots, NaN)?.id).toBe('a')
    expect(nearestSlot({ x: 0, z: 0 }, slots, -5)?.id).toBe('a')
  })
})
