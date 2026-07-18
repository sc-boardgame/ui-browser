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
 * <CardHand> (Iteration 2, docs .../iteration2/03-cards-and-hand.md §3.3) is rendered
 * here as its own fixed, horizontally-centered overlay — a sibling of <BottomBar>, not
 * nested in its flex flow — so it can protrude past the viewport bottom and lift above
 * everything else without reflowing the bar.
 *
 * <ResourceCards> (Iteration 2, docs .../iteration2/04-resources-and-faction-ui.md §1)
 * is likewise its own fixed, top-of-play-area overlay — a sibling of <BottomBar>, no
 * longer nested in its left cluster — so real resource-card art can occupy the spot the
 * mockup puts it in (top-left of the play area) independent of the bottom bar's flex
 * flow.
 */
import { TopBar } from './top/TopBar'
import { LeftRail } from './left/LeftRail'
import { BottomBar } from './bottom/BottomBar'
import { CardHand } from './bottom/CardHand'
import { ResourceCards } from './bottom/ResourceCards'
import { PlayBoundary } from './PlayBoundary'
import { PopLayerProvider } from './common/PopLayer'

export function HudOverlay() {
  return (
    <div className="hud-overlay">
      {/* Screen-fixed green frame (Phase 7, doc 04 §6.6) — rendered first (behind the
          panels in DOM/paint order); pointer-events:none throughout. */}
      <PlayBoundary />
      <PopLayerProvider>
        <TopBar />
        <LeftRail />
        <BottomBar />
        <CardHand />
        <ResourceCards />
      </PopLayerProvider>
    </div>
  )
}
