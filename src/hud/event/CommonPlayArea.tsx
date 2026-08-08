/**
 * CommonPlayArea — the ownerless common play area (R-B, doc
 * `.../iteration12/03-new-surfaces.md` §2 / §2.2). The maintainer's ruling, verbatim: *"…this is
 * not yet implemented — for now just display the 'common play area' cards in the top left corner
 * of the map (only when there is actually something in the common playarea)."*
 *
 * **DISPLAY ONLY.** This is a display, not a claim that the common play area is modelled — R-B
 * says so explicitly ("not yet implemented"). It reads `LocalPlayerState.eventCardsInCommonPlay`
 * (the SAME contract `eventCardsInHand`/`playAreaTechnologies` document: this says what art to
 * draw, never a legality claim) and renders nothing else. It is deliberately **not clickable**
 * this iteration, even though The End Draws Near can target a common-area card: those clicks go
 * through R-A's opponents'-play-area picker (a later milestone), which shows *targets*. Two
 * clickable surfaces for one choice is the display-side form of the H8 two-surfaces defect this
 * milestone's own projection split (see `eventCardsInCommonPlay`'s own doc comment in
 * `engine/types.ts`, and the allowlist edit in `projectView.ts`) exists to avoid.
 *
 * **`data-event-card-surface` judgement call: NOT applied.** That marker exists so the
 * `EventCardTray`'s click-away effect (`pointerdown` outside the tray) does not clear a live
 * selection out from under a surface the player is mid-click on (H1) — it only matters for a
 * surface that itself participates in, or must survive, the tray's selection lifecycle. This
 * component sets no selection, clears none, and has no click handler at all, so there is nothing
 * for the tray's click-away to threaten here.
 *
 * **Empty gate**: renders `null` when there is nothing in the common play area — R-B says so
 * explicitly ("only when there is actually something..."), and it is also the honest gate: an
 * always-present empty box would state "there is a common play area and it is empty" every round
 * of every game, which is noise (the same argument `EventCardTray`'s own phase gate makes).
 *
 * **Mount**: `HudOverlay.tsx`, unconditionally, self-gating to `null` — same discipline as
 * `EventCardTray`/`EventCardStaging`/`SetupStaging`.
 */
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { Card } from '../common/Card'
import { CARD_W_COMMON_PLAY } from '../common/cardSizes'
import './CommonPlayArea.css'

// A single stable reference for the "absent" case — the shipped mount-safety regression class
// (`SetupStaging.test.tsx`'s own header, `EventCardTray.tsx`'s `EMPTY_EVENT_CARDS_IN_HAND` in
// `liveReact.ts`): an inline `?? []` mints a NEW array on every `getSnapshot` call while the field
// is absent, and zustand's `useSyncExternalStore`-backed selector treats that as "the store
// changed" forever, which is an infinite render loop the instant this is mounted unconditionally
// (as `HudOverlay.tsx` does). Module-level `const` so the reference never changes.
const EMPTY_COMMON_PLAY_CARDS: readonly CardId[] = []

export function CommonPlayArea() {
  const cards = useGameStore((s) => s.localPlayer.eventCardsInCommonPlay ?? EMPTY_COMMON_PLAY_CARDS)

  if (cards.length === 0) return null

  return (
    <div className="common-play-area" aria-label="Common play area">
      {cards.map((id) => (
        <Card key={id} id={id} width={CARD_W_COMMON_PLAY} />
      ))}
    </div>
  )
}
