import {
  useConquestPointTokenPlacement,
  useEventCardHand,
  useHeroPlacementOffer,
  useInstallationPlacement,
} from '../liveReact'
import { useEventCardPlayStore } from './eventCardPlayStore'

/** Whether the event cards lie over the map right now. A panel whose piece goes onto the map stays
 *  away while they do. */
export function useEventCardTrayOpen(): boolean {
  const { phaseOpen } = useEventCardHand()
  const trayHidden = useEventCardPlayStore((s) => s.trayHidden)
  return phaseOpen && !trayHidden
}

/** Whether the player holds a hero, installation or token that goes onto the map. */
export function usePieceOwedToMap(): boolean {
  const hero = useHeroPlacementOffer()
  const installation = useInstallationPlacement()
  const conquestPointToken = useConquestPointTokenPlacement()
  return hero !== null || installation !== null || conquestPointToken !== null
}
