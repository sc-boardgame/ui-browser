/**
 * Real HUD overlay (replaces the Phase-0 stub) — docs .../03-layout-system.md §2,
 * .../05-component-specs.md, .../07-milestones-and-acceptance.md Phases 2/5/6.
 *
 * Stays `position:fixed; inset:0; pointer-events:none` (the `.hud-overlay` class from
 * src/index.css, unedited) so the empty center click/drag-throughs to the Canvas
 * underneath (the Scene agent's <MapViewport>). Each panel (<TopBar>, <LeftRail>,
 * <BottomBar>) re-enables `pointer-events: auto` on itself via its own CSS — see each
 * component's file for exact routing. <PopLayerProvider> owns the shared z-hud-pop
 * node that <Card>'s built-in enlarge overlay portals into (docs §2: "grows upward
 * above the bottom bar into the z-40 pop layer; it must not shift map layout").
 *
 * <CardHand> (Iteration 2, docs .../iteration2/03-cards-and-hand.md §3.3) was
 * previously mounted here as its own fixed, centered overlay. Reworked: it's compact
 * and inline now, so it's back inside <BottomBar>'s own flex flow (its right cluster,
 * just before <DrawDiscardPiles> — see BottomBar.tsx) instead of floating above
 * everything as a sibling here.
 *
 * <ResourceSummaryPanel> (Iteration 3, docs .../iteration3/03-resources-worker-pool-and-modal.md
 * §3) was ALSO previously mounted here as its own fixed, top-of-play-area overlay — floating
 * over the map, which read wrong (iteration 3.1 fix pass item 1: maintainer feedback + the
 * `current-2.png` screenshot). It now lives INLINE inside <BottomBar>'s flex flow, next to
 * <EventCardsInPlay>, in the bottom play-area row like every other bottom-bar segment — see
 * BottomBar.tsx. It must still sit INSIDE <PopLayerProvider> (via BottomBar, which is itself
 * inside the provider below) so its modal can portal into the pop layer.
 *
 * <ConsolePanel> (hookup Phase 2, Stream C, docs
 * .../hookup1-plan/hookup1-phase2/03-panel-shell-and-screens.md) is a self-contained
 * "visualization of the separate ui-console/ application": a right-edge toggle + a persistent
 * floating panel driving the shared `GameSession`. As of hookup Phase 3 (doc 02 §2.1),
 * <ConsoleProvider> is hoisted to the App root (above <EngineProvider>, so the map side can reach
 * the SAME session too) — this component renders <ConsolePanel> bare, using that ambient
 * provider, rather than wrapping it in its own. Mounted as a sibling AFTER <BottomBar>, inside
 * <PopLayerProvider> per doc 03's mount-point note (it may, but does not currently, use the
 * shared pop-layer portal — see ConsolePanel.tsx).
 *
 * <ConfirmModal> (Iteration 6, Stream G, docs .../iteration6/09-confirm-modal.md §2) is the
 * reusable red/dotted confirmation dialog — mounted here unconditionally (see the inline comment
 * below for why it is NOT gated by live mode like <LiveHud>), driven by `state/confirmStore.ts`'s
 * `requestConfirm()` from anywhere (first caller: doc 08's entity-click destroy, from
 * `src/live/**`).
 *
 * <SetupStaging> (Iteration 7, Stream B, doc 03 §3) is the Setup-phase staging area — mounted here
 * UNCONDITIONALLY, the same "a component that must observe a step transition cannot be mounted
 * behind that step" discipline `<BuildOverlay>` uses (see that component's own header), except
 * `<SetupStaging>` needs no separate trigger to mount behind at all: it renders `null` itself
 * whenever mock mode is active or the current `SetupFrame.step` has no row in decision D5's table
 * — see `SetupStaging.tsx`'s own header for the full gate.
 *
 * <FactionPicker> (iteration7, Stream A, doc 02 §7) is the six-card faction-choice row for Setup's
 * `CHOOSE_FACTIONS` step — mounted unconditionally, same discipline as `<BuildOverlay>`: it must
 * OBSERVE the step transition, so it can't be mounted behind it. Renders `null` unless
 * `useFactionPickerActive()` is true (live mode + the right frame); mock mode mounts nothing new.
 *
 * <CombatViewport> (Iteration 8 part one, docs .../iteration8/02-viewport-shell-and-layout.md §5) is
 * the full-screen combat modal — the LAST sibling, inside <PopLayerProvider> (it must be inside for
 * its <Modal>'s portal to find the pop-layer node). Same discipline as the four overlays above:
 * mounted UNCONDITIONALLY, renders `null` itself while `state/combatStore.ts`'s `open` is false.
 * Here the reason is weaker than theirs — combat has an explicit debug trigger, so it does not need
 * to OBSERVE a transition — but consistency with the existing overlays is worth more than the saved
 * mount, and part two WILL need it to observe a `BattleFrame` appearing.
 *
 * This file was touched exactly once by iteration 8 (the Wave-0 skeleton commit, doc 08 §2/§3)
 * until iteration 11 M2 added `<EventCardTray>` below — a SECOND, deliberate exception to that
 * claim, for the same reason `<SetupStaging>`/`<FactionPicker>`/`<CombatViewport>` are already
 * here: `<EventCardTray>` must OBSERVE a step transition (Regrouping's `PLAY_EVENT_CARDS`), so it
 * cannot be mounted behind that step. See `EventCardTray.tsx`'s own header for why it lives in
 * `src/hud/event/` rather than `src/live/hud/` (a CORRECTION to
 * `docs/agents/tasks/iteration11/01-architecture.md` §2/§2.1, made in this same commit) — it needs
 * `<Card>`'s portal-enlarge mechanism, a `hud/**`-only capability, the same reason
 * `<SetupStaging>` needs `hud/common/staging/StagingTile.tsx`'s `<Canvas>`.
 *
 * `<CommonPlayArea>` (iteration 12, M6, R-B, doc `.../iteration12/03-new-surfaces.md` §2.2) is a
 * THIRD such exception, mounted unconditionally below for the weaker-but-consistent reason
 * `<CombatViewport>`'s own header already argues: it doesn't strictly need to OBSERVE a step
 * transition (it just gates on "is the common play area non-empty"), but it needs the same
 * `hud/**`-only `<Card>` rendering capability every sibling here needs, and mounting it beside
 * them is worth more than a special case. Renders `null` whenever
 * `localPlayer.eventCardsInCommonPlay` is empty or absent — see that component's own header.
 *
 * `<OpponentPlayAreaPicker>` (iteration 12, M5, R-A, doc `.../iteration12/03-new-surfaces.md` §1)
 * is a FOURTH such exception, for the same `<Card>`-rendering-capability reason as its siblings
 * above. It genuinely DOES need to observe a transition (the tray selecting a card whose plan is
 * `{kind:'target', targetKind:'inPlayCard'}`), the same discipline `<EventCardTray>` itself
 * follows one level up. Renders `null` whenever `useOpponentEventCardTargets()` has nothing to
 * show — see that component's own header.
 */
import { TopBar } from './top/TopBar'
import { LeftRail } from './left/LeftRail'
import { PlayerCardOverlay } from './left/PlayerCardOverlay'
import { BottomHud } from './bottom/BottomHud'
import { PlayBoundary } from './PlayBoundary'
import { PopLayerProvider } from './common/PopLayer'
import { ConfirmModal } from './common/ConfirmModal'
import { ConsolePanel } from '../console/ConsolePanel'
import { LiveHud } from '../live/hud/LiveHud'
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
      {/* Screen-fixed green frame (Phase 7, doc 04 §6.6) — rendered first (behind the
          panels in DOM/paint order); pointer-events:none throughout. */}
      <PlayBoundary />
      {/* [Iteration 16 follow-up] The build-version readout used to render here, fixed in the
          top-left corner. It moved into the top-bar menu's popover (`hud/top/TopBar.tsx`) — that
          corner is now the left rail's first player card. See VersionBadge.tsx's own header. */}
      <PopLayerProvider>
        <TopBar />
        <LeftRail />
        {/* [Iteration 16 follow-up] The player card's large view — opened by clicking an opponent's
            card, centred over everything. See PlayerCardOverlay.tsx's own header. */}
        <PlayerCardOverlay />
        <BottomHud />
        <ConsolePanel />
        {/* Live-mode overlays (chooser popover + rejection toasts) — mounts nothing in mock. */}
        <LiveHud />
        {/* [Iteration 6, Stream G, doc 09 §2] Generic confirm modal — NOT gated by live mode
            (unlike <LiveHud>); mounted unconditionally, renders nothing while confirmStore has no
            pending request. */}
        <ConfirmModal />
        {/* [Iteration 7, Stream B, doc 03 §3] Setup staging area — mounted unconditionally; see
            this file's header and SetupStaging.tsx's own for the render gate. */}
        <SetupStaging />
        {/* [Iteration 13, M14, doc `.../iteration13/02-platform-foundations.md` §5.3] The Setup
            planet rotate buttons — a maintainer ruling, closing Q2. Unconditional mount, own
            fixed-position element (deliberately NOT a child of <SetupStaging> — hazard H14, see
            SetupRotateButtons.tsx's own header); renders null outside live mode and outside the
            two planet-placement steps. */}
        <SetupRotateButtons />
        {/* [Iteration 7, Stream A, doc 02 §7] The Setup faction picker — unconditional mount,
            renders null outside CHOOSE_FACTIONS (see this component's own header). */}
        <FactionPicker />
        {/* [Iteration 8 part one, doc 02 §5] The full-screen combat viewport — unconditional
            mount, renders null while `combatStore.open` is false (see this file's header and
            CombatViewport.tsx's own). Must stay INSIDE <PopLayerProvider> for its Modal portal. */}
        <CombatViewport />
        {/* [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2] The event-card tray —
            unconditional mount, renders null outside Regrouping's PLAY_EVENT_CARDS step (see this
            file's header and EventCardTray.tsx's own for the placement CORRECTION). Must stay
            INSIDE <PopLayerProvider> so <Card>'s forceEnlarged portal finds the pop-layer node. */}
        <EventCardTray />
        {/* [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] R4d's
            staging area for an Event card's unit gift — unconditional mount, renders null unless
            `legal` is offering a `GainUnitsChoice` for the selected card (see that component's own
            header: "open" is emergent, there is no `openStaging()`). Inside <PopLayerProvider>
            because it is a <Modal>, exactly like <SetupStaging> above. */}
        <EventCardStaging />
        {/* [Iteration 12, M6, R-B] The common play area's top-left corner — unconditional mount,
            renders null while `localPlayer.eventCardsInCommonPlay` is empty/absent (see this
            file's header and CommonPlayArea.tsx's own). Display only. */}
        <CommonPlayArea />
        {/* The one open player's in-play panel, beside that player's card. Mounted here rather than
            inside the card: the opponent rail is a scroll container and would clip a panel opening
            sideways out of it. Inside <PopLayerProvider> for <Card>'s enlarge portal. */}
        <PlayerInPlayPanelHost />
        {/* [Iteration 12, M5, R-A] The opponents' play-area picker (Saboteur, Informant, The End
            Draws Near) — unconditional mount, renders null unless the tray's selected card is
            currently a `{kind:'target', targetKind:'inPlayCard'}` plan (see this file's header
            discipline and OpponentPlayAreaPicker.tsx's own for the render gate). Must stay INSIDE
            <PopLayerProvider> so <Card>'s hover-enlarge portal finds the pop-layer node. */}
        <OpponentPlayAreaPicker />
        {/* sc-boardgame/ui-browser#90: a special Research order's purchased cards, picked face up
            — unconditional mount, renders null unless `legal` offers one to take to hand. */}
        <ResearchCardPicker />
        {/* sc-boardgame/ui-browser#100: the Brood War installation token the viewer owes the board
            (Cerebrate Doggath at Regrouping; The Overmind / Warp Gate at Setup, where it takes
            <SetupStaging>'s place) — unconditional mount, renders null unless `legal` offers a
            `PlaceInstallation`. A <Modal>, so inside <PopLayerProvider> like its siblings.
            Now mounted through <OwedTokenStaging>, which also hosts its sibling — Tactical
            Mastery's conquest-point tokens — and keeps at most one of the two on screen. */}
        <OwedTokenStaging />
        {/* The pending hero's staging area (PlaceHero / Torrasque's RespawnHero) — unconditional
            mount, renders null unless `legal` offers one (see HeroStaging.tsx's own header). */}
        <HeroStaging />
      </PopLayerProvider>
    </div>
  )
}
