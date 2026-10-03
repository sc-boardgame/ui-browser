/**
 * Area 1 — Left rail (docs .../05-component-specs.md §1.1, .../03-layout-system.md §1).
 * Pinned to the left edge, `--rail-w` wide, spanning from below the top bar to above
 * the bottom bar. Renders one <PlayerCard> per opponent (excludes the local player —
 * whose own copy of the same card is rendered by `hud/bottom/BottomHud.tsx` in the
 * bottom-left corner of the SAME screen column; camera focus for opponents remains out
 * of scope, see planet click in the Scene agent's code instead).
 *
 * [Iteration 16] `<PlayerOverviewCard>` (name + hero badge + conquest number + a static
 * decorative swatch strip) is replaced by `<PlayerCard>`, the maintainer's designed card —
 * see that component's header for what it shows and why the same component serves both
 * this rail and the bottom-left corner.
 */
import { useGameStore } from '../../state/gameStore'
import { selectOpponents } from '../common/opponents'
import { PlayerCard } from './PlayerCard'
import { PlayerSeat } from '../inplay/PlayerInPlayPanel'
import './LeftRail.css'

export function LeftRail() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const opponents = selectOpponents(players, localPlayerId)

  return (
    // `--rail-count` is the one input the rail's card-fitting arithmetic cannot get from CSS: how
    // many cards are about to stack in this column. `LeftRail.css` uses it to shrink the cards just
    // enough that all of them fit without scrolling — the maintainer's "up to 5 players" case. See
    // that file's `--rail-fit-card-w` block.
    <div
      className="hud-left-rail"
      aria-label="Opponents"
      style={{ ['--rail-count' as string]: Math.max(1, opponents.length) }}
    >
      {/* Each card sits in a seat with its in-play tab beside it (`hud/inplay/PlayerInPlayPanel.tsx`). */}
      {opponents.map((player) => (
        <PlayerSeat key={player.id} player={player}>
          <PlayerCard player={player} />
        </PlayerSeat>
      ))}
    </div>
  )
}
