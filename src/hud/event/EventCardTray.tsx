/**
 * EventCardTray — the centred row of the local player's own playable event cards, plus its R5
 * show/hide toggle (iteration 11, doc `.../iteration11/04-milestones.md` §2 M2). **Display and
 * selection only** — no submit path of any kind, and no `legal` read gates which card is
 * clickable (every card is; that only changes once M3's classifier exists).
 *
 * ── CORRECTION over `01-architecture.md` §2/§2.1 (this milestone) ───────────────────────────────
 * The architecture doc places this component at `src/live/hud/`, arguing the tray "needs none of"
 * the `hud/**`-only capabilities that force `EventCardStaging.tsx` (§2.4, a later milestone) into
 * `hud/**` — "it is a row of DOM cards and a row of buttons." That reasoning missed one thing this
 * milestone's own brief is explicit about: **reuse `hud/common/Card.tsx`'s `forceEnlarged` portal-
 * enlarge mechanism EXACTLY — do not write a second enlarge path.** `Card.tsx` lives in
 * `hud/common/` and portals into the shared `z-hud-pop` layer via `hud/hand/CardEnlargedOverlay.tsx`
 * — both squarely `hud/**`. `live/**` may never import `hud/**` at all
 * (`src/live/importBoundary.test.ts` rule 2 — re-verified by running that test against every file
 * under `src/live/**` today: zero of them import anything under `src/hud/**`, so a `live/hud/`-
 * resident version of this component reusing `<Card>` would have been the first violation, not a
 * precedented one). So this component lives here instead, in a new `src/hud/event/` — the same
 * home `01-architecture.md` §2.4 already earmarks for M7's `EventCardStaging.tsx`, for exactly the
 * analogous reason (a `hud/**`-only rendering capability). It reaches the live projection the SAME
 * way `EventCardStaging.tsx` is documented to: a `liveReact.ts` hook returning a plain,
 * `sc-console/core`-FREE shape (`useEventCardHand`) — never `sc-console/core` directly, so the
 * phase-wide `hud/**`-never-imports-`sc-console/core` rule (`importBoundary.test.ts`) holds
 * trivially. Everything else about D1 stays correct and unmoved: `eventCardPlayStore.ts` and
 * `eventCardTrayVisibility.ts` need no `hud/**`/`sc-console/core` capability of their own, so they
 * stay exactly where `04-milestones.md` §2 M2 puts them, at `src/live/hud/` — reached from here via
 * the permitted `hud/** → live/**` edge, the SAME edge every other `hud/**` component already uses
 * to reach `liveReact`/`liveGestures`.
 *
 * **Mount point**: `HudOverlay.tsx`, unconditionally — the same "a component that must observe a
 * step transition cannot be mounted behind that step" discipline `SetupStaging.tsx`/
 * `FactionPicker.tsx`/`CombatViewport.tsx` already use there. This component self-gates to `null`
 * whenever `useEventCardHand().phaseOpen` is false — which is unconditionally the case outside live
 * mode (see that hook's own header) — so mock mode mounts nothing new, exactly like those three
 * siblings, and `LiveHud.tsx` is untouched by this milestone (it is a `live/hud/` file and could
 * never have mounted this component either, for the same import-boundary reason above).
 *
 * ── The mechanism reused verbatim ────────────────────────────────────────────────────────────────
 * `<Card forceEnlarged={selectedCardId === id}>` — the exact prop `hud/bottom/CardHand.tsx` already
 * drives for its own click-to-select-and-persist. Clicking toggles the SAME id off
 * (`eventCardPlayStore.select`'s own toggle semantics); clicking a different id switches the
 * enlarge to it; clicking away (outside this tray's own container AND outside the portaled
 * `.hud-card-enlarged` overlay) clears the selection — verbatim copy of `CardHand.tsx`'s own
 * click-away effect (`:104-115`).
 *
 * ── Why this selection is its own store, not `uiStore.selectedCardId` ───────────────────────────
 * See `eventCardPlayStore.ts`'s header. Short version: two independent surfaces, two independent
 * selection cursors — selecting a combat-hand card must never disturb this tray, and vice versa.
 *
 * ── M4: the pending drawn card (Accelerated Progress) ───────────────────────────────────────────
 * When the projection carries `pendingEventCardResolution` — the single card at
 * `EventCardLocation.DrawnForImmediateExecution(me)`, rulesEngine `cf028d6` — that card is the ONLY
 * one this tray lets the player act on. The engine's own Javadoc (`EventCardLocation.java:33-42`)
 * states why: the drawn card is *"never optional… and never independently playable as an ordinary
 * `Command.PlayEventCard` candidate — the only legal continuation is `Command.ResolveDrawnEventCard`
 * naming this exact card"*, and an ordinary `PlayEventCard` in that state is refused outright
 * (`Rejection.RecursiveEventCardResolutionMustBeResolvedFirst`).
 *
 * So the hand cards **stay rendered and are visibly unavailable** rather than vanishing — honest
 * degradation, the same discipline the unsupported-card line follows: a row that silently empties
 * teaches the player nothing, and a row that looks clickable when the engine would refuse is worse.
 * They are not clickable, they carry `aria-disabled`, and a one-line note says whose turn it is.
 *
 * **This is not a client-side pre-empt of that rejection** (02-card-taxonomy.md §2, M4's own
 * acceptance). Nothing here blocks or filters a command: the tray is a DISPLAY surface reading the
 * DISPLAY-ONLY projection field, and every legality answer still comes from `legal` through
 * `eventCardPlay.ts`. If the engine were to offer an ordinary `PlayEventCard` in this state after
 * all, the options row would show it the moment its card were selected — the tray simply reflects
 * what the projection says is going on, and the three rejections still surface as ordinary toasts.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { CARD_W_EVENT_TRAY } from '../common/cardSizes'
import { pressable } from '../common/pressable'
import {
  useEventCardHand,
  useEventCardStagingOpen,
  useSelectedEventCardUsesAnotherSurface,
  useSelectedEventCardWantsTheBoard,
} from '../../live/liveReact'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { eventCardTrayToggleVisible, eventCardTrayVisibility } from '../../live/hud/eventCardTrayVisibility'
import './EventCardTray.css'

export function EventCardTray() {
  const { cards, pending, phaseOpen } = useEventCardHand()
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const trayHidden = useEventCardPlayStore((s) => s.trayHidden)
  const select = useEventCardPlayStore((s) => s.select)
  const clearSelection = useEventCardPlayStore((s) => s.clearSelection)
  const setHidden = useEventCardPlayStore((s) => s.setHidden)
  // [Iteration 12, M1] A plain boolean, on purpose: `hud/**` may never see a `Command`, so the
  // whole plan stays behind this hook — see `useSelectedEventCardWantsTheBoard`'s own header (H3).
  const planWantsBoard = useSelectedEventCardWantsTheBoard()
  /**
   * [Defect fix, live play] *"When clicking that event card to execute it, it does not disappear —
   * it stays highlighted blocking the map and partly the staging area."*
   *
   * `eventCardPlanWantsTheBoard` is true for `target` and `branch` plans only, and that classifier
   * is right about what it describes: those are the plans whose affordance IS the board. A
   * Reinforcements-style unit gift is neither — it resolves through a STAGING AREA, so it classifies
   * as an ordinary option plan and the row stayed up, with the selected card force-enlarged over the
   * map and over the very staging panel the player has to drag out of.
   *
   * The plan is not the whole story about whether the board is in play. A granted-unit (or granted-
   * transport) session opening IS the same fact arriving by another route, so it is composed in
   * here — beside `planWantsBoard`, exactly where this file already composes that bit rather than
   * pushing it into the pure classifier, and for the same stated reason: the hide is a policy the
   * tray applies, not a field on the plan.
   *
   * `useEventCardStagingOpen()` is the same hook `EventCardStaging.tsx` gates its own mounting on,
   * so the row hides exactly when that panel appears — one fact, read the same way in both places,
   * rather than two conditions that can disagree. **[Issue #53]** It used to be
   * `useGrantedUnitOffers().length > 0`, only the unit half of that gate; a transport gift stages a
   * tile too. The row happened to hide anyway for Emergency Rerouting (a `branch` plan, so
   * `planWantsBoard` covered it) — but only by luck of the plan kind, which is exactly the kind of
   * agreement-by-coincidence the shared hook removes.
   */
  const stagingOpen = useEventCardStagingOpen()
  const wantsBoard = planWantsBoard || stagingOpen
  /**
   * [Defect fix, live play] *"when clicking an event card to execute it … either a staging area
   * opens, or the inventory opens, or something similar, prompting me to do something - however the
   * event card stays enlarged in the center of the screen, blocking me from doing the action. It
   * should disappear instead."*
   *
   * `wantsBoard` above already covers the cases where the whole ROW goes away, and with it the
   * `<Card forceEnlarged>` that lives inside it. What it does not cover is a `handoff` plan — the
   * Build overlay's Technology/Upgrades pages, which open themselves (M12's
   * `usePurchaseHandoffAutoOpen`) with the card still force-enlarged over them. That is the
   * "inventory opens" half of the report, and it could not be fixed by adding `handoff` to
   * `wantsBoard`: hiding the row while a card is selected leaves neither the toggle
   * (`eventCardTrayToggleVisible` is false once something is selected) nor a Cancel row (that
   * renders on `target`/`branch` only), so the player would be stranded behind the overlay.
   *
   * So the ENLARGE is dropped without touching the row's own lifecycle: the small tray card stays
   * exactly where it is, still clickable to deselect (`clickCard` toggles), and only the full-size
   * portal in the middle of the screen goes. One bit, one predicate, no new way to get stuck.
   */
  const usesAnotherSurface = useSelectedEventCardUsesAnotherSurface()
  const clearCompose = useEventCardComposeStore((s) => s.clear)

  const containerRef = useRef<HTMLDivElement | null>(null)

  // R5/R6 self-heal: `trayHidden` resets to `false` the instant the phase (re)opens, so a hide
  // from a previous round never leaks into this one (04-milestones.md §2 M2's own lifetime spec).
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (phaseOpen && !wasOpenRef.current) setHidden(false)
    wasOpenRef.current = phaseOpen
  }, [phaseOpen, setHidden])

  // Nothing left to select once the phase closes (declined, played, or the round moved on).
  useEffect(() => {
    if (!phaseOpen) clearSelection()
  }, [phaseOpen, clearSelection])

  // [M4] A selection that is no longer selectable is dropped on the next re-seed — the card was
  // played, discarded, or superseded by a drawn card that now has sole precedence. Without this, a
  // stale `selectedCardId` would keep the options row talking about a card the row no longer shows.
  useEffect(() => {
    if (selectedCardId === null) return
    const stillSelectable = pending !== null ? pending === selectedCardId : cards.includes(selectedCardId)
    if (!stillSelectable) clearSelection()
  }, [selectedCardId, pending, cards, clearSelection])

  // [Iteration 12, M1] R2's contextual hide: *"When clicking that event card I want the event cards
  // to be hidden and then have a free view on the map where I can click the transport route. This
  // has to be contextual per event card!!"* — which is exactly one bit, `wantsBoard`, and it lives
  // here rather than in the pure classifier (no side effects) or the store (no policy), beside the
  // other two `trayHidden` transitions this file already owns (`02-architecture.md` §4).
  //
  // Both directions in ONE effect, on `wasOpenRef`'s own edge-triggered shape: entering a targeting
  // plan hides, leaving one restores. Restoring matters — Cancel and "the offer was withdrawn" both
  // leave `wantsBoard` false, and a hide that survived either would strand the player behind a
  // toggle that `eventCardTrayToggleVisible` does not render while a card is selected.
  const wasWantingBoardRef = useRef(false)
  useEffect(() => {
    if (wantsBoard === wasWantingBoardRef.current) return
    wasWantingBoardRef.current = wantsBoard
    setHidden(wantsBoard)
  }, [wantsBoard, setHidden])

  // [Iteration 12, M1] The composition's clear-down (hazard H7). `eventCardComposeStore` holds a
  // PARTIAL selection — two of four areas clicked — which is meaningful only for the card it was
  // begun on. The same three lifetimes the selection already has are the ones it needs, and they
  // are already computed above, so this is one effect keyed off the selection itself rather than
  // three new ones: any change of `selectedCardId` (including the phase close and the stale-card
  // drop above, both of which clear it) empties the composition. Lifetime is the component's job,
  // never the store's — the same split `eventCardPlayStore`/this file already document.
  useEffect(() => {
    clearCompose()
  }, [selectedCardId, clearCompose])

  /**
   * ⚠ THE CLICK-AWAY EFFECT THAT LIVED HERE IS DELETED — maintainer, from live play:
   * *"After clicking the event card to execute it, clicking anywhere outside of the button area
   * reverts it and I have to click the event card again — this should not be. Only 'Cancel' in the
   * button area should actually cancel it."*
   *
   * It cleared `selectedCardId` on any `document` `pointerdown` outside the tray, minus a growing
   * list of exclusions. That was right when a selection did nothing but enlarge a card — the idiom
   * was copied from `CardHand.tsx`, where it still is right. It stopped being right the moment a
   * selection began driving a TARGETING SESSION: the options row in the Commands bar, the
   * granted-unit staging area, the board's own click-to-target handler. **The board is where the
   * player must press to target, and pressing it cancelled the thing they were targeting with.**
   *
   * The exclusion list was the symptom, not the fix. It had already grown a `.hud-card-enlarged`
   * case and then a whole declarative registry (`live/hud/eventCardSurfaces.ts`,
   * `data-event-card-surface`) after a previous defect where one missing exclusion made "Play
   * <card>" inert — a button unmounted between `pointerdown` and `pointerup` never receives a
   * `click`. Every new selection-driven surface had to remember to enrol. The map cannot enrol: it
   * is not a selection surface, it is the target.
   *
   * **Nothing replaces it, because a replacement already exists.** `EventCardOptionsRow`'s own
   * header states the contract: *"Cancel is not optional. `eventCardTrayToggleVisible` returns
   * `false` once a card is selected, so once the tray auto-hides there is no other way back to the
   * card row."* Cancel clears the same selection through the same store write. The two effects
   * below — clear when the phase closes, clear when the card stops being selectable — are the
   * safety nets for a selection going stale, and they are untouched; what is gone is only the one
   * that fired on a deliberate press somewhere else.
   *
   * `live/hud/eventCardSurfaces.ts` and its `data-event-card-surface` markers are left in place:
   * they are still read by `OpponentPlayAreaPicker`'s own listener, so removing them is a separate
   * change with its own blast radius, not a tidy-up to fold in here.
   */


  const clickCard = useCallback((id: CardId) => select(id), [select])

  // The one self-gate: unconditionally mounted by `HudOverlay`, renders nothing at all outside
  // `PLAY_EVENT_CARDS` (which is unconditionally the case outside live mode — see
  // `useEventCardHand`'s header) — mirrors `SetupStaging.tsx`'s own `if (!frame || ...) return null`.
  if (!phaseOpen) return null

  const visibility = eventCardTrayVisibility(phaseOpen, selectedCardId, trayHidden)
  const showToggle = eventCardTrayToggleVisible(phaseOpen, selectedCardId)
  // [Iteration 12, M1] CORRECTION to `02-architecture.md` §4, which says the hide is achieved by
  // "set the existing `trayHidden`" and nothing more. **The code disagrees and the code wins**:
  // `eventCardTrayVisibility` answers `'row'` — row shown, `trayHidden` deliberately IGNORED — the
  // moment a card is selected, and that rule is correct on its own terms (a selected card must stay
  // visible regardless of a prior hide; see that module's header, point 1). So setting the bit alone
  // would leave the cards on screen for exactly the case R2 is about. `wantsBoard` is composed here
  // instead of being pushed into that module, because it is a fact about the live PLAN, not about
  // the tray's own state, and that module is deliberately pure policy over three tray inputs with a
  // DOM-free test. The effect above still writes `trayHidden` — the bit stays true and observable,
  // and it is what keeps the row hidden for the frame after the plan resolves. The plan doc is
  // corrected in the same commit.
  const showRow = visibility !== 'absent' && !wantsBoard

  return (
    <div className="event-card-tray" ref={containerRef}>
      {showToggle && (
        <button
          type="button"
          className="event-card-tray__toggle"
          aria-expanded={!trayHidden}
          onClick={() => setHidden(!trayHidden)}
        >
          Event cards {trayHidden ? '▾ show' : '▴ hide'}
        </button>
      )}
      {/* [Defect fix, live play] The note and the card row live in their own viewport-centred
          stack, SEPARATE from the toggle above. Before this they were siblings in one centred
          flex COLUMN, so the toggle's on-screen position was a function of the row's height —
          it moved whenever the row wrapped to a second line, and jumped to the middle of the
          screen the moment the row was hidden (the row is what gave the column its height).
          Both elements are now independently `position: fixed`; the toggle's anchor is
          `--hud-safe-top`, the same token every other top-anchored HUD surface uses. */}
      {showRow && (
        <div className="event-card-tray__stack">
          {pending !== null && (
            <p className="event-card-tray__pending-note">
              A drawn event card must be resolved first — your other cards are unavailable until it is.
            </p>
          )}
          <div
            className="event-card-tray__row"
            role="group"
            aria-label={
              pending !== null
                ? 'Drawn event card awaiting resolution'
                : `Event cards in hand (${cards.length})`
            }
          >
            {/* [M4] The drawn card leads the row and is the only selectable thing while it is
                pending; the hand cards below it render unavailable rather than disappearing. */}
            {pending !== null && (
              <div
                key={pending}
                className={`event-card-tray__card event-card-tray__card--drawn${selectedCardId === pending ? ' event-card-tray__card--selected' : ''}`}
                {...pressable(() => clickCard(pending))}
              >
                <Card
                  id={pending}
                  width={CARD_W_EVENT_TRAY}
                  enlargeOnHover={false}
                  forceEnlarged={selectedCardId === pending && !usesAnotherSurface}
                />
              </div>
            )}
            {cards.length === 0 && pending === null ? (
              <p className="event-card-tray__empty">(no event cards in hand)</p>
            ) : (
              cards.map((id) => (
                <div
                  key={id}
                  className={`event-card-tray__card${selectedCardId === id ? ' event-card-tray__card--selected' : ''}${pending !== null ? ' event-card-tray__card--unavailable' : ''}`}
                  aria-disabled={pending !== null || undefined}
                  {...(pending !== null ? {} : pressable(() => clickCard(id)))}
                >
                  <Card
                    id={id}
                    width={CARD_W_EVENT_TRAY}
                    enlargeOnHover={false}
                    forceEnlarged={selectedCardId === id && !usesAnotherSurface}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
