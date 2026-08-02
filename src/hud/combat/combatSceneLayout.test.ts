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
import { describe, expect, it, vi } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import {
  BACKDROP_SETBACK,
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
  cardColumnX,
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
const DISTANCES = [COMBAT_CAMERA_DISTANCE_BASE, 11.82]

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
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]))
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
    const t = combatSlots(layout(2, [1, 3], [4, 0]))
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
    for (const t of [combatSlots(layout(1, [4], [0])), combatSlots(layout(5, [0, 1, 2, 3, 4], [2, 2, 2, 2, 2]))]) {
      for (const s of t.slots) {
        if (s.side === 'viewer') expect(s.position[0]).toBeGreaterThan(0)
        else expect(s.position[0]).toBeLessThan(0)
      }
    }
  })

  it('mirrors the two sides exactly when the battle is symmetric', () => {
    const t = combatSlots(layout(3, [2, 2, 2], [2, 2, 2]))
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
    const t = combatSlots(layout(1, [4], [0]))
    const supports = of(t.slots, 'viewer', 'support').sort((a, b) => a.index - b.index)
    const front = of(t.slots, 'viewer', 'frontline')[0]
    expect(supports[0].position[0] - front.position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
    for (let k = 1; k < supports.length; k++) {
      expect(supports[k].position[0] - supports[k - 1].position[0]).toBeCloseTo(SUPPORT_PITCH, 10)
    }
  })

  it('puts the reinforcement card exactly CARD_PITCH outboard of the standard card', () => {
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]))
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
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]))
    for (const side of ['viewer', 'opponent'] as const) {
      const xs = of(t.slots, side, 'standardCard').map((s) => s.position[0])
      expect(new Set(xs.map((x) => x.toFixed(9))).size).toBe(1)
    }
    // The viewer's widest row has 4 supporters, so EVERY viewer row's cards sit at cardColumnX(4).
    expect(of(t.slots, 'viewer', 'standardCard')[0].position[0]).toBeCloseTo(cardColumnX(4), 10)
  })

  it('keeps the max PER SIDE, not globally — a light side is not padded for a heavy one', () => {
    const t = combatSlots(layout(2, [4, 4], [0, 0]))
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
    const t = combatSlots(input)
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

  it('halfExtentX reaches the outer edge of the outermost card (doc 03 §5.1)', () => {
    for (const input of [
      layout(3, [0, 2, 4], [1, 1, 1]),
      layout(1, [0], [0]),
      layout(5, [1, 1, 1, 1, 1], [0, 4, 0, 0, 0]),
    ]) {
      const t = combatSlots(input)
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
      const t = combatSlots(layout(2, [m, 0], [0, 0]))
      expect(t.halfExtentX).toBeGreaterThan(previous)
      previous = t.halfExtentX
    }
  })

  it('emits slots in a deterministic order (nearestSlot ties are defined against it)', () => {
    const a = combatSlots(layout(3, [0, 2, 4], [1, 1, 1])).slots.map((s) => s.id)
    const b = combatSlots(layout(3, [0, 2, 4], [1, 1, 1])).slots.map((s) => s.id)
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
    const t = combatSlots(layout(0, [], []))
    expect(t).toEqual({ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT })
    expect(Number.isFinite(t.halfExtentX)).toBe(true)
    // Reachable (doc 01 §4's empty-side case), so it must also produce a sane camera and pan.
    expect(Number.isFinite(combatCameraDistance(t.rowCount))).toBe(true)
    expect(combatPanLimit(t.halfExtentX, 16 / 9, combatCameraDistance(0))).toBe(0)
  })

  it('DEGENERATE 2: rows beyond MAX_RENDERED_ROWS are dropped AND logged, never silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const t = combatSlots(layout(12, Array(12).fill(1), Array(12).fill(1)))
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
      expect(combatSlots(layout(MAX_RENDERED_ROWS, [], [])).rowCount).toBe(MAX_RENDERED_ROWS)
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('DEGENERATE 2c: a dropped row cannot widen the visible card columns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const rendered = Array(MAX_RENDERED_ROWS).fill(0)
      const t = combatSlots(layout(12, [...rendered, 9, 9, 9, 9], Array(12).fill(0)))
      expect(of(t.slots, 'viewer', 'standardCard')[0].position[0]).toBeCloseTo(cardColumnX(0), 10)
    } finally {
      warn.mockRestore()
    }
  })

  it('DEGENERATE 3: a side with 0 supporters still gets a readable support band', () => {
    const t = combatSlots(layout(2, [0, 0], [3, 3]))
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
      const t = combatSlots(input)
      expect(Number.isFinite(t.halfExtentX)).toBe(true)
      expect(t.rowCount).toBeGreaterThanOrEqual(0)
      for (const s of t.slots) expect(s.position.every(Number.isFinite)).toBe(true)
    }
    expect(combatSlots(layout(2, [-4, 1.7], [NaN, 2])).slots.filter((s) => s.kind === 'support')).toHaveLength(3)
  })
})

// ---------------------------------------------------------------------------------------------

describe('geometry invariants that must survive the post-B.5 retune (doc 07 §8 R1)', () => {
  it('every tuning constant is positive and finite', () => {
    for (const v of [
      ROW_PITCH, FRONTLINE_X, SUPPORT_PITCH, CARD_GAP, CARD_PITCH, CARD_W, UNIT_SLOT_HALF,
      BACKDROP_SETBACK, COMBAT_PAN_MARGIN, COMBAT_UNIT_SCALE, MIN_HALF_EXTENT, COMBAT_SNAP_RADIUS,
    ]) {
      expect(Number.isFinite(v)).toBe(true)
      expect(v).toBeGreaterThan(0)
    }
  })

  it('a card lying flat does not bleed into the neighbouring row', () => {
    // This is what forced CARD_W and ROW_PITCH to move together; doc 03's 0.45 / 0.95 left 0.03.
    expect(CARD_W * CARD_ASPECT).toBeLessThan(ROW_PITCH)
  })

  it('the two card columns do not overlap each other', () => {
    expect(CARD_W).toBeLessThan(CARD_PITCH)
  })

  it('two adjacent unit footprints do not overlap, and the front line clears the dividing line', () => {
    expect(2 * UNIT_SLOT_HALF).toBeLessThan(SUPPORT_PITCH)
    expect(UNIT_SLOT_HALF).toBeLessThan(FRONTLINE_X)
  })

  it('the snap radius covers the gap between rows without a dead zone', () => {
    expect(COMBAT_SNAP_RADIUS).toBeGreaterThanOrEqual(ROW_PITCH / 2)
    expect(COMBAT_SNAP_RADIUS).toBeLessThan(ROW_PITCH)
  })

  it('MIN_HALF_EXTENT is at least as wide as the smallest real battle', () => {
    expect(MIN_HALF_EXTENT).toBeCloseTo(combatSlots(layout(1, [0], [0])).halfExtentX, 10)
  })
})

describe('the framing fits band 3 (doc 02 §2, doc 03 §2.2/§6.1) — the whole point of the trims', () => {
  // Doc 02 §2's shipped band table, as fractions of the canvas height. THE one place a literal from
  // another doc is unavoidable: band 3 is the unoccluded battlefield window, and COMBAT_AIM_Z is
  // defined as the trim that puts the battlefield inside it. If these change, doc 03 §2.2 says to
  // retune COMBAT_AIM_Z "and nothing else" — this test failing IS that instruction.
  const BAND3_TOP_Y = 320 / 1026
  const BAND3_BOTTOM_Y = 770 / 1026
  const TOL = 0.02 // ndc; ~1% of canvas height

  const ndcYtoScreenY = (ndcY: number): number => (1 - ndcY) / 2
  const screenYof = (z: number, distance: number): number =>
    ndcYtoScreenY(projectToNdc([0, 0, z], 16 / 9, 0, distance).ndcY)

  it('COMBAT_AIM_Z puts the world origin on band 3’s centre line', () => {
    expect(screenYof(0, COMBAT_CAMERA_DISTANCE_BASE)).toBeCloseTo(
      (BAND3_TOP_Y + BAND3_BOTTOM_Y) / 2,
      2,
    )
  })

  it('BACKDROP_SETBACK stands the wall’s base on band 3’s top edge, so no horizon shows', () => {
    const wallBaseZ = rowZ(0, COMBAT_DESIGN_ROWS) - BACKDROP_SETBACK
    expect(screenYof(wallBaseZ, combatCameraDistance(COMBAT_DESIGN_ROWS))).toBeCloseTo(
      BAND3_TOP_Y,
      2,
    )
  })

  it('every battle from 1 to COMBAT_DESIGN_ROWS + 2 rows fits inside band 3, cards included', () => {
    // This is what identified doc 03's COMBAT_DESIGN_ROWS (4) and its 0.8 backoff as wrong: at
    // rowCount 4 and distance 7.2 the near row's cards project BELOW band 3, i.e. under the module
    // strip. A retune of ROW_PITCH / CARD_W / the backoff that reintroduces that fails here.
    const cardHalfDepth = (CARD_W * CARD_ASPECT) / 2
    for (let n = 1; n <= COMBAT_DESIGN_ROWS + 2; n++) {
      const d = combatCameraDistance(n)
      const farEdge = screenYof(rowZ(0, n) - cardHalfDepth, d)
      const nearEdge = screenYof(rowZ(n - 1, n) + cardHalfDepth, d)
      expect(farEdge).toBeGreaterThan(BAND3_TOP_Y - TOL)
      expect(nearEdge).toBeLessThan(BAND3_BOTTOM_Y + TOL)
      expect(farEdge).toBeLessThan(nearEdge)
    }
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

  it('is 0 for a battle narrower than the viewport and > 0 for a wide one (E.1’s fixture pair)', () => {
    const aspect = 16 / 9
    const narrow = combatSlots(layout(3, [1, 0, 1], [0, 1, 0]))
    const wide = combatSlots(layout(3, [4, 4, 4], [2, 2, 2]))
    expect(combatPanLimit(narrow.halfExtentX, aspect, combatCameraDistance(3))).toBe(0)
    expect(combatPanLimit(wide.halfExtentX, aspect, combatCameraDistance(3))).toBeGreaterThan(0)
  })

  it('is 0 exactly while the battlefield plus its margin fits the visible width', () => {
    const aspect = 16 / 9
    const d = combatCameraDistance(3)
    const visible = visibleHalfWidth(aspect, d)
    for (const m of [0, 1, 2, 3, 4, 6]) {
      const half = combatSlots(layout(1, [m], [0])).halfExtentX
      const limit = combatPanLimit(half, aspect, d)
      if (half + COMBAT_PAN_MARGIN <= visible) expect(limit).toBe(0)
      else expect(limit).toBeCloseTo(half + COMBAT_PAN_MARGIN - visible, 10)
    }
  })

  it('shrinks as the canvas gets wider and grows as the battlefield does', () => {
    const d = COMBAT_CAMERA_DISTANCE_BASE
    const half = combatSlots(layout(1, [6], [6])).halfExtentX
    let previous = Infinity
    for (const aspect of [0.6, 1.0, 1.6, 2.4]) {
      const limit = combatPanLimit(half, aspect, d)
      expect(limit).toBeLessThan(previous)
      previous = limit
    }
    let growing = -1
    for (const m of [3, 4, 6, 9]) {
      const limit = combatPanLimit(combatSlots(layout(1, [m], [0])).halfExtentX, 16 / 9, d)
      expect(limit).toBeGreaterThan(growing)
      growing = limit
    }
  })

  it('a full pan brings the outermost card inside the frame, with COMBAT_PAN_MARGIN to spare', () => {
    const aspect = 16 / 9
    const d = combatCameraDistance(3)
    const t = combatSlots(layout(3, [5, 5, 5], [5, 5, 5]))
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
    const t = combatSlots(layout(3, [0, 2, 4], [1, 1, 1]))
    for (const s of t.slots) {
      const hit = nearestSlot({ x: s.position[0], z: s.position[2] }, t.slots, COMBAT_SNAP_RADIUS)
      expect(hit?.id).toBe(s.id)
    }
  })

  it('round-trips through the inverse projection: a screen point over a slot resolves to it', () => {
    const aspect = 16 / 9
    const t = combatSlots(layout(3, [1, 1, 1], [1, 1, 1]))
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
