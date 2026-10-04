/**
 * Pure size + placement math for the Brood War board tokens drawn on an area beside its base:
 * Tactical Mastery's special conquest-point token and the Defend order's guard token
 * (`BoardTokenMarkers.tsx`), plus the mind-control coin drawn under a controlled figure
 * (`UnitModel.tsx`). Three-independent, like `depletionMarkerGeometry.ts`, so it is directly
 * unit-testable.
 *
 * An area's centroid already holds its base or installation, and the depletion marker sits to its
 * right (`DEPLETION_MARKER_OFFSET`, +x). These two take the other free sides of the same centroid —
 * the conquest-point token to the LEFT, guard tokens BELOW (+z, toward the camera) — so all four can
 * share one area without covering each other. Several guard tokens in one area (one per defending
 * player) fan out to the right from there.
 */
import { PLANET_DISC_RADIUS } from '../../constants'
import { TRANSPORT_COIN_DIAMETER } from '../../sceneConstants'

/** The conquest-point coin's scale against a transport coin (`CoinMarker`'s `scale`). A touch
 *  smaller: it is a scoring flag beside a base, not a piece that moves. */
export const CONQUEST_POINT_TOKEN_SCALE = 0.8
/** Its world diameter — what the staging tile frames. */
export const CONQUEST_POINT_TOKEN_DIAMETER = TRANSPORT_COIN_DIAMETER * CONQUEST_POINT_TOKEN_SCALE
export const CONQUEST_POINT_TOKEN_OFFSET = { x: -PLANET_DISC_RADIUS * 0.19, z: 0 }

/** The Defend order coin (staging tile and drag ghost only — it never stays on the board), the
 *  conquest-point coin's size: both are order-token-sized cardboard coins. */
export const DEFEND_ORDER_COIN_SCALE = CONQUEST_POINT_TOKEN_SCALE
export const DEFEND_ORDER_COIN_DIAMETER = TRANSPORT_COIN_DIAMETER * DEFEND_ORDER_COIN_SCALE

/** The guard token's widest span — the depletion marker's size class. */
export const GUARD_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.17
export const GUARD_TOKEN_OFFSET = { x: 0, z: PLANET_DISC_RADIUS * 0.17 }
/** How far each further guard token in the same area steps to the right. */
export const GUARD_TOKEN_STEP = GUARD_TOKEN_SIZE * 1.1

/**
 * The mind-control marker is drawn UNDER a controlled figure (`UnitModel`'s `mindControlArt`), on the
 * shared coin model, sized like the hero token (`heroTokenGeometry.ts`) so its printed rim shows
 * around the figure's own base — and a little larger when the figure is ALSO a hero, so the two
 * stacked tokens both stay readable. `coin8.obj` is 0.051 times as thick as it is wide (measured off
 * its vertices: y −0.0596..0.0426 against x −1..1), which is how far the figure is lifted.
 */
export const COIN_THICKNESS_RATIO = 0.051
export const MIND_CONTROL_UNDER_HERO_MARGIN = 1.25

/** `CoinMarker` scale and the figure's lift for a mind-control coin of `radius` (unit frame). */
export function mindControlCoin(radius: number): { scale: number; lift: number } {
  const diameter = 2 * radius
  return { scale: diameter / TRANSPORT_COIN_DIAMETER, lift: diameter * COIN_THICKNESS_RATIO }
}

export function conquestPointTokenPosition(local: { x: number; z: number }, tokenY: number): [number, number, number] {
  return [local.x + CONQUEST_POINT_TOKEN_OFFSET.x, tokenY, local.z + CONQUEST_POINT_TOKEN_OFFSET.z]
}

/** `nth` is the token's 0-based position among the guard tokens in the same area. */
export function guardTokenPosition(
  local: { x: number; z: number },
  tokenY: number,
  nth: number,
): [number, number, number] {
  return [local.x + GUARD_TOKEN_OFFSET.x + nth * GUARD_TOKEN_STEP, tokenY, local.z + GUARD_TOKEN_OFFSET.z]
}
