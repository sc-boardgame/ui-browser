import { BottomHud } from '../hud/bottom/BottomHud'
import { CombatViewport } from '../hud/combat/CombatViewport'
import { MoveArrow } from '../hud/common/MoveArrow'
import { PopLayerProvider } from '../hud/common/PopLayer'
import { CommonPlayArea } from '../hud/event/CommonPlayArea'
import { PlayerInPlayPanelHost } from '../hud/inplay/PlayerInPlayPanel'
import { LeftRail } from '../hud/left/LeftRail'
import { PlayerCardOverlay } from '../hud/left/PlayerCardOverlay'
import { DiscardPileViewer } from '../hud/piles/DiscardPileViewer'
import { TopBar } from '../hud/top/TopBar'
import { useCombatStore } from '../state/combatStore'
import { useGameStore } from '../state/gameStore'
import { namePlayers } from '../state/playerNames'
import { useReplayMode } from '../state/replayMode'
import '../live/hud/LiveHud.css'

/** Follows the timeline, so unlike the live log it stands still when the replay does. In a battle
 *  `hud/combat/CombatReplayLine.tsx` says it instead. */
function ReplayLog() {
  const lines = useReplayMode((s) => s.lines)
  const players = useGameStore((s) => s.players)
  const inBattle = useCombatStore((s) => s.open)
  if (inBattle || lines.length === 0) return null
  return (
    <div className="live-event-notices" aria-label="Recent events">
      {lines.map((line, i) => {
        const badge = players.find((p) => p.id === line.player)?.heroArt
        return (
          <div className="live-event-notice" key={`${i}.${line.text}`}>
            {badge ? <img src={badge} alt="" draggable={false} /> : null}
            <span>{namePlayers(line.text)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** The parts of the game's HUD that show something; none of those that ask for a move. */
export function ReplayHud() {
  return (
    <div className="hud-overlay">
      <PopLayerProvider>
        <MoveArrow />
        <TopBar />
        <LeftRail />
        <PlayerCardOverlay />
        <DiscardPileViewer />
        <BottomHud />
        <ReplayLog />
        <CombatViewport />
        <CommonPlayArea />
        <PlayerInPlayPanelHost />
      </PopLayerProvider>
    </div>
  )
}
