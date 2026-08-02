import { sideSign } from './combatSceneLayout'
import type { CombatSide } from './combatTypes'

/**
 * [Iteration 8, G.2 — doc 10 §2.3/H8] The placed card's own IN-PLANE rotation about Y, applied by an
 * OUTER wrapper group (never `CardMarker`'s `rotationY` — see this file's header CORRECTION for why,
 * and for the numeric verification of the sign below). Exported so K.3's card drag-ghost can reuse it
 * rather than re-deriving a rotation.
 *
 * `-sideSign(side) * Math.PI / 2`: `cardSpin('viewer') === -Math.PI / 2`,
 * `cardSpin('opponent') === +Math.PI / 2` — pinned as a regression test so a future `sideSign` flip
 * is caught here too.
 */
export function cardSpin(side: CombatSide): number {
  return -sideSign(side) * (Math.PI / 2)
}

/**
 * [Iteration 8, G.2 — doc 10 §2.6, item 6] Lift above the `y = 0` ground plane (`CombatBackdrop`'s
 * ground mesh sits exactly there) so a card never z-fights with it — z-fighting is the exact visual
 * signature of "clips through the ground" (two exactly coplanar meshes; the depth TEST ties, so
 * `renderOrder` alone does nothing). Reused for BOTH the filled card's wrapper group (below) and this
 * outline, so the two can never drift into different heights the way C.2's live-smoke defect once let
 * their WIDTHS drift — one constant, two call sites, provably in sync.
 */
export const CARD_PLANE_LIFT = 0.01
