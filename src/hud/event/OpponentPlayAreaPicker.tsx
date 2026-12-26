/**
 * OpponentPlayAreaPicker — R-A's opponents'-play-area picker (iteration 12, M5, doc
 * `.../iteration12/03-new-surfaces.md` §1). The maintainer's ruling, verbatim: *"Choosing an
 * opponents in play area card — when this is executed, show all of the opponents in play area
 * event cards (display them similar as event cards during event card selection). Above each of
 * the event cards, show the players name. Clicking a card should select the card."*
 *
 * Serves **Saboteur**, **Informant** (`ChooseOpponentsEventCardChoice`) and **The End Draws
 * Near** (`ExecuteAnotherEventCardChoice`) — all three project to the `'inPlayCard'` target kind
 * (`live/eventCardTargets.ts`), so this is the ONE surface for all three, never a per-card special
 * case (doc `07-implementation-seams.md` §1's id-vocabulary table).
 *
 * ── A sibling of `EventCardTray.tsx`, deliberately not a variant of it ─────────────────────────
 * Both render a centred row of `<Card>`s at `CARD_W_EVENT_TRAY`, but their selection semantics
 * differ (the tray's click TOGGLES a tray-local selection that drives a whole plan; this picker's
 * click SUBMITS a command immediately, by reference, through the targeting layer) — `EventCardTray
 * .tsx`'s own header records that trying to share a component across two surfaces with different
 * selection semantics is how `uiStore.selectedCardId` nearly got reused. So this is a new
 * component that reuses `<Card>` (never a second preview/enlarge/load path) and the shared
 * `CARD_W_EVENT_TRAY` sizing constant, not a mode flag on the tray.
 *
 * ── Which cards render, and which are clickable ────────────────────────────────────────────────
 * EVERY one of that opponent's `PlayerSummary.eventCardsInPlay` renders — not just the legal
 * targets (R-A: *"show all of the opponents in play area event cards"*). A card `legal` is not
 * currently offering as a target for the selected card still renders, dimmed and `aria-disabled`,
 * exactly as `EventCardTray.tsx` renders the hand cards that are unavailable while a drawn card is
 * pending: a row that silently omits them teaches the player nothing, and a row that looks
 * clickable when the engine would refuse is worse. `useOpponentEventCardTargets()` (`liveReact.ts`)
 * is the one place that decides both the roster and each card's `enabled` bit.
 *
 * ── `data-event-card-surface` — non-negotiable (hazard H1) ────────────────────────────────────
 * This panel exists BECAUSE a card is selected in the tray. `EventCardTray.tsx`'s click-away
 * listener fires on `pointerdown` and clears that selection for anything outside a marked surface
 * — without this attribute on the root, a `pointerdown` here would clear the selection and unmount
 * this very panel before the following `click` could land, which is the exact defect
 * `EventCardTray.execute.test.tsx` was written to catch (found in live play, over iteration 11).
 * See `live/hud/eventCardSurfaces.ts`'s header for the full account.
 *
 * ── Click → submit, through the targeting layer, never a constructed command ───────────────────
 * `eventCardCommandForInPlayCard` (`live/eventCardTargeting.ts`) is the SAME presence-check
 * function `useOpponentEventCardTargets` calls (via `eventCardAcceptsInPlayCard`) to decide
 * `enabled` — the hookup guide §5.2 one-function property, so a card that renders enabled can never
 * fail to submit and a card that renders dimmed is never wired to a click handler at all. The
 * command handed to `submitEventCardOption` is the exact `legal` element that offered it, carried
 * by reference — nothing here constructs or edits a command.
 *
 * ── Import boundary (hazard H3) ─────────────────────────────────────────────────────────────────
 * This file is `hud/**` and may never import `sc-console/core` — enforced by
 * `src/live/importBoundary.test.ts`. It reaches `live/**` only: the core-free
 * `useOpponentEventCardTargets()` hook for what to render, and `eventCardCommandForInPlayCard`/
 * `submitEventCardOption` for the click — both already exist (M1's targeting layer / M3's shipped
 * submit path), so this component adds no new seam to that boundary, only a new consumer of it.
 *
 * ── Mount ────────────────────────────────────────────────────────────────────────────────────────
 * `HudOverlay.tsx`, unconditionally, self-gating to `null` whenever
 * `useOpponentEventCardTargets()` has nothing to show — the same discipline `EventCardTray`/
 * `EventCardStaging`/`CommonPlayArea` already use there.
 */
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { eventTrayCardWidthPx } from '../common/cardSizes'
import { useViewportSize } from '../common/useViewportSize'
import { pressable } from '../common/pressable'
import { useOpponentEventCardTargets } from '../../live/liveReact'
import { eventCardCommandForInPlayCard } from '../../live/eventCardTargeting'
import { submitEventCardOption } from '../../live/liveGestures'
import { EVENT_CARD_SURFACE_ATTR } from '../../live/hud/eventCardSurfaces'
import './OpponentPlayAreaPicker.css'

function submitInPlayCard(id: CardId): void {
  const command = eventCardCommandForInPlayCard(id)
  if (!command) return // withdrawn between render and click (H7) — a miss submits nothing
  void submitEventCardOption(command)
}

export function OpponentPlayAreaPicker() {
  const blocks = useOpponentEventCardTargets()
  const viewport = useViewportSize()
  const cardWidth = eventTrayCardWidthPx(viewport.width, viewport.height)

  if (blocks.length === 0) return null

  return (
    <div
      className="opponent-play-area-picker"
      aria-label="Opponents' play areas"
      {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}
    >
      {blocks.map((block) => (
        <div key={block.playerId} className="opponent-play-area-picker__player">
          <h3 className="opponent-play-area-picker__name">{block.name}</h3>
          <div
            className="opponent-play-area-picker__row"
            role="group"
            aria-label={`${block.name}'s in-play event cards`}
          >
            {block.cards.map(({ id, enabled }) => (
              <div
                key={id}
                className={`opponent-play-area-picker__card${enabled ? '' : ' opponent-play-area-picker__card--disabled'}`}
                aria-disabled={enabled ? undefined : true}
                {...(enabled ? pressable(() => submitInPlayCard(id)) : {})}
              >
                <Card id={id} width={cardWidth} enlargeOnHover={false} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
