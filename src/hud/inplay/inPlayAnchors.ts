/**
 * Where each player's in-play panel opens from: their seat (rail) or tab (the viewer's own) registers
 * its element here, and `PlayerInPlayPanelHost` measures it. Plus the one count every tab shows.
 */
import type { PlayerId, PlayerSummary } from '../../engine/types'

/** How many cards a player has face up, across every section the panel draws. */
export function inPlayCount(player: PlayerSummary): number {
  return (
    (player.eventCardsInPlay?.length ?? 0) +
    (player.playAreaTechnologies?.length ?? 0) +
    (player.leadershipCardsInPlay?.length ?? 0)
  )
}

const anchors = new Map<PlayerId, HTMLElement>()

/** A seat (card + toggle) registers itself so the host can open that player's panel beside it. */
export function registerInPlayAnchor(id: PlayerId, el: HTMLElement): () => void {
  anchors.set(id, el)
  return () => {
    if (anchors.get(id) === el) anchors.delete(id)
  }
}

/** The registered element for `id`, if its seat is mounted. */
export function getInPlayAnchor(id: PlayerId): HTMLElement | undefined {
  return anchors.get(id)
}
