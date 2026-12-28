/**
 * Real HUD overlay (replaces the Phase-0 stub) — docs.../03-layout-system.md
 * §2,.../05-component-specs.md,.../07-milestones-and-acceptance.md Phases 2/5/6.
 *
 * It must still sit INSIDE <PopLayerProvider> so its modal can portal into the pop layer.
 *
 * <FactionPicker> is the six-card faction-choice row for Setup's `CHOOSE_FACTIONS` step —
 * mounted unconditionally, same discipline as `<BuildOverlay>`: it must OBSERVE the step
 * transition, so it can't be mounted behind it.
 */
import { MoveArrow } from './common/MoveArrow'
import { TopBar } from './top/TopBar'
import { LeftRail } from './left/LeftRail'
import { PlayerCardOverlay } from './left/PlayerCardOverlay'
import { DiscardPileViewer } from './piles/DiscardPileViewer'
import { BottomHud } from './bottom/BottomHud'
import { PopLayerProvider } from './common/PopLayer'
import { ConfirmModal } from './common/ConfirmModal'
import { ConsolePanel } from '../console/ConsolePanel'
import { LiveHud } from '../live/hud/LiveHud'
import { ChatWindow } from './chat/ChatWindow'
import { ClockScreens } from './clock/ClockScreens'
import { TurnTimeline } from './clock/TurnTimeline'
import { SetupStaging } from './setup/SetupStaging'
import { SetupRotateButtons } from './setup/SetupRotateButtons'
import { FactionPicker } from './setup/FactionPicker'
import { CombatViewport } from './combat/CombatViewport'
import { EventCardTray } from './event/EventCardTray'
import { EventCardStaging } from './event/EventCardStaging'
import { CommonPlayArea } from './event/CommonPlayArea'
import { PlayerInPlayPanelHost } from './inplay/PlayerInPlayPanel'
import { OpponentPlayAreaPicker } from './event/OpponentPlayAreaPicker'
import { ResearchCardPicker } from './research/ResearchCardPicker'
import { HeroStaging } from './hero/HeroStaging'
import { OwedTokenStaging } from './staging/OwedTokenStaging'

export function HudOverlay() {
  return (
    <div className="hud-overlay">
      {/*
       * Screen-fixed green frame — rendered first (behind the panels in DOM/paint order);
       * pointer-events:none throughout.
       */}
      {/*
       * It moved into the top-bar menu's popover (`hud/top/TopBar.tsx`) — that corner is now
       * the left rail's first player card. See VersionBadge.tsx's own header.
       */}
      <PopLayerProvider>
        <MoveArrow />
        <TopBar />
        <LeftRail />
        {/*
         * The player card's large view — opened by clicking an opponent's card, centred over
         * everything. See PlayerCardOverlay.tsx's own header.
         */}
        <PlayerCardOverlay />
        <DiscardPileViewer />
        <BottomHud />
        <ConsolePanel />
        {/* Live-mode overlays (chooser popover + rejection toasts) — mounts nothing in mock. */}
        <LiveHud />
        <ChatWindow />
        <TurnTimeline />
        <ClockScreens />
        {/*
         * Generic confirm modal — NOT gated by live mode (unlike <LiveHud>); mounted
         * unconditionally, renders nothing while confirmStore has no pending request.
         */}
        <ConfirmModal />
        <SetupStaging />
        {/*
         * Unconditional mount, own fixed-position element; renders null outside live mode and
         * outside the two planet-placement steps.
         */}
        <SetupRotateButtons />
        {/* The Setup faction picker — unconditional mount, renders null outside CHOOSE_FACTIONS. */}
        <FactionPicker />
        {/*
         * The full-screen combat viewport — unconditional mount, renders null while
         * `combatStore.open` is false. Must stay INSIDE <PopLayerProvider> for its Modal
         * portal.
         */}
        <CombatViewport />
        {/*
         * The event-card tray — unconditional mount, renders null outside Regrouping's
         * PLAY_EVENT_CARDS step. Must stay INSIDE <PopLayerProvider> so <Card>'s forceEnlarged
         * portal finds the pop-layer node.
         */}
        <EventCardTray />
        {/*
         * R4d's staging area for an Event card's unit gift — unconditional mount, renders null
         * unless `legal` is offering a `GainUnitsChoice` for the selected card. Inside
         * <PopLayerProvider> because it is a <Modal>, exactly like <SetupStaging> above.
         */}
        <EventCardStaging />
        {/*
         * The common play area's top-left corner — unconditional mount, renders null while
         * `localPlayer.eventCardsInCommonPlay` is empty/absent. Display only.
         */}
        <CommonPlayArea />
        {/* The one open player's in-play panel, beside that player's card. Mounted here rather than
            inside the card: the opponent rail is a scroll container and would clip a panel opening
            sideways out of it. Inside <PopLayerProvider> for <Card>'s enlarge portal. */}
        <PlayerInPlayPanelHost />
        {/*
         * The opponents' play-area picker (Saboteur, Informant, The End Draws Near) —
         * unconditional mount, renders null unless the tray's selected card is currently a
         * `{kind:'target', targetKind:'inPlayCard'}` plan. Must stay INSIDE <PopLayerProvider>
         * so <Card>'s hover-enlarge portal finds the pop-layer node.
         */}
        <OpponentPlayAreaPicker />
        {/* sc-boardgame/ui-browser#90: a special Research order's purchased cards, picked face up
            — unconditional mount, renders null unless `legal` offers one to take to hand. */}
        <ResearchCardPicker />
        {/*
         * sc-boardgame/ui-browser#100: the Brood War installation token the viewer owes the
         * board (Cerebrate Doggath at Regrouping; The Overmind / Warp Gate at Setup, where it
         * takes <SetupStaging>'s place) — unconditional mount, renders null unless `legal`
         * offers a `PlaceInstallation`. A <Modal>, so inside <PopLayerProvider> like its
         * siblings.
         */}
        <OwedTokenStaging />
        {/* The pending hero's staging area (PlaceHero / Torrasque's RespawnHero) — unconditional
            mount, renders null unless `legal` offers one (see HeroStaging.tsx's own header). */}
        <HeroStaging />
      </PopLayerProvider>
    </div>
  )
}
