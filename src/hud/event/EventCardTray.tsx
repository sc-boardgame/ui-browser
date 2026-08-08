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
import { useEventCardHand } from '../../live/liveReact'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { eventCardTrayToggleVisible, eventCardTrayVisibility } from '../../live/hud/eventCardTrayVisibility'
import { isEventCardSelectionSurface } from '../../live/hud/eventCardSurfaces'
import './EventCardTray.css'

export function EventCardTray() {
  const { cards, pending, phaseOpen } = useEventCardHand()
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const trayHidden = useEventCardPlayStore((s) => s.trayHidden)
  const select = useEventCardPlayStore((s) => s.select)
  const clearSelection = useEventCardPlayStore((s) => s.clearSelection)
  const setHidden = useEventCardPlayStore((s) => s.setHidden)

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

  // Click-away dismiss — originally a verbatim copy of `CardHand.tsx`'s own effect (`:104-115`): a
  // pointerdown outside this tray's own container AND outside the (portaled, elsewhere-in-the-DOM)
  // enlarged card clears the selection.
  //
  // [Defect fix, live play] That copy was one exclusion short, and the missing one made the whole
  // feature inert: a tray selection now also drives the **options row in the Commands bar** (M3)
  // and the **granted-unit staging area** (M7). Clearing the selection UNMOUNTS those, and a button
  // removed from the DOM between `pointerdown` and `pointerup` never receives a `click` — so
  // pressing "Play <card>" did nothing at all. `CardHand.tsx`'s selection drives only an enlarged
  // image, which is why the original copy was correct there and wrong here. The exclusion is a
  // declarative opt-in rather than a list of foreign class names, so the NEXT selection-driven
  // surface cannot ship without it — see `live/hud/eventCardSurfaces.ts`'s header for the full
  // account, and `EventCardTray.execute.test.tsx` for the regression test that fires a real
  // `pointerdown` (every earlier test used `.click()`, which never fires one, which is why a fully
  // green suite shipped this).
  useEffect(() => {
    if (selectedCardId === null) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (containerRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('.hud-card-enlarged')) return
      if (isEventCardSelectionSurface(e.target)) return
      clearSelection()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [selectedCardId, clearSelection])

  const clickCard = useCallback((id: CardId) => select(id), [select])

  // The one self-gate: unconditionally mounted by `HudOverlay`, renders nothing at all outside
  // `PLAY_EVENT_CARDS` (which is unconditionally the case outside live mode — see
  // `useEventCardHand`'s header) — mirrors `SetupStaging.tsx`'s own `if (!frame || ...) return null`.
  if (!phaseOpen) return null

  const visibility = eventCardTrayVisibility(phaseOpen, selectedCardId, trayHidden)
  const showToggle = eventCardTrayToggleVisible(phaseOpen, selectedCardId)
  const showRow = visibility !== 'absent'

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
                onClick={() => clickCard(pending)}
              >
                <Card
                  id={pending}
                  width={CARD_W_EVENT_TRAY}
                  enlargeOnHover={false}
                  forceEnlarged={selectedCardId === pending}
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
                  onClick={pending !== null ? undefined : () => clickCard(id)}
                >
                  <Card
                    id={id}
                    width={CARD_W_EVENT_TRAY}
                    enlargeOnHover={false}
                    forceEnlarged={selectedCardId === id}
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
