/**
 * The galaxy-layout derivation (Stream A's spike — docs 01 §1.2).
 *
 * The wire `PlayerView` carries NO geometry: no planet grid positions, no rotations. The engine
 * derives orientation itself (a BFS over the placement routes) and never stores it. This module
 * mirrors that derivation on the client, purely from the routes, so the existing `src/scene/**`
 * render tree can position and rotate the real galaxy exactly as it does the mock fixtures.
 *
 * Pure and deterministic: same input ⇒ same output; unknown planets and inconsistent forced
 * routes are recorded as diagnostics, never thrown. No React, no I/O, no store access, and — per
 * the `src/live/**` import boundary — no import of anything under `src/scene/`. The grid deltas
 * below are hand-kept CONSISTENT with `src/scene/constants.ts` `DIRECTION_AXIS` (asserted by
 * `galaxyLayout.test.ts`), and the `rotationY` sign is proven against `AreaMarkers.tsx`'s
 * `rotateY` convention in that same test — not guessed.
 */
import type { NavigationRoute, RouteId, Side } from 'sc-console/core'
import type { Direction } from '../../engine/types'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import { engineToUiPlanetId } from './planetIdMap'

// ── conventions (docs 01 §1.2) ────────────────────────────────────────────────
// Engine printed `Side` → ui `Direction`. Pinned forever by planetIdMap.test.ts.
// [Iteration 7, Stream B, doc 03 §4] Exported (was module-private) so the Setup planet-placement
// ghost derivation (`live/setupPlacementGhosts.ts`) reads the SAME table this module derives the
// real layout from, rather than transcribing a second copy of it.
export const SIDE_TO_DIR: Record<Side, Direction> = {
  NORTH: 'U',
  EAST: 'R',
  SOUTH: 'D',
  WEST: 'L',
}

// The 4-cycle the quarter-turn arithmetic rotates through. One positive quarter-turn maps
// U→R→D→L→U — this is exactly the cycle a `rotationY = -quarterTurns·π/2` produces under
// three's RotationY (see the rotation-sign test). Do NOT reorder.
const DIR_CYCLE: readonly Direction[] = ['U', 'R', 'D', 'L']
const DIR_INDEX: Record<Direction, number> = { U: 0, R: 1, D: 2, L: 3 }

// Grid step per WORLD-frame direction, in {x: col, z: row}. MUST match `DIRECTION_AXIS`
// (src/scene/constants.ts): U=(0,-1), R=(+1,0), D=(0,+1), L=(-1,0). Kept as a local literal
// because src/live/** may not import from src/scene/** — the test asserts the two agree.
const DIR_DELTA: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  R: { x: 1, z: 0 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
}

/** Rotate a direction by `quarterTurns` around the U→R→D→L cycle (4-cycle arithmetic). */
export function rotateDirection(dir: Direction, quarterTurns: number): Direction {
  const i = (DIR_INDEX[dir] + quarterTurns) % 4
  return DIR_CYCLE[(i + 4) % 4]
}

/** The direction opposite `dir` (a half-turn). */
export function oppositeDirection(dir: Direction): Direction {
  return DIR_CYCLE[(DIR_INDEX[dir] + 2) % 4]
}

/** Quarter-turns making `from` land on `to` (0..3). */
export function turnsBetween(from: Direction, to: Direction): number {
  return (DIR_INDEX[to] - DIR_INDEX[from] + 4) % 4
}

/** three.js RotationY (radians) for a whole number of quarter-turns. Sign proven in the test. */
export function rotationYForQuarterTurns(quarterTurns: number): number {
  const r = -quarterTurns * (Math.PI / 2)
  return r === 0 ? 0 : r // normalize -0 → 0 (stable equality + serialization)
}

// ── output shapes ─────────────────────────────────────────────────────────────

export interface PlanetPlacement {
  /** Coarse grid cell, {x: col, z: row} — fed straight to `gridToWorld`. */
  pos: { x: number; z: number }
  /** Quarter-turns (0..3) applied to the printed model to seat it on the board. */
  quarterTurns: number
  /** three.js Y rotation in radians (== `rotationYForQuarterTurns(quarterTurns)`). */
  rotationY: number
  /** The planet's PRINTED connector set (from the manifest) — selects the `World*.obj`. */
  printedDirections: Direction[]
  /** Printed connectors carrying NO normal route (dangling stubs) — half-disc markers. */
  zAxisStubs: Direction[]
}

export interface ZAxisRouteEnd {
  uiPlanetId: string
  /** The PRINTED direction (local/model frame — NOT yet world-rotated) this end attaches to. */
  direction: Direction
  /** Which end of the route this is: the major (larger) end carries a transport (`MOB-BG-110`). */
  end: 'major' | 'minor'
}

export interface ZAxisRouteGeometry {
  id: RouteId
  /** Both ends that resolved to a known, placed ui planet — 1 or 2 entries. An end whose engine
   *  planet is unknown/unplaced is OMITTED here (with a diagnostic), not defaulted; the other end
   *  (if resolvable) is still emitted so a marker still renders on that side. */
  ends: ZAxisRouteEnd[]
}

export interface GalaxyLayout {
  /** ui/manifest planet id → its derived placement. */
  planets: ReadonlyMap<string, PlanetPlacement>
  /** One `[uiPlanetIdA, uiPlanetIdB]` per NormalRoute, in wire endpoint (a, b) order. */
  connections: [string, string][]
  /** ui route/snap id → wire `RouteId` (normal: `route-<a>-<b>`; z-axis: `zaxis-<planet>-<d>`).
   *  A z-axis route has TWO entries here, one per end's snap id, because a player can drop or
   *  click on either end and both must resolve to the route (sc-boardgame/ui-browser#28: a
   *  transport dropped on the minor end used to fail with "unknown route"). */
  routeIdByUiRoute: ReadonlyMap<string, number>
  /** wire `RouteId` → ONE ui route/snap id. Not a full inverse of `routeIdByUiRoute`: for a
   *  z-axis route it is the MAJOR end's snap id, the one stub a transport is drawn on
   *  (`MOB-BG-110`). Never read endpoints off it — use `zAxisRoutes` for both ends. */
  uiRouteByRouteId: ReadonlyMap<number, string>
  /** One entry per ZAxisRoute with at least one end resolved — BOTH ends' ui planet id +
   *  printed direction + which end it is. Consumed by `projectView.ts` to populate each planet's
   *  `PlanetState.zAxisRouteMarkers` (color assignment lives in `zAxisColors.ts`, kept out of
   *  this module since it is pure geometry, not color policy). */
  zAxisRoutes: ZAxisRouteGeometry[]
  /** Non-fatal problems encountered (unknown planets, inconsistent forced routes, provisional
   *  placement). Empty on a clean, fully-connected galaxy. */
  diagnostics: string[]
}

// ── id conventions (mirrors scene/map/routes.ts + scene/map/zAxis.ts) ─────────
/** Normal-route ui id — matches `routeSnappoints`' `route-<a>-<b>` (connections' a/b order). */
export function uiRouteId(uiA: string, uiB: string): string {
  return `route-${uiA}-${uiB}`
}
/** Z-axis stub snap id — matches `zAxisSnapId(planetId, d)` = `zaxis-<planet>-<d>`. */
export function zAxisSnapId(uiPlanetId: string, d: Direction): string {
  return `zaxis-${uiPlanetId}-${d}`
}

// ── internal working state ────────────────────────────────────────────────────
/** One planet's grid cell + rotation, mid-derivation. [Iteration 7, Stream B] Exported alongside
 *  {@link placeNeighbour} so a caller outside this module can name that function's argument and
 *  result types without restating them. */
export interface Placed {
  x: number
  z: number
  quarterTurns: number
}

type NormalRoute = Extract<NavigationRoute, { '@kind': 'NormalRoute' }>
type ZAxisRoute = Extract<NavigationRoute, { '@kind': 'ZAxisRoute' }>

/**
 * Derive the galaxy layout from the wire routes and the set of placed engine planet ids.
 *
 * NormalRoutes are processed in ascending `RouteId` order — creation order replays placement
 * order (the anchoring route first, then any forced `GAL-BG-060` extras). The first route
 * anchors its first endpoint at grid (0,0), rotation 0; every later placement steps from an
 * already-positioned neighbour's WORLD-frame side and rotates the new planet so its printed
 * connector faces back.
 */
export function deriveGalaxyLayout(
  routes: readonly NavigationRoute[],
  placedEnginePlanetIds: readonly string[],
): GalaxyLayout {
  const diagnostics: string[] = []
  const positioned = new Map<string, Placed>() // ui id → placement

  const normalRoutes: NormalRoute[] = routes
    .filter((r): r is NormalRoute => r['@kind'] === 'NormalRoute')
    .sort((a, b) => a.id - b.id)
  const zAxisRoutes: ZAxisRoute[] = routes.filter(
    (r): r is ZAxisRoute => r['@kind'] === 'ZAxisRoute',
  )

  // ui planet id → set of PRINTED directions consumed by a normal route (for stub derivation).
  const usedPrintedDirs = new Map<string, Set<Direction>>()
  const noteUsed = (uiId: string, d: Direction) => {
    let s = usedPrintedDirs.get(uiId)
    if (!s) {
      s = new Set<Direction>()
      usedPrintedDirs.set(uiId, s)
    }
    s.add(d)
  }

  const connections: [string, string][] = []
  const routeIdByUiRoute = new Map<string, number>()
  const uiRouteByRouteId = new Map<number, string>()

  // ── normal routes: position + rotate + connections ──────────────────────────
  for (const route of normalRoutes) {
    const pUi = engineToUiPlanetId(route.a.planet)
    const qUi = engineToUiPlanetId(route.b.planet)
    if (!pUi) {
      diagnostics.push(
        `route ${route.id}: unknown planet '${route.a.planet}' (not in planet manifest) — skipped`,
      )
      continue
    }
    if (!qUi) {
      diagnostics.push(
        `route ${route.id}: unknown planet '${route.b.planet}' (not in planet manifest) — skipped`,
      )
      continue
    }
    const dirP = SIDE_TO_DIR[route.a.side]
    const dirQ = SIDE_TO_DIR[route.b.side]
    noteUsed(pUi, dirP)
    noteUsed(qUi, dirQ)

    // record connection + route-id maps in wire (a, b) order.
    const rid = uiRouteId(pUi, qUi)
    connections.push([pUi, qUi])
    routeIdByUiRoute.set(rid, route.id)
    uiRouteByRouteId.set(route.id, rid)

    // anchor: only possible for the very first route touching two unplaced planets.
    if (!positioned.has(pUi) && !positioned.has(qUi)) {
      positioned.set(pUi, { x: 0, z: 0, quarterTurns: 0 })
    }

    const pPos = positioned.get(pUi)
    const qPos = positioned.get(qUi)

    if (pPos && !qPos) {
      positioned.set(qUi, placeNeighbour(pPos, dirP, dirQ))
    } else if (qPos && !pPos) {
      positioned.set(pUi, placeNeighbour(qPos, dirQ, dirP))
    } else if (pPos && qPos) {
      // a forced GAL-BG-060 extra (both already positioned) — consistency check only.
      const d = checkConsistency(route.id, pPos, dirP, qPos, dirQ)
      if (d) diagnostics.push(d)
    }
  }

  // ── z-axis routes: both ends → snap id map, majorEnd ← route id, PLUS both-ends geometry ──────
  const zAxisRoutesOut: ZAxisRouteGeometry[] = []
  for (const route of zAxisRoutes) {
    const majorUi = engineToUiPlanetId(route.majorEnd.planet)
    const minorUi = engineToUiPlanetId(route.minorEnd.planet)

    if (!majorUi) {
      diagnostics.push(
        `z-axis route ${route.id}: unknown major planet '${route.majorEnd.planet}' — skipped`,
      )
    } else {
      // A z-axis route does NOT consume a printed stub (docs 01 §1.2: a stub may carry a z-axis
      // route and still renders as a stub), so it is deliberately not fed to `noteUsed`.
      const snapId = zAxisSnapId(majorUi, SIDE_TO_DIR[route.majorEnd.side])
      routeIdByUiRoute.set(snapId, route.id)
      uiRouteByRouteId.set(route.id, snapId)
    }
    if (!minorUi) {
      diagnostics.push(
        `z-axis route ${route.id}: unknown minor planet '${route.minorEnd.planet}' — skipped that end`,
      )
    } else {
      // The minor end resolves to the same route, but only in this direction: `uiRouteByRouteId`
      // keeps naming the major end (#28).
      routeIdByUiRoute.set(zAxisSnapId(minorUi, SIDE_TO_DIR[route.minorEnd.side]), route.id)
    }

    const ends: ZAxisRouteEnd[] = []
    if (majorUi) ends.push({ uiPlanetId: majorUi, direction: SIDE_TO_DIR[route.majorEnd.side], end: 'major' })
    if (minorUi) ends.push({ uiPlanetId: minorUi, direction: SIDE_TO_DIR[route.minorEnd.side], end: 'minor' })
    if (ends.length > 0) zAxisRoutesOut.push({ id: route.id, ends })
  }

  // ── assemble per-planet placements for every placed planet ──────────────────
  const planets = new Map<string, PlanetPlacement>()
  const emit = (uiId: string, placed: Placed) => {
    const manifest = PLANET_MANIFEST_BY_ID.get(uiId)
    const printedDirections = manifest ? [...manifest.directions] : []
    const used = usedPrintedDirs.get(uiId) ?? new Set<Direction>()
    const zAxisStubs = printedDirections.filter((d) => !used.has(d))
    planets.set(uiId, {
      pos: { x: placed.x, z: placed.z },
      quarterTurns: placed.quarterTurns,
      rotationY: rotationYForQuarterTurns(placed.quarterTurns),
      printedDirections,
      zAxisStubs,
    })
  }

  const provisional = nextProvisionalCell(positioned)
  for (const engineId of placedEnginePlanetIds) {
    const uiId = engineToUiPlanetId(engineId)
    if (!uiId) {
      diagnostics.push(`placed planet '${engineId}' is unknown (not in planet manifest) — skipped`)
      continue
    }
    if (planets.has(uiId)) continue
    const placed = positioned.get(uiId)
    if (placed) {
      emit(uiId, placed)
    } else {
      // No route reached this planet yet (early Setup, before it is connected). Lay it out on a
      // provisional row so it still renders; flagged so callers know it is not route-derived.
      const cell = provisional.next()
      emit(uiId, { x: cell.x, z: cell.z, quarterTurns: 0 })
      diagnostics.push(
        `planet '${uiId}' has no navigation route yet — placed provisionally at (${cell.x}, ${cell.z})`,
      )
    }
  }
  // Also emit any positioned planet that wasn't in placedEnginePlanetIds (defensive; routes
  // should only ever reference placed planets).
  for (const [uiId, placed] of positioned) {
    if (!planets.has(uiId)) emit(uiId, placed)
  }

  return {
    planets,
    connections,
    routeIdByUiRoute,
    uiRouteByRouteId,
    zAxisRoutes: zAxisRoutesOut,
    diagnostics,
  }
}

/**
 * Step from `base` along its printed `baseSide`, seating the neighbour so its printed
 * `neighbourSide` faces back toward `base`.
 *
 * BOTH side arguments are in the PRINTED (tile-local) frame — the same frame `NavigationRoute`'s
 * `RouteEndpoint.side` and `Command.PlacePlanet.Attachment`'s two side components use. The
 * rotation into the world/compass frame happens on the FIRST line below
 * (`rotateDirection(baseSide, base.quarterTurns)`); pre-rotating `baseSide` at a call site would
 * apply `base.quarterTurns` twice and silently place the neighbour on the wrong side of the
 * existing planet. (Doc 03 §4 of iteration 7 literally instructs a caller to pre-rotate — it is
 * wrong, and `setupPlacementGhosts.test.ts`'s round-trip property is the test that says so.)
 *
 * Pure. [Iteration 7, Stream B, doc 03 §4] Exported (was module-private) so the Setup ghost
 * preview positions a not-yet-placed planet with THE VERY FUNCTION the next re-seed's
 * `deriveGalaxyLayout` will position it with — the ghost is the same computation on the same
 * inputs, never a second implementation that could drift.
 */
export function placeNeighbour(base: Placed, baseSide: Direction, neighbourSide: Direction): Placed {
  const worldSideBase = rotateDirection(baseSide, base.quarterTurns)
  const delta = DIR_DELTA[worldSideBase]
  const quarterTurns = turnsBetween(neighbourSide, oppositeDirection(worldSideBase))
  return { x: base.x + delta.x, z: base.z + delta.z, quarterTurns }
}

/** For a both-ends-positioned route, verify grid-adjacency + facing; return a diagnostic string
 *  on disagreement, or `undefined` if consistent. Never throws. */
function checkConsistency(
  routeId: number,
  pPos: Placed,
  dirP: Direction,
  qPos: Placed,
  dirQ: Direction,
): string | undefined {
  const worldSideP = rotateDirection(dirP, pPos.quarterTurns)
  const worldSideQ = rotateDirection(dirQ, qPos.quarterTurns)
  const delta = DIR_DELTA[worldSideP]
  const expectedX = pPos.x + delta.x
  const expectedZ = pPos.z + delta.z
  const adjacent = qPos.x === expectedX && qPos.z === expectedZ
  const facing = worldSideQ === oppositeDirection(worldSideP)
  if (adjacent && facing) return undefined
  return (
    `forced route ${routeId}: endpoints disagree with prior placement ` +
    `(adjacent=${adjacent}, facing=${facing}) — expected neighbour at (${expectedX}, ${expectedZ}), ` +
    `found (${qPos.x}, ${qPos.z})`
  )
}

/** A deterministic generator of free provisional cells on a row past the positioned cluster. */
function nextProvisionalCell(positioned: ReadonlyMap<string, Placed>): { next(): { x: number; z: number } } {
  const occupied = new Set<string>()
  let maxRow = Number.NEGATIVE_INFINITY
  for (const p of positioned.values()) {
    occupied.add(`${p.x},${p.z}`)
    if (p.z > maxRow) maxRow = p.z
  }
  const row = positioned.size === 0 ? 0 : maxRow + 2
  let col = 0
  return {
    next() {
      while (occupied.has(`${col},${row}`)) col++
      const cell = { x: col, z: row }
      occupied.add(`${col},${row}`)
      col++
      return cell
    },
  }
}
