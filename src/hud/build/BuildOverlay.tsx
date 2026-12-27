/**
 * Parent of the two coordinated build modals — the single component a trigger mounts. When
 * `buildStore.open` is true it renders BOTH modals together (per the brief they open as a pair):
 * the building modal far-RIGHT and the staging modal CENTER-TOP, wrapped in a
 * `<BuildDragProvider>` so a tile dragged out of the building modal can be dropped into the
 * staging area (they live in separate `<Modal>` portals, bridged by the drag controller + the
 * `stagingDropTarget` singleton).
 */
import { useEffect, useRef } from 'react'
import { Modal } from '../common/Modal'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useReplayMode } from '../../state/replayMode'
import { usePlacementStore } from '../../state/placementStore'
import { PLACEMENT_DRAG_MODAL_CLASS } from './placementModalClass'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useBuildStore } from './buildStore'
import { availableBuildTracks } from './buildAvailability'
import { useOverlayPage } from '../../live/liveReact'
import { buildOverlayLifecycleAction, handleBuildStepChange } from '../../live/buildStepFlow'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { StagingModal } from './StagingModal'
import { INVENTORY_PLACEMENT, STAGING_PLACEMENT } from './buildLayout'
import './BuildOverlay.css'

export function BuildOverlay() {
  const open = useBuildStore((s) => s.open)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)
  const openOverlay = useBuildStore((s) => s.openOverlay)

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

  const page = useOverlayPage()
  // A replay shows the Inventory when asked to, and never the shopping.
  const replay = useReplayMode((s) => s.on)
  const prevPageRef = useRef(page)

  // The two modals now want DIFFERENT shapes of the same roster, so it is resolved twice rather
  // than once:
  // - `catalogTracks` — the STATIC, unfiltered per-race roster, straight to the Inventory.
  // - `tracks` — the same roster filtered by `availableBuildTracks` to what THIS player has
  //   actually built, threaded into `StagingModal` purely as `buildCost.unitCostFromTracks`'s
  //   unit→cost lookup table.
  const catalogTracks = catalog.buildTracks[race] ?? []
  const tracks = availableBuildTracks(catalogTracks, buildingLevels)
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

  // Runs whether or not the overlay is currently open (the ref must stay live so a step change
  // while CLOSED doesn't get misread as a change on the next reopen); the pending-placement
  // clear is a harmless no-op when nothing is pending.
  useEffect(() => {
    const prev = prevPageRef.current
    prevPageRef.current = page
    const changed = handleBuildStepChange(prev, page, {
      clearPending: () => usePlacementStore.getState().clearPending(),
    })
    // Neither ever fires on steady state, which is what keeps the overlay dismissible: closing
    // it with its own `×` while the order stays open does not change `page`, so `changed` is
    // false and nothing re-fires.
    const action = buildOverlayLifecycleAction(prev, page, changed)
    if (action === 'close') closeOverlay()
    if (action === 'open' && !replay) openOverlay()
  }, [page, replay, closeOverlay, openOverlay])

  // A player who selects Technological Advance/Breakthrough in the event-card tray needs THIS
  // overlay opened, but the button that asks (`live/hud/EventCardOptionsRow.tsx`) may never
  // import this file's `buildStore` directly — `live/**` never imports `hud/**`
  // (`src/live/importBoundary.test.ts` rule 2).
  const buildOverlayOpenRequest = useUiStore((s) => s.buildOverlayOpenRequest)
  const prevOpenRequestRef = useRef(buildOverlayOpenRequest)
  useEffect(() => {
    if (buildOverlayOpenRequest === prevOpenRequestRef.current) return
    prevOpenRequestRef.current = buildOverlayOpenRequest
    openOverlay()
  }, [buildOverlayOpenRequest, openOverlay])

  // It opened for the picked event card, so it closes once that card is played or put back.
  const eventCard = useEventCardPlayStore((s) => s.selectedCardId)
  const prevEventCardRef = useRef(eventCard)
  useEffect(() => {
    const prev = prevEventCardRef.current
    prevEventCardRef.current = eventCard
    if (prev !== null && eventCard === null) closeOverlay()
  }, [eventCard, closeOverlay])

  if (!open) return null

  // The Strategy page has nothing to park.
  const isStrategy = page === 'STRATEGY'

  return (
    <BuildDragProvider>
      <Modal
        open
        onClose={closeOverlay}
        ariaLabel={isStrategy ? 'Build — strategy' : 'Build — buildings'}
        placement={INVENTORY_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
        className={dragClass}
      >
        <BuildingModal
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          tracks={catalogTracks}
          raceCosts={raceCosts}
        />
      </Modal>

      {!isStrategy && !replay && (
        <Modal
          open
          onClose={closeOverlay}
          ariaLabel="Build — staging"
          placement={STAGING_PLACEMENT}
          dismissOnClickAway={false}
          dismissOnEscape={false}
          className={dragClass}
          /*
           * The three panels are one surface that opens and closes as a unit — this `onClose` is
           * `closeOverlay`, exactly the same handler the Inventory panel's own `×` already calls
           * — so three crosses were three controls for one action, and the player had to learn
           * that any of them did the whole thing rather than just its own panel.
           */
          showClose={false}
        >
          <StagingModal
            race={race}
            color={color}
            leaderSlug={leaderSlug}
            tracks={tracks}
            raceCosts={raceCosts}
          />
        </Modal>
      )}
    </BuildDragProvider>
  )
}
