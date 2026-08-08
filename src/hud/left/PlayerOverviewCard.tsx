/**
 * A single opponent's compact overview card (docs .../05-component-specs.md §1.2).
 * Clicking does nothing this iteration (camera focus is via planet click, owned by
 * the Scene agent) — hover is a subtle highlight only. Iteration 2 (docs
 * .../iteration2/04-resources-and-faction-ui.md §3): the badge renders this
 * opponent's real hero art (`heroArt`) instead of the placeholder initials fill.
 *
 * [live device defect follow-up] Maintainer report, from a real phone: "the player card bar on
 * the left is too wide & the player cards themselves cropped and scuffed." Third instance of the
 * "a container scales but its contents do not" pattern this iteration (after the bottom bar and
 * the console panel) — `--rail-w` (`src/index.css`, M1) already scales with `--ui-scale`, but this
 * card's own `<FactionBadge size={34}>` was a flat TS number, exactly the bottom bar's
 * `FactionPanel`/`ResourceSummaryPanel` shape (see those files' own headers). At `--ui-scale: 0.5`
 * (393×852 portrait) the badge ate 63% of the card's ~54px content width, leaving ~16px for the
 * name/leader text — the "cropped" the maintainer saw. Scaled here via `scaledPx` at the point of
 * use (doc 03 §2.5's pattern), leaving `BADGE_SIZE_PX` as authored so it keeps documenting "what
 * it is at 1×" (hazard H8). `FactionPanel.tsx`'s own `size={56}` call (bottom bar, a different
 * milestone's scope) is untouched — this file's fix arithmetic is in `PlayerOverviewCard.test.ts`.
 *
 * The rail's track WIDTH (`--rail-w`) is a separate question from this card's cropped contents,
 * and is NOT changed by this fix — see that test file's "rail track width" block for the numbers
 * and the reasoning for leaving it alone.
 */
import type { PlayerSummary } from '../../engine/types'
import { factionColorFromHeroArt } from '../../state/factions'
import { useUiScale, scaledPx } from '../../state/uiScale'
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

/** Badge size (px) AT `--ui-scale: 1` — the card's single largest term, and the one the maintainer's
 *  "cropped" report traces to (see this file's header). Scaled via `scaledPx` at the point of use
 *  below, constant left as authored (doc 03 §2.5). */
const BADGE_SIZE_PX = 34

export function PlayerOverviewCard({ player }: PlayerOverviewCardProps) {
  const color = factionColorFromHeroArt(player.heroArt)
  const initials = leaderInitials(player.leader)
  const uiScale = useUiScale()
  const badgeSize = scaledPx(BADGE_SIZE_PX, uiScale)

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
        <FactionBadge initials={initials} color={color} size={badgeSize} imageSrc={player.heroArt} />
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
