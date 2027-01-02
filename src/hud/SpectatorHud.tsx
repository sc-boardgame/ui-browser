import { LiveHud } from '../live/hud/LiveHud'
import { ChatWindow } from './chat/ChatWindow'
import { ClockScreens } from './clock/ClockScreens'
import { TurnTimeline } from './clock/TurnTimeline'
import { CombatViewport } from './combat/CombatViewport'
import { MoveArrow } from './common/MoveArrow'
import { PopLayerProvider } from './common/PopLayer'
import { PlayerInPlayPanelHost } from './inplay/PlayerInPlayPanel'
import { LeftRail } from './left/LeftRail'
import { PlayerCardOverlay } from './left/PlayerCardOverlay'
import { DiscardPileViewer } from './piles/DiscardPileViewer'
import { TopBar } from './top/TopBar'

/** For who watches without a seat: every player is in the rail, and nothing asks for a move. */
export function SpectatorHud() {
  return (
    <div className="hud-overlay">
      <PopLayerProvider>
        <MoveArrow />
        <TopBar />
        <LeftRail />
        <PlayerCardOverlay />
        <DiscardPileViewer />
        <LiveHud />
        <ChatWindow />
        <TurnTimeline />
        <ClockScreens />
        <CombatViewport />
        <PlayerInPlayPanelHost />
      </PopLayerProvider>
    </div>
  )
}
