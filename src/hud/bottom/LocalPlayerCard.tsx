/**
 * [Iteration 16] The LOCAL player's own `<PlayerCard>`, in the bottom-left corner — the direct
 * replacement for `FactionPanel.tsx` (deleted in the same commit), per the maintainer's follow-up
 * to the player-card redesign: *"For the local player, do the same thing in the bottom left corner.
 * Replace the currently existing hud faction panel."*
 *
 * This file is deliberately thin: it is the STORE LOOKUP (which player is the viewer) and nothing
 * else. The card itself — every number on it, its layout, and its bottom-left positioning — is
 * `hud/left/PlayerCard.tsx` / `PlayerCard.css`'s `--local` variant, shared verbatim with the left
 * rail's opponent cards. That sharing is the point of the redesign: an opponent's card is not a
 * reduced version of your own, it is the same card, because every fact on it is public.
 *
 * It keeps `FactionPanel`'s two structural properties, both of which its own header argued for and
 * neither of which this change revisits:
 *  - It renders as a BARE CHILD of `.hud-bottom-hud`, not inside the bottom HUD's left cluster —
 *    it self-positions into the LeftRail's screen column instead of floating over the map.
 *  - It returns `null` when the local player isn't in `players` yet (pre-seed, or a viewer with no
 *    seat), rather than rendering an empty frame.
 */
import { useGameStore } from '../../state/gameStore'
import { PlayerCard } from '../left/PlayerCard'
import { LocalInPlayToggle } from '../inplay/PlayerInPlayPanel'

export function LocalPlayerCard() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)

  if (!local) return null

  return (
    <>
      <PlayerCard player={local} variant="local" />
      {/* The viewer's own in-play tab — beside the card, opening the same panel an opponent's does. */}
      <LocalInPlayToggle player={local} />
    </>
  )
}
