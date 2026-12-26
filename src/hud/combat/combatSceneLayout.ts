/**
 * combatSceneLayout — the combat canvas's camera constants AND its screen↔world mapping, in ONE
 * pure module so the two can never disagree.
 */
import { CARD_ASPECT } from '../common/cardGeometry'
import type { CombatLayoutInput, CombatSide, CombatSlot, CombatSlotTable } from './combatTypes'

/** Elevation above the ground plane, degrees. The ask: *"we view units from the side AND top."* */
export const COMBAT_CAMERA_ELEVATION_DEG = 34

/** Azimuth is FIXED at 0 — the camera looks straight down −Z. */

/** Vertical field of view, degrees. */
export const COMBAT_CAMERA_FOV = 38

/** Viewing distance for a battle at or under `COMBAT_DESIGN_ROWS` rows. */
export const COMBAT_CAMERA_DISTANCE_BASE = 9.6

/**
 * The aim point's height. The ground plane is `y = 0`, so the camera aims AT the plane its
 * inverse projection intersects — the same correction `STAGING_CAMERA_TARGET` needed.
 */
export const COMBAT_CAMERA_TARGET_Y = 0

/**
 * Framing trim, world units. **Positive = aim nearer the camera, which pushes the rows UP the
 * screen**; negative pushes them down.
 */
export const COMBAT_AIM_Z = 0.46

/** The row count `COMBAT_CAMERA_DISTANCE_BASE` frames. */
export const COMBAT_DESIGN_ROWS = 3

/**
 * How far the camera backs off per row beyond `COMBAT_DESIGN_ROWS`, as a multiple of
 * `ROW_PITCH`.
 *
 * Named rather than inlined because it is part of §3.1's tuning surface: it moves with
 * `ROW_PITCH` and with the card depth, and a retune of either should re-check it (there is a
 * test).
 */
export const COMBAT_DISTANCE_ROW_BACKOFF = 5.0

/**
 * Clamp, so a pathological battle can't push the camera to infinity.
 *
 * **21, retuned from 12** — it moved with `COMBAT_DISTANCE_ROW_BACKOFF`, and is still sized by
 * the same rule: it binds only *past* the row counts the fit is designed for.
 */
export const COMBAT_CAMERA_DISTANCE_MAX = 21

/** The same, for backing off because a row is wide. Beyond it the field pans instead. */
export const COMBAT_FIT_DISTANCE_MAX = 26

/**
 * **These seven numbers are the tuning surface.**
 *
 * Their **relationships** — not their values — are asserted by `combatSceneLayout.test.ts`'s
 * "geometry invariants that must survive a retune" block, so a retune that makes cards overlap
 * their neighbouring row, or unit footprints overlap each other, fails the suite rather than
 * reaching a screenshot.
 */

/** World Z between adjacent skirmish rows. */
export const ROW_PITCH = 1.05

/**
 * `|x|` of a front-line unit, from the dividing line.
 *
 * Kept because it already happened to land exactly where the real measurement wants it, not
 * re-derived to a different number for its own sake.
 */
export const FRONTLINE_X = 0.55

/** `|x|` step per support unit, outward from the front line. */
export const SUPPORT_PITCH = 1.1

/** The closest two units can stand side by side without their models touching. */
export const SUPPORT_PITCH_MIN = 1.02
/** The closest step along X when supporters alternate between a back and a front line. */
export const STAGGER_PITCH_MIN = 0.52
/** How far each of the two lines stands from the row's middle: just clear of the other line. */
export const STAGGER_Z = 0.36
/** Row spacing once a row is staggered. Two rows at this pitch stay within the depth of three
 *  normal ones; more rows would not, so only battles of up to two rows stagger. */
export const STAGGERED_ROW_PITCH = 1.5
export const STAGGER_MAX_ROWS = 2
/** The least room between the last supporter and the standard card, centre to centre. */
export const CARD_CLEARANCE_MIN = 1

/**
 * From the outermost support column to the standard card.
 *
 * The mock cannot resolve this one: it draws both sides' card columns at the same `|x|` despite
 * the left side having a supporter and the right side none, which implies `CARD_GAP` = 0.04 read
 * off the left and 0.62 read off the right.
 */
export const CARD_GAP = 0.45

/**
 * Standard-card column → reinforcement-card column.
 *
 * A landscape card's full width is `CARD_W * CARD_ASPECT` = 0.9256; two adjacent columns clash
 * only if that exceeds `CARD_PITCH`.
 */
export const CARD_PITCH = 0.96

/**
 * Card footprint across X. Depth is `CARD_W * CARD_ASPECT` — a card lies FLAT on the ground with
 * its long axis along Z, which at a 34° camera foreshortens it to 1: 0.80 on screen (wider than
 * tall). `CARD_ASPECT` comes from `hud/common/cardGeometry.ts` (`2089 / 1354`) and is **never
 * re-declared here**.
 */
export const CARD_W = 0.6

/**
 * Unit slot footprint half-extent, WORLD-X axis — what `SUPPORT_PITCH` and `FRONTLINE_X` must
 * clear.
 */
export const UNIT_SLOT_HALF = 0.5

/**
 * Unit slot footprint half-extent, WORLD-Z axis — what `ROW_PITCH` (frozen this wave) must
 * clear.
 */
export const UNIT_SLOT_HALF_Z = 0.35

/**
 * Defensive cap on rendered rows. Rows beyond it are DROPPED **and logged** — never silently
 * truncated.
 */
export const MAX_RENDERED_ROWS = 8

/** How far behind row 0 the backdrop wall stands, world units. */
export const BACKDROP_SETBACK = 1.5

/**
 * Slack added to `halfExtentX` before comparing against the visible width, so the outermost card
 * is not flush with the frame edge at full pan.
 */
export const COMBAT_PAN_MARGIN = 0.4

/**
 * One combat-wide multiplier on top of `unitModelFor`'s own per-type `scale`, applied as a
 * WRAPPING `<group scale>` so `UnitModel` itself is untouched — the identical technique
 * `StagingCanvas` uses for `STAGING_MODEL_SCALE`. Doc 03 §6.2.
 */
export const COMBAT_UNIT_SCALE = 1

/**
 * How far above the ground plane the TALLEST unit model can reach, world units — the vertical
 * budget the camera framing must leave for a standing model in the far row.
 *
 * Worst case on purpose: any of those four can legally stand in row 0, and if the framing only
 * fitted a marine then a battlecruiser would be decapitated by the staging band.
 */
export const COMBAT_UNIT_HEIGHT_ALLOWANCE = 0.748

/**
 * Snap radius for the drop hit test, world units. Sized off the slot geometry rather than copied
 * from the map's `DROP_SNAP_RADIUS` (2.5 world units == half a planet grid step), which is
 * meaningless at this scale — a whole skirmish row is ~1 unit deep.
 */
export const COMBAT_SNAP_RADIUS = ROW_PITCH * 0.55

type Vec3 = readonly [number, number, number]

/**
 * A finite fallback for any externally-supplied number. Every public function here must be
 * TOTAL: the drag feeds these from live pointer/canvas measurements, and a single `NaN` reaching
 * a `position` prop puts THREE's matrix maths into an unrecoverable state.
 */
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

function sub(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v: Vec3): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2])
  return len === 0 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len]
}

/** `+1` for the viewer (screen right), `-1` for the opponent (screen left). */
export function sideSign(side: CombatSide): 1 | -1 {
  return side === 'viewer' ? 1 : -1
}

/** The camera's world position — DERIVED from the constants above, never hand-written (exactly as
 *  `STAGING_CAMERA_POSITION` is). `panX` moves the camera **and** its target by the same amount, so
 *  the view direction never changes: a pure lateral dolly, not an orbit. That is what makes the
 *  inverse projection depend on `panX` by a single additive term. */
export function combatCameraPosition(
  panX: number,
  distance: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  const elevation = (COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180
  const d = safeDistance(distance)
  return [
    finite(panX, 0),
    COMBAT_CAMERA_TARGET_Y + d * Math.sin(elevation),
    aimZ + d * Math.cos(elevation),
  ]
}

/** The point the camera looks at, on the ground plane, trimmed by `COMBAT_AIM_Z`. */
export function combatCameraTarget(
  panX: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  return [finite(panX, 0), COMBAT_CAMERA_TARGET_Y, aimZ]
}

/** A usable viewing distance for any input — 0, negative and non-finite all degrade to the design
 *  distance rather than collapsing the camera onto its own target. */
function safeDistance(distance: number): number {
  return Number.isFinite(distance) && distance > 0 ? distance : COMBAT_CAMERA_DISTANCE_BASE
}

/**
 * Camera distance for a battle of `rowCount` skirmishes. Constant up to `COMBAT_DESIGN_ROWS`; beyond that it backs off
 * linearly so extra rows stay in frame, clamped by `COMBAT_CAMERA_DISTANCE_MAX`.
 *
 * Depth only: a row too wide for this distance is `combatSlots`' to fit.
 */
export function combatCameraDistance(rowCount: number): number {
  const rows = Math.max(0, finite(rowCount, 0))
  const extra = Math.max(0, rows - COMBAT_DESIGN_ROWS)
  return Math.min(
    COMBAT_CAMERA_DISTANCE_BASE + extra * ROW_PITCH * COMBAT_DISTANCE_ROW_BACKOFF,
    COMBAT_CAMERA_DISTANCE_MAX,
  )
}

/** Row depth. */
export function rowZ(row: number, rowCount: number, rowPitch: number = ROW_PITCH): number {
  return (finite(row, 0) - (finite(rowCount, 1) - 1) / 2) * rowPitch
}

/** Where a row's supporters stand: `first` from the front-line unit, then every `step`, `z` to
 *  either side of the row's middle in turn. */
interface SupportSpacing {
  first: number
  step: number
  z: number
}

const lastSupport = (spacing: SupportSpacing, count: number): number =>
  count === 0 ? 0 : spacing.first + spacing.step * (count - 1)

/**
 * Spaces `count` supporters into `room` (front-line unit to standard card): the normal pitch while
 * it fits, then closer together, then in two staggered lines. Never closer than the models allow,
 * so the result can be wider than `room`.
 */
function supportSpacing(count: number, room: number, mayStagger: boolean): SupportSpacing {
  const free = room - CARD_CLEARANCE_MIN
  const even = count === 0 ? SUPPORT_PITCH : Math.min(SUPPORT_PITCH, free / count)
  if (even >= SUPPORT_PITCH_MIN - 1e-9) return { first: even, step: even, z: 0 }
  if (!mayStagger || count < 2) {
    return { first: SUPPORT_PITCH_MIN, step: SUPPORT_PITCH_MIN, z: 0 }
  }
  const step = (free - SUPPORT_PITCH_MIN) / (count - 1)
  return {
    first: SUPPORT_PITCH_MIN,
    step: Math.min(SUPPORT_PITCH_MIN, Math.max(STAGGER_PITCH_MIN, step)),
    z: STAGGER_Z,
  }
}

/** The front-line-to-card distance for a side whose longest row has `count` supporters. */
function supportRoom(count: number, available: number, mayStagger: boolean): number {
  const roomy = SUPPORT_PITCH * (count + 1) + CARD_GAP
  const least =
    lastSupport(supportSpacing(count, available, mayStagger), count) + CARD_CLEARANCE_MIN
  return Math.min(roomy, Math.max(available, least))
}

/** Where supporter `index` of a row stands. An index past the row's last supporter is the spot the
 *  next one would take. */
export function supportPosition(
  table: Pick<CombatSlotTable, 'cardColumn' | 'rowCount' | 'rowPitch'>,
  row: number,
  side: CombatSide,
  count: number,
  index: number,
): [number, number, number] {
  const spacing = supportSpacing(
    count,
    table.cardColumn[side] - FRONTLINE_X,
    table.rowCount <= STAGGER_MAX_ROWS,
  )
  return [
    sideSign(side) * (FRONTLINE_X + spacing.first + spacing.step * index),
    0,
    rowZ(row, table.rowCount, table.rowPitch) + (index % 2 === 0 ? -spacing.z : spacing.z),
  ]
}

/** From a side's standard-card column to the outer edge of its reinforcement card. */
/** A card lies on its side, so this is how far it reaches along X. */
export const CARD_L = CARD_W * CARD_ASPECT
const CARDS_REACH = CARD_PITCH + CARD_L / 2

/** The standard-card column of a side with no supporters. */
export const MIN_CARD_COLUMN = FRONTLINE_X + SUPPORT_PITCH + CARD_GAP

/**
 * `halfExtentX` for a zero-row battle, so the ground/backdrop still have a sane size and
 * `combatPanLimit` still returns 0 rather than `NaN`.
 */
export const MIN_HALF_EXTENT = MIN_CARD_COLUMN + CARDS_REACH

/** Non-negative integer supporter count from a possibly-ragged fixture array. */
function supportCountAt(counts: readonly number[] | undefined, row: number): number {
  const raw = counts?.[row]
  return raw === undefined ? 0 : Math.max(0, Math.floor(finite(raw, 0)))
}

const SIDES: readonly CombatSide[] = ['opponent', 'viewer']

/** Slack beyond `COMBAT_PAN_MARGIN`, so a battle that was made to fit never offers a pan. */
const FIT_SLACK = 0.02

/** What `visibleHalfWidth` loses at the nearest row's front edge, which is closer to the camera
 *  than the point it aims at. */
function nearRowDepth(rowCount: number, rowPitch: number): number {
  const front = rowZ(rowCount - 1, rowCount, rowPitch) + CARD_W / 2
  return Math.max(0, front - COMBAT_AIM_Z) * Math.cos((COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180)
}

/**
 * The whole battlefield's slot table. **Every** unit, card and highlight in the scene is
 * positioned from this one pure function, so the renderer, the drag hit test and the tests all
 * read the same table.
 * - `rowCount === 0` → `{ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT }`.
 * - `rowCount > MAX_RENDERED_ROWS` → extra rows dropped **and logged** via `console.warn`.
 *
 * The camera only backs off when the tightest spacing is still too wide.
 */
export function combatSlots(layout: CombatLayoutInput, aspect: number): CombatSlotTable {
  const requested = Math.max(0, Math.floor(finite(layout.rowCount, 0)))
  if (requested > MAX_RENDERED_ROWS) {
    console.warn(
      `[combat] battle has ${requested} skirmishes; rendering the first ${MAX_RENDERED_ROWS} ` +
        `(MAX_RENDERED_ROWS). Rows beyond the cap are dropped, not scrolled.`,
    )
  }
  const rowCount = Math.min(requested, MAX_RENDERED_ROWS)
  if (rowCount === 0) {
    return {
      slots: [],
      rowCount: 0,
      rowPitch: ROW_PITCH,
      cardColumn: { viewer: MIN_CARD_COLUMN, opponent: MIN_CARD_COLUMN },
      halfExtentX: MIN_HALF_EXTENT,
      distance: combatCameraDistance(0),
    }
  }

  // Battle-wide, per-side supporter maxima — computed over the RENDERED rows only, so a dropped
  // row's supporters cannot push the visible card columns outward for nothing.
  const maxSupport: Record<CombatSide, number> = { viewer: 0, opponent: 0 }
  for (const side of SIDES) {
    const counts = layout.supportCounts?.[side]
    for (let row = 0; row < rowCount; row++) {
      maxSupport[side] = Math.max(maxSupport[side], supportCountAt(counts, row))
    }
  }

  const mayStagger = rowCount <= STAGGER_MAX_ROWS
  const rowsDistance = combatCameraDistance(rowCount)
  // The depth of staggered rows, which is the deepest a battle that may stagger gets.
  const nearDepth = nearRowDepth(rowCount, mayStagger ? STAGGERED_ROW_PITCH : ROW_PITCH)
  const margin = COMBAT_PAN_MARGIN + FIT_SLACK
  const available =
    visibleHalfWidth(aspect, rowsDistance - nearDepth) - margin - CARDS_REACH - FRONTLINE_X
  const cardColumn: Record<CombatSide, number> = {
    viewer: FRONTLINE_X + supportRoom(maxSupport.viewer, available, mayStagger),
    opponent: FRONTLINE_X + supportRoom(maxSupport.opponent, available, mayStagger),
  }
  const halfExtentX = Math.max(cardColumn.viewer, cardColumn.opponent) + CARDS_REACH
  const distance = Math.min(
    COMBAT_FIT_DISTANCE_MAX,
    Math.max(rowsDistance, (halfExtentX + margin) / visibleHalfWidth(aspect, 1) + nearDepth),
  )
  const staggered = SIDES.some((side) =>
    Array.from({ length: rowCount }, (_, row) =>
      supportCountAt(layout.supportCounts?.[side], row),
    ).some((n) => supportSpacing(n, cardColumn[side] - FRONTLINE_X, mayStagger).z > 0),
  )
  const geometry = {
    rowCount,
    rowPitch: staggered ? STAGGERED_ROW_PITCH : ROW_PITCH,
    cardColumn,
    halfExtentX,
    distance,
  }

  const cardHalf: [number, number] = [(CARD_W * CARD_ASPECT) / 2, CARD_W / 2]
  // Anisotropic, like `cardHalf` above — see `UNIT_SLOT_HALF_Z`'s own comment (THIRD PASS) for why a
  // unit's rendered footprint is NOT a square: `COMBAT_UNIT_FACING`'s render rotation makes the two
  // axes measure two different things about the model, and they were measured separately.
  const unitHalf: [number, number] = [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z]
  const slots: CombatSlot[] = []

  for (let row = 0; row < rowCount; row++) {
    const z = rowZ(row, rowCount, geometry.rowPitch)
    for (const side of SIDES) {
      const sign = sideSign(side)
      const standardX = cardColumn[side]
      slots.push({
        id: `sk${row}-${side}-frontline`,
        row,
        side,
        kind: 'frontline',
        index: 0,
        position: [sign * FRONTLINE_X, 0, z],
        half: unitHalf,
      })
      const supporters = supportCountAt(layout.supportCounts?.[side], row)
      for (let k = 0; k < supporters; k++) {
        slots.push({
          id: `sk${row}-${side}-support-${k}`,
          row,
          side,
          kind: 'support',
          index: k,
          position: supportPosition(geometry, row, side, supporters, k),
          half: unitHalf,
        })
      }
      slots.push({
        id: `sk${row}-${side}-standardCard`,
        row,
        side,
        kind: 'standardCard',
        index: 0,
        position: [sign * standardX, 0, z],
        half: cardHalf,
      })
      slots.push({
        id: `sk${row}-${side}-reinforcementCard`,
        row,
        side,
        kind: 'reinforcementCard',
        index: 0,
        position: [sign * (standardX + CARD_PITCH), 0, z],
        half: cardHalf,
      })
    }
  }

  return { slots, ...geometry }
}

/**
 * ⚠ — this file's "aspect handling" is confined to the ray's X term below (`right[…] * ndcX *
 * tanHalfFov * safeAspect`). The Y term (`up[…] * ndcY * tanHalfFov`) has no `aspect` factor at
 * all, and neither does `combatCameraPosition`/`combatCameraTarget`/`combatCameraDistance`
 * above.
 */

/**
 * The ground-plane (`y = 0`) point a normalized canvas position lands on — the exact inverse of
 * `combatCameraPosition`/`combatCameraTarget`'s projection. Because the camera is fixed and
 * known this is closed-form, **not** a raycast against a live camera: there is no camera
 * registry and it is unit-testable with no canvas at all.
 */
export function combatGroundPoint(
  x: number,
  y: number,
  aspect: number,
  panX: number,
  distance: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  const target = combatCameraTarget(panX, aimZ)
  const camera = combatCameraPosition(panX, distance, aimZ)
  const forward = normalize(sub(target, camera))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)

  const tanHalfFov = Math.tan((COMBAT_CAMERA_FOV * Math.PI) / 360)
  const ndcX = finite(x, 0.5) * 2 - 1
  const ndcY = 1 - finite(y, 0.5) * 2 // NDC +y is UP; the normalized canvas pair measures DOWN
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1

  const ray = normalize([
    forward[0] + right[0] * ndcX * tanHalfFov * safeAspect + up[0] * ndcY * tanHalfFov,
    forward[1] + right[1] * ndcX * tanHalfFov * safeAspect + up[1] * ndcY * tanHalfFov,
    forward[2] + right[2] * ndcX * tanHalfFov * safeAspect + up[2] * ndcY * tanHalfFov,
  ])

  if (ray[1] >= -1e-6) return target
  const t = -camera[1] / ray[1]
  return [camera[0] + ray[0] * t, 0, camera[2] + ray[2] * t]
}

/**
 * Mirrors `hud/common/dnd/snapRegistry.ts`'s `nearestSnap` for WORLD space: the slot whose
 * position is nearest `point` on the ground plane and within `radius`, or `null`.
 *
 * Distance is measured on the ground plane only (x and z); a slot's `y` is always 0 and a drag
 * point's height is meaningless to the hit test.
 */
export function nearestSlot(
  point: { x: number; z: number },
  slots: CombatSlot[],
  radius: number,
): CombatSlot | null {
  const px = finite(point.x, 0)
  const pz = finite(point.z, 0)
  const maxSq = Math.max(0, finite(radius, 0)) ** 2
  let best: CombatSlot | null = null
  let bestSq = Infinity
  for (const slot of slots) {
    const dx = px - slot.position[0]
    const dz = pz - slot.position[2]
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      best = slot
    }
  }
  return best
}

/**
 * Half the world width the camera can see at the ground plane, at this distance and aspect.
 *
 * Independent of the elevation, because azimuth is 0: the camera's right vector is exactly `+X`,
 * so the horizontal half-extent of the frustum at the aim depth is `d * tan(fov/2) * aspect`
 * with no tilt correction at all.
 */
export function visibleHalfWidth(aspect: number, distance: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  return safeDistance(distance) * Math.tan((COMBAT_CAMERA_FOV * Math.PI) / 360) * safeAspect
}

/** How far the camera may travel each way. */
export function combatPanLimit(halfExtentX: number, aspect: number, distance: number): number {
  const half = Math.max(0, finite(halfExtentX, MIN_HALF_EXTENT))
  return Math.max(0, half + COMBAT_PAN_MARGIN - visibleHalfWidth(aspect, distance))
}
