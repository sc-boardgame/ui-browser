/**
 * Leftmost segment of the bottom bar (docs .../05-component-specs.md §2.1): large
 * faction badge + leader name for the local player. Iteration 2 (docs
 * .../iteration2/04-resources-and-faction-ui.md §3): the badge now renders the local
 * player's real hero art (`heroArt`) instead of the placeholder initials fill.
 */
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { FactionBadge } from '../common/FactionBadge'
import { leaderInitials } from '../common/initials'
import './FactionPanel.css'

export function FactionPanel() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)

  if (!local) return null

  const color = factionColorFromHeroArt(local.heroArt)
  const initials = leaderInitials(local.leader)

  return (
    <div className="hud-faction-panel">
      <FactionBadge initials={initials} color={color} size={56} imageSrc={local.heroArt} />
      <div className="hud-faction-panel__name">{local.leader}</div>
    </div>
  )
}
