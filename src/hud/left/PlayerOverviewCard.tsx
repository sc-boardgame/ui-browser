/**
 * A single opponent's compact overview card (docs .../05-component-specs.md §1.2).
 * Clicking does nothing this iteration (camera focus is via planet click, owned by
 * the Scene agent) — hover is a subtle highlight only. Iteration 2 (docs
 * .../iteration2/04-resources-and-faction-ui.md §3): the badge renders this
 * opponent's real hero art (`heroArt`) instead of the placeholder initials fill.
 */
import type { PlayerSummary } from '../../engine/types'
import { factionColorFromHeroArt } from '../../state/factions'
import { FactionBadge } from '../common/FactionBadge'
import { TokenChip } from '../common/TokenChip'
import { leaderInitials } from '../common/initials'
import './PlayerOverviewCard.css'

export interface PlayerOverviewCardProps {
  player: PlayerSummary
}

// Static placeholder "unit strip" colors — stands in for a faction unit-roster
// thumbnail row (docs §1.2). Purely decorative/static, not tied to real unit data.
const UNIT_STRIP_TINTS = [0.4, 0.6, 0.8, 1]

export function PlayerOverviewCard({ player }: PlayerOverviewCardProps) {
  const color = factionColorFromHeroArt(player.heroArt)
  const initials = leaderInitials(player.leader)

  return (
    <div className="hud-player-card" aria-label={`${player.name}, ${player.leader}`}>
      {player.isActive && (
        <span
          className="hud-player-card__active-indicator"
          title="Active player"
          aria-label="Active player"
        />
      )}
      <div className="hud-player-card__top">
        <FactionBadge initials={initials} color={color} size={34} imageSrc={player.heroArt} />
        <div className="hud-player-card__names">
          <div className="hud-player-card__name">{player.name}</div>
          <div className="hud-player-card__leader">{player.leader}</div>
        </div>
      </div>

      <div className="hud-player-card__mid">
        <span className="hud-player-card__conquest">{player.conquestPoints}</span>
        <TokenChip color={color} label="CP" size="sm" />
      </div>

      <div className="hud-player-card__unit-strip" aria-hidden="true">
        {UNIT_STRIP_TINTS.map((alpha, i) => (
          <span
            key={i}
            className="hud-player-card__unit-swatch"
            style={{ background: color, opacity: alpha }}
          />
        ))}
      </div>
    </div>
  )
}
