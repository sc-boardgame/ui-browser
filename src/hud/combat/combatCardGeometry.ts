import { CARD_ASPECT } from '../common/cardGeometry'
import { CARD_W, sideSign } from './combatSceneLayout'
import type { CombatSide } from './combatTypes'

/**
 * [Iteration 8, G.2 — doc 10 §2.3/H8] The placed card's own IN-PLANE rotation about Y, applied by an
 * OUTER wrapper group (never `CardMarker`'s `rotationY` — see this file's header CORRECTION for why,
 * and for the numeric verification of the sign below). Exported so K.3's card drag-ghost can reuse it
 * rather than re-deriving a rotation.
 *
 * > **CORRECTION (Iteration 8, defect fix — "all cards need to be rotated 180 degrees").** G.2's own
 * > derivation built the real nested-group `three` transform and measured `-sideSign(side) * π/2` as
 * > the sign that lands each side's top edge "toward its owner." That derivation was internally
 * > consistent, but the maintainer has now looked at the RENDERED result and every card is upside
 * > down. The maintainer's live observation wins over the earlier derivation (some step between the
 * > measured local axis and the actual on-screen "up" direction of the card's ART — as opposed to its
 * > geometric top edge — was wrong; the geometry-only measurement can't see which way the texture's
 * > printed content faces). The fix is the sign flip a 180° correction always is: `cardSpin` now
 * > returns `+sideSign(side) * π/2` instead of `-sideSign(side) * π/2`.
 *
 * `+sideSign(side) * Math.PI / 2`: `cardSpin('viewer') === +Math.PI / 2`,
 * `cardSpin('opponent') === -Math.PI / 2` — pinned as a regression test so a future `sideSign` flip
 * is caught here too.
 *
 * ⚠ A 180° rotation does NOT change a rectangle's footprint (it occupies the same extent turned
 * end-for-end), so this fix touches ONLY the sign here — `CARD_LOCAL_HALF` below, `cardHalf` and
 * `sideHalfExtentX` in the frozen `combatSceneLayout.ts`, and every position math in this file and
 * its callers, are all unchanged.
 */
export function cardSpin(side: CombatSide): number {
  return sideSign(side) * (Math.PI / 2)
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

/**
 * [post-G.2 live-review fix — "the card slots for friendly combat cards are still vertical", doc 10
 * §2.3's CORRECTION] The card's LOCAL (pre-rotation) footprint half-extents, `[x, z]` — what
 * `CardMarker`'s own flattened-but-unspun quad occupies BEFORE the outer `cardSpin(side)` rotation
 * swaps the axes. A ±90° in-plane rotation swaps X and Z extents, so this is deliberately the SWAPPED
 * pair of `combatSceneLayout.ts`'s `cardHalf` (the POST-rotation WORLD footprint that `slot.half`
 * carries, and that the drop hit test / highlight ring / click target all read):
 *
 * ```
 * cardHalf         = [CARD_W * CARD_ASPECT / 2, CARD_W / 2]   // world, post-rotation
 * CARD_LOCAL_HALF   = [CARD_W / 2, CARD_W * CARD_ASPECT / 2]   // local, pre-rotation
 * ```
 *
 * Matches `CardMarker`'s own width/height derivation exactly: `width` is the LOCAL X extent fed into
 * `<planeGeometry>`, and `height = width / aspect` converges on `width * CARD_ASPECT` once the real
 * texture loads (`CardMarker.tsx`'s own header measured this to four decimal places) — i.e. the local
 * quad is `CARD_W` wide and `CARD_W * CARD_ASPECT` tall, portrait, precisely this tuple.
 *
 * Exported so `CombatCardSlots.tsx`'s filled-card wrapper (`CardSlotMarker`'s `width`) and its
 * empty-slot outline (`EmptyCardOutline`'s rectangle) build from the SAME two numbers, wrapped in the
 * SAME `rotation={[0, cardSpin(side), 0]}` outer group — so the two can never independently drift the
 * way they did before this fix (the outline used `slot.half` directly with no rotation at all; the
 * filled card is now the only thing that needs an axis conversion, and both share this constant so a
 * future retune of `CARD_W`/`CARD_ASPECT` cannot desync them again).
 */
export const CARD_LOCAL_HALF: [number, number] = [CARD_W / 2, (CARD_W * CARD_ASPECT) / 2]
