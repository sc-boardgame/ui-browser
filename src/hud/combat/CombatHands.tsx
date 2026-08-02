/**
 * CombatHands — band 5: both players' hands (doc 05 §4).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **C.3** owns this file, `CombatHands.css` and
 * `combatHandConfig.ts`.
 *
 * The ask: *"At the bottom of the screen there is the card hand of both players (left side hidden /
 * only backsides, right side normal card hand)."* Two clusters in one band.
 *
 * ## Right — the viewer's hand
 *
 * Real faces via `hud/common/Card.tsx`, which already handles art, the data-driven `[PLACEHOLDER]`
 * face for an art-less card, the click-to-enlarge portal and the `enlargeAnchor` prop.
 * **Reuse `<Card>`. Do not build a second card component** — hookup guide §1.5 is explicit, and
 * Iteration 7's *"the agents completely recreated a staging area instead of reusing it"* is what
 * strengthened that rule (H4).
 *
 * Pass `enlargeAnchor` so an enlarged card grows **upward into band 3's free space** rather than
 * off the bottom of the screen — the exact problem `cardEnlargeAnchor.ts` was added to solve.
 *
 * ## Left — the opponent's hand
 *
 * `<CardBack>` × N, same fan geometry **mirrored** (negate `translateX` and `rotateDeg`), using the
 * opponent's leader back art — `<CardBack>` already takes `artOverride` for exactly this. `N` comes
 * from `hands.opponentCount`; the viewport must never try to render opposing card identities, which
 * it cannot see. Rendering N backs is the only honest option and happens to be exactly what the ask
 * asks for.
 *
 * ## The fan
 *
 * Reuse `hud/common/handLayout.ts`'s `computeHandLayout` **as a function**, with the combat-local
 * `COMBAT_HAND_CONFIG` — `DEFAULT_HAND_CONFIG` is tuned for the bottom bar's ~8vw slot and is
 * deliberately *"not meant to be readable at rest or on hover"*, while here the hand is the
 * player's primary instrument with a full 15vh band. One config object, no new layout maths, and
 * `handLayout.ts` is untouched.
 *
 * ## Not in band 5, deliberately (doc 05 §4.3)
 *
 * No draw pile, no discard pile, no deck count: the only thing that would make a deck *interactive*
 * is `BTL-BG-080`'s play-from-deck, which is step-6 command work and out of scope. A decorative
 * pile invites the reviewer to ask why clicking it does nothing.
 *
 * Cards are **not draggable this iteration**. The seam is a second `payload.kind` on the same
 * controller (doc 04 §1) — not a second controller.
 */
export function CombatHands() {
  return null
}
