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
 * §3) is its own fixed, top-of-play-area overlay — a sibling of <BottomBar>, no longer nested
 * in its left cluster — occupying the spot the mockup puts it in (top-left of the play area).
 * It replaced Iteration 2's read-only <ResourceCards> strip: a compact 4-field summary
 * (unavailable workers / worker pool / crystal / gas) that opens the resource detail <Modal>
 * on click. It must sit INSIDE <PopLayerProvider> so its modal can portal into the pop layer.
 */
import { TopBar } from './top/TopBar'
import { LeftRail } from './left/LeftRail'
import { BottomBar } from './bottom/BottomBar'
import { ResourceSummaryPanel } from './bottom/ResourceSummaryPanel'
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
        <ResourceSummaryPanel />
      </PopLayerProvider>
    </div>
  )
}
