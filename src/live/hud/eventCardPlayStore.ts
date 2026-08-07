/**
 * eventCardPlayStore — the event-card tray's own selection + show/hide state (iteration 11, doc
 * `.../iteration11/04-milestones.md` §2 M2), on `retreatPickerStore.ts`'s shape: a tiny live-local
 * zustand slice, colocated with (though — see the CORRECTION below — no longer literally beside)
 * its component, inside the `live/**` boundary. Read `retreatPickerStore.ts`'s own header before
 * this one: it argues at length why a live-only surface gets its own store rather than reusing
 * `state/confirmStore`, and why that is "a second SURFACE, not a second implementation." This
 * store is the same argument one command over.
 *
 * WHY A STORE RATHER THAN component-local `useState` (04-milestones.md §2 M2's own reasoning,
 * restated): `CommandsArea.tsx` keeps its own Tier-2 `expanded` flag local — but that flag has
 * exactly one reader. `trayHidden` does not: `EventCardTray.tsx` reads it to decide whether the
 * row renders, and M3's `EventCardOptionsRow` will read it too once it exists (both need the SAME
 * answer, not two copies that could drift). `selectedCardId` will similarly need to be read from
 * wherever the options row ends up.
 *
 * WHY `selectedCardId` IS NOT `uiStore.selectedCardId`. The combat hand (`hud/bottom/CardHand.tsx`)
 * already owns that field for an unrelated decision (which combat-hand card is enlarged). Reusing
 * it here would mean selecting a combat card silently deselects whatever the player had picked in
 * the event-card tray, and vice versa — two independent decisions sharing one bit of state. This
 * store is a second, independent selection cursor for a second, independent surface — pinned by
 * `EventCardTray.test.tsx`'s own named test ("the tray's selection is independent of
 * `uiStore.selectedCardId`", 05-testing.md §3 M2).
 *
 * `select(id)` toggles: selecting the already-selected card deselects it — the same "click again to
 * close" gesture `CardHand.tsx`'s own `clickCard` drives — so callers never need their own
 * `selectedCardId === id ? null : id` branch.
 *
 * `trayHidden`'s reset-on-reopen lifetime (R5/R6: "a hide never leaks into the next round") is
 * `EventCardTray.tsx`'s own effect, not this store's — a phase-transition lifecycle concern, not a
 * piece of state this module owns any policy over (mirrors `CommandsArea.tsx` collapsing its own
 * Tier-2 flag the moment Tier 2 empties: the RESET is the component's job; the FLAG is the store's).
 *
 * ── CORRECTION (this milestone, over `01-architecture.md` §2/§2.1) ──────────────────────────────
 * The architecture doc places this store's *component*, `EventCardTray.tsx`, at `src/live/hud/`,
 * arguing the tray "needs none of" the capabilities that force `EventCardStaging.tsx` into
 * `hud/**` (Modal, the pop layer, an R3F `<Canvas>`) — "it is a row of DOM cards and a row of
 * buttons." That is incorrect for one specific, verified reason: this milestone's own brief
 * requires reusing `hud/common/Card.tsx`'s `forceEnlarged` portal-enlarge mechanism EXACTLY, not a
 * second implementation of it — and `Card.tsx` lives in `hud/common/`, itself using
 * `hud/hand/CardEnlargedOverlay.tsx`'s portal into the shared `z-hud-pop` layer. `live/**` may
 * never import `hud/**` at all (`src/live/importBoundary.test.ts` rule 2 — verified by running it:
 * no `src/live/**` file imports anything under `src/hud/**` today, and this store's sibling
 * component would have been the first). So `EventCardTray.tsx` moved to `src/hud/event/` instead —
 * see that file's own header for the full account, and its own CORRECTION note updating this doc.
 * THIS FILE stays exactly where the milestone doc puts it: it has no `hud/**`/`scene/**`/
 * `sc-console/core` import of its own, so nothing about ITS placement was ever the problem — and
 * `hud/** → live/**` is the permitted edge `hud/event/EventCardTray.tsx` uses to reach it.
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'

export interface EventCardPlayStore {
  /** The tray's own selected card, or `null` when nothing is selected. Independent of
   *  `uiStore.selectedCardId` (the combat hand's own field) — see this file's header. */
  selectedCardId: CardId | null
  /** R5's show/hide flag. Reset to `false` on every closed→open phase transition by
   *  `EventCardTray.tsx`'s own effect (a lifecycle concern, not this store's — see header). */
  trayHidden: boolean
  /** Selects `id`; selecting the already-selected id deselects it instead (see header). */
  select: (id: CardId) => void
  /** Clears the selection outright — click-away, or the phase closing. */
  clearSelection: () => void
  setHidden: (hidden: boolean) => void
}

export const useEventCardPlayStore = create<EventCardPlayStore>((set) => ({
  selectedCardId: null,
  trayHidden: false,
  select: (id) => set((s) => ({ selectedCardId: s.selectedCardId === id ? null : id })),
  clearSelection: () => set({ selectedCardId: null }),
  setHidden: (hidden) => set({ trayHidden: hidden }),
}))
