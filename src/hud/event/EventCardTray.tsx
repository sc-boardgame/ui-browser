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
 */
import { useCallback, useEffect, useRef } from 'react'
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { CARD_W_EVENT_TRAY } from '../common/cardSizes'
import { useEventCardHand } from '../../live/liveReact'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { eventCardTrayToggleVisible, eventCardTrayVisibility } from '../../live/hud/eventCardTrayVisibility'
import './EventCardTray.css'

export function EventCardTray() {
  const { cards, phaseOpen } = useEventCardHand()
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

  // Click-away dismiss — verbatim copy of `CardHand.tsx`'s own effect (`:104-115`): a pointerdown
  // outside this tray's own container AND outside the (portaled, elsewhere-in-the-DOM) enlarged
  // card clears the selection.
  useEffect(() => {
    if (selectedCardId === null) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (containerRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('.hud-card-enlarged')) return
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
      {showRow && (
        <div
          className="event-card-tray__row"
          role="group"
          aria-label={`Event cards in hand (${cards.length})`}
        >
          {cards.length === 0 ? (
            <p className="event-card-tray__empty">(no event cards in hand)</p>
          ) : (
            cards.map((id) => (
              <div
                key={id}
                className={`event-card-tray__card${selectedCardId === id ? ' event-card-tray__card--selected' : ''}`}
                onClick={() => clickCard(id)}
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
      )}
    </div>
  )
}
