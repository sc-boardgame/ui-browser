/**
 * Parent of the two coordinated build modals — the single component a trigger mounts. When
 * `buildStore.open` is true it renders BOTH modals together (per the brief they open as a pair):
 * the building modal far-RIGHT and the parking-space modal CENTER-TOP, wrapped in a
 * `<BuildDragProvider>` so a tile dragged out of the building modal can be dropped into the parking
 * space (they live in separate `<Modal>` portals, bridged by the drag controller + the
 * `parkingDropTarget` singleton).
 *
 * Both `<Modal>`s use `dismissOnClickAway={false}` + `dismissOnEscape={false}` (brief requirement)
 * so neither closes the other, and interacting with the map behind them doesn't close them — only
 * each modal's own `×` (which closes the whole overlay) does. This is a client-only prototype:
 * everything it touches is the local `buildStore`; nothing is sent to the server.
 *
 * [Iteration 4, item 1 — docs .../iteration4/01 §4] The build overlay also drives the resource
 * detail modal's open state from ITS OWN mount/unmount lifecycle (a plain `useEffect`), not from
 * inside `buildStore.openOverlay`'s `set` — a zustand setter reaching into another store is the
 * kind of hidden coupling this repo avoids everywhere else. The effect is declared above the
 * `if (!open) return null` guard so hook order never depends on `open` (React rule); the guard
 * inside the effect body is what actually skips the no-op case.
 *
 * [Iteration 4, item 4 — docs .../iteration4/03 §9] The SAME effect's cleanup also clears
 * `buildStagingStore` — the build overlay closing must not let a staged-but-uncommitted worker
 * assignment survive into the next time it opens (doc 03's acceptance: "closing and reopening the
 * build overlay does not resurrect stale staged workers").
 *
 * [Iteration 4, item 5 — docs .../iteration4/04 §6] …and `placementStore.clearPending()`, the
 * belt-and-braces safety net for the one path that could leak a provisional unit: a hard failure
 * mid-await (torn-down session, navigation). Every pending entry is otherwise created AND removed
 * inside one awaited `submitBuildPlacement`, so no `gameStore.seed`/`viewSeq` subscription is
 * needed to reap them — that would be a second update path of exactly the kind hookup guide §2.4
 * forbids.
 *
 * While a placement drag is in flight both modals get the `hud-modal--placement-drag` modifier so
 * they fade back and let the real model on the board show through (doc 04 §4.2); the resource
 * modal does the same from `ResourceSummaryPanel`, which owns its own `<Modal>`.
 *
 * [Iteration 5, Stream 8 part B — docs .../iteration5/09 §1/§2.1] **Live mode only** (§8): the
 * overlay's visible PAGE is derived from the live wire view's `Frame.BuildFrame.step`
 * (`useOverlayPage()`, never a local page counter), and a step CHANGE — from anywhere, not just
 * this session's own Next-step click — clears the cart/pending placement/staged workers
 * (`buildStepFlow.handleBuildStepChange`). `prevPageRef` is seeded with the FIRST observed page (at
 * mount) rather than `null`, so mounting on an already-open step never fires a spurious clear —
 * `buildStore.openOverlay`'s own "cart deliberately NOT cleared on open" contract (above) stays
 * true in live mode too; only a REAL transition clears. A transition INTO "no BuildFrame at all"
 * (the order closed, doc 09 §1's "no BuildFrame came back") also closes the overlay — the same
 * effect, not a second one. Mock mode is untouched: `useOverlayPage()` returns `null`
 * unconditionally there (gated at the hook's own entry via `useIsLiveMode()`, per hookup guide
 * §3.4), so `handleBuildStepChange(null, null, ...)` is always a no-op and this effect never fires.
 *
 * [Iteration 6, Stream H1 — docs .../iteration6/10-technology-purchase.md §2] `useOverlayPage()`
 * (renamed from `useBuildPage()`) now ALSO derives a page from a Research order's own `TECHNOLOGY`
 * step, so this same auto-open/clear-on-change machinery opens/closes the overlay for a Research
 * order with no changes needed here — the effects above are keyed purely on the derived `page`
 * value, never on which frame kind produced it. This file renders only `BuildingModal`'s three
 * Build-page bodies; the Technology page body is a sibling stream's addition (doc 10 §3).
 */
import { useEffect, useRef } from 'react'
import { Modal } from '../common/Modal'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { usePlacementStore } from '../../state/placementStore'
import { PLACEMENT_DRAG_MODAL_CLASS } from './placementModalClass'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useBuildStore } from './buildStore'
import { availableBuildTracks } from './buildAvailability'
import { useOverlayPage } from '../../live/liveReact'
import { handleBuildStepChange } from '../../live/buildStepFlow'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { ParkingSpaceModal } from './ParkingSpaceModal'
import { BUILDING_PLACEMENT, PARKING_PLACEMENT } from './buildLayout'
import './BuildOverlay.css'

export function BuildOverlay() {
  const open = useBuildStore((s) => s.open)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)

  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const catalog = useGameStore((s) => s.catalog)
  const buildingLevels = useGameStore((s) => s.localPlayer.buildingLevels)

  const me = players.find((p) => p.id === localPlayerId)
  const leaderSlug = leaderSlugFromHeroArt(me?.heroArt)
  const race = RACE_BY_SLUG[leaderSlug]
  const color = factionColorFromHeroArt(me?.heroArt)

  // Discrete (drag start/end only) — never a per-move subscription.
  const placementDragging = usePlacementStore((s) => s.drag !== null)
  const dragClass = placementDragging ? PLACEMENT_DRAG_MODAL_CLASS : undefined

  // [Iteration 5, doc 09 §1/§2.1; widened Iteration 6 doc 10 §2] `null` unconditionally in mock
  // mode (§8) or when there is no open BuildFrame/ResearchFrame right now — see this file's header
  // for the full derivation story.
  const page = useOverlayPage()
  const prevPageRef = useRef(page) // seeded with the FIRST observed page — see header comment

  // The STATIC per-race roster, filtered down to what THIS player has actually built
  // (`localPlayer.buildingLevels`, real wire data — see `buildAvailability.ts`'s header for the
  // live defect this fixes: the modal used to render `catalog.buildTracks[race]` unfiltered,
  // showing every unit on every track as though every building were at its max level).
  const tracks = availableBuildTracks(catalog.buildTracks[race] ?? [], buildingLevels)
  const raceCosts = catalog.raceBuildCosts[race] ?? {
    worker: { crystal: 0, gas: 0 },
    transport: { crystal: 0, gas: 0 },
    base: { crystal: 0, gas: 0 },
  }

  useEffect(() => {
    if (!open) return
    useUiStore.getState().openResourceModal('build')
    return () => {
      useUiStore.getState().closeResourceModalIfBuildOwned()
      useBuildStagingStore.getState().clear()
      usePlacementStore.getState().clearPending()
    }
  }, [open])

  // [Iteration 5, doc 09 §2.1] Keyed on the DERIVED STEP, not the Next-step button's click handler
  // — see the header comment for why. Runs whether or not the overlay is currently open (the ref
  // must stay live so a step change while CLOSED doesn't get misread as a change on the next
  // reopen); the clearing calls themselves are harmless no-ops against an already-empty
  // cart/pending/staging.
  useEffect(() => {
    const prev = prevPageRef.current
    prevPageRef.current = page
    const changed = handleBuildStepChange(prev, page, {
      clearItems: () => useBuildStore.getState().clearItems(),
      clearPending: () => usePlacementStore.getState().clearPending(),
      clearStaging: () => useBuildStagingStore.getState().clear(),
    })
    // doc 09 §1: no BuildFrame came back after a real transition ⇒ the order closed ⇒ close the
    // overlay too. Only on an ACTUAL transition (`changed`), never on the steady-state "never had
    // a page" case (`handleBuildStepChange` already treats `null === null` as a no-op).
    if (changed && page === null) closeOverlay()
  }, [page, closeOverlay])

  if (!open) return null

  return (
    <BuildDragProvider>
      <Modal
        open
        onClose={closeOverlay}
        ariaLabel="Build — buildings"
        placement={BUILDING_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
        className={dragClass}
      >
        <BuildingModal race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} raceCosts={raceCosts} />
      </Modal>

      <Modal
        open
        onClose={closeOverlay}
        ariaLabel="Build — parking space"
        placement={PARKING_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
        className={dragClass}
      >
        <ParkingSpaceModal
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          tracks={tracks}
          raceCosts={raceCosts}
        />
      </Modal>
    </BuildDragProvider>
  )
}
