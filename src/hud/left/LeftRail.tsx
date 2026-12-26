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
import { useBuildStore } from '../build/buildStore'
import { useGameStore } from '../../state/gameStore'
import { selectOpponents } from '../common/opponents'
import { PlayerCard } from './PlayerCard'
import { PlayerSeat } from '../inplay/PlayerInPlayPanel'
import './LeftRail.css'

export function LeftRail() {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const buildOpen = useBuildStore((s) => s.open)
  const opponents = selectOpponents(players, localPlayerId)

  return (
    // The Build screen's Resources panel lies over the rail; hiding it keeps card edges from showing.
    <div className="hud-left-rail" aria-label="Opponents" style={buildOpen ? { visibility: 'hidden' } : undefined}>
      {opponents.map((player) => (
        <PlayerSeat key={player.id} player={player}>
          <PlayerCard player={player} />
        </PlayerSeat>
      ))}
    </div>
  )
}
