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
 */
import { Modal } from '../common/Modal'
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useBuildStore } from './buildStore'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { ParkingSpaceModal } from './ParkingSpaceModal'
import './BuildOverlay.css'

/** Placement of the two modals (see Modal.css defaults — `left: auto` is required to un-pin the
 *  building modal from the default far-LEFT inset so `right` anchors it; the parking modal is
 *  centered via a computed `left` since `<Modal>` applies no transform). */
const BUILDING_PLACEMENT = { top: '7vh', left: 'auto', right: '1.5vw', width: '26vw', height: '85vh' }
const PARKING_PLACEMENT = { top: '2.5vh', left: '31vw', right: 'auto', width: '38vw', height: '42vh' }

export function BuildOverlay() {
  const open = useBuildStore((s) => s.open)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)

  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const catalog = useGameStore((s) => s.catalog)

  const me = players.find((p) => p.id === localPlayerId)
  const leaderSlug = leaderSlugFromHeroArt(me?.heroArt)
  const race = RACE_BY_SLUG[leaderSlug]
  const color = factionColorFromHeroArt(me?.heroArt)

  const tracks = catalog.buildTracks[race] ?? []
  const raceCosts = catalog.raceBuildCosts[race] ?? {
    worker: { crystal: 0, gas: 0 },
    transport: { crystal: 0, gas: 0 },
    base: { crystal: 0, gas: 0 },
  }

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
      >
        <BuildingModal race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
      </Modal>

      <Modal
        open
        onClose={closeOverlay}
        ariaLabel="Build — parking space"
        placement={PARKING_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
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
