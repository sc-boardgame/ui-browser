import { CARD_ASPECT } from '../common/cardGeometry'
import { CARD_W, sideSign } from './combatSceneLayout'
import type { CombatSide } from './combatTypes'

/** The placed card's own IN-PLANE rotation about Y, applied by an OUTER wrapper group. */
export function cardSpin(side: CombatSide): number {
  return sideSign(side) * (Math.PI / 2)
}

/**
 * Lift above the `y = 0` ground plane (`CombatBackdrop`'s ground mesh sits exactly there) so a
 * card never z-fights with it — z-fighting is the exact visual signature of "clips through the
 * ground" (two exactly coplanar meshes; the depth TEST ties, so `renderOrder` alone does
 * nothing).
 */
export const CARD_PLANE_LIFT = 0.01

/**
 * The card's LOCAL (pre-rotation) footprint half-extents, `[x, z]` — what `CardMarker`'s own
 * flattened-but-unspun quad occupies BEFORE the outer `cardSpin(side)` rotation swaps the axes.
 */
export const CARD_LOCAL_HALF: [number, number] = [CARD_W / 2, (CARD_W * CARD_ASPECT) / 2]
