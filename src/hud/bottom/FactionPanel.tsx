/**
 * Large faction badge + leader name for the local player. Iteration 2 (docs
 * .../iteration2/04-resources-and-faction-ui.md §3): the badge now renders the local
 * player's real hero art (`heroArt`) instead of the placeholder initials fill.
 *
 * [Live feedback, iteration 14 follow-up] *"Move the player icon + 'player name' out of the map
 * viewport in the bottom left corner"* — resolved, on request, as "left of the play boundary, into
 * the left rail's own screen column" (the maintainer's own sketch: a `rail | map` split, badge+name
 * at the bottom of the rail column). This is a genuine departure from the rest of the floating HUD,
 * which deliberately floats OVER the map (docs/agents/tasks/iteration14/README.md commitment 1) —
 * this one element is pulled clear of it instead. `FactionPanel` no longer renders inside
 * `BottomHud.tsx`'s left cluster (`.hud-bottom-hud__cluster--left`, `position: absolute` at
 * `left: calc(var(--rail-w) + var(--hud-gap))` — squarely over the map); it renders as a bare
 * sibling of the three clusters instead, and `.hud-faction-panel` (`FactionPanel.css`) is now
 * `position: fixed; left: 0; width: var(--rail-w)` — the exact box `hud/left/LeftRail.css`'s
 * `.hud-left-rail` occupies, so this panel's right edge sits at `--rail-w`, strictly left of
 * `hud/PlayBoundary.css`'s own left edge (`--rail-w + --hud-gap`) — clear of the map viewport by
 * construction, with a `--hud-gap` margin to spare. See `FactionPanel.css`'s own header for why
 * `PlayBoundary.css` itself needed no change to express this.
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
