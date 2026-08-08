/**
 * Leftmost segment of the bottom bar (docs .../05-component-specs.md §2.1): large
 * faction badge + leader name for the local player. Iteration 2 (docs
 * .../iteration2/04-resources-and-faction-ui.md §3): the badge now renders the local
 * player's real hero art (`heroArt`) instead of the placeholder initials fill.
 */
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useUiScale, scaledPx } from '../../state/uiScale'
import { FactionBadge } from '../common/FactionBadge'
import { leaderInitials } from '../common/initials'
import './FactionPanel.css'

/** Badge size (px) AT `--ui-scale: 1` — "the current player icon" the maintainer's report named
 *  directly. [live device defect follow-up] Left unscaled until now: `<FactionBadge size={56}>`
 *  was a flat TS prop in a bar whose content box shrinks to ~64.5px at 852×393. Scaled via
 *  `scaledPx` at the point of use below (doc 03 §2.5's pattern) so this constant keeps
 *  documenting "what it is at 1×" (hazard H8). `PlayerOverviewCard`'s own `size={34}` call (left
 *  rail, a different milestone's scope) is untouched. */
const BADGE_SIZE_PX = 56

export function FactionPanel() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)
  const uiScale = useUiScale()

  if (!local) return null

  const color = factionColorFromHeroArt(local.heroArt)
  const initials = leaderInitials(local.leader)
  const badgeSize = scaledPx(BADGE_SIZE_PX, uiScale)

  return (
    <div className="hud-faction-panel">
      <FactionBadge initials={initials} color={color} size={badgeSize} imageSrc={local.heroArt} />
      <div className="hud-faction-panel__name">{local.leader}</div>
    </div>
  )
}
