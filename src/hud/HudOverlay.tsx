/**
 * Real HUD overlay (replaces the Phase-0 stub) — docs .../03-layout-system.md §2,
 * .../05-component-specs.md, .../07-milestones-and-acceptance.md Phases 2/5/6.
 *
 * Stays `position:fixed; inset:0; pointer-events:none` (the `.hud-overlay` class from
 * src/index.css, unedited) so the empty center click/drag-throughs to the Canvas
 * underneath (the Scene agent's <MapViewport>). Each panel (<TopBar>, <LeftRail>,
 * <BottomBar>) re-enables `pointer-events: auto` on itself via its own CSS — see each
 * component's file for exact routing. <PopLayerProvider> owns the shared z-hud-pop
 * node that <Card>'s enlarge overlay and <CardHand>'s open fan portal into (docs §2:
 * "grows upward above the bottom bar into the z-40 pop layer; it must not shift map
 * layout").
 */
import { TopBar } from './top/TopBar'
import { LeftRail } from './left/LeftRail'
import { BottomBar } from './bottom/BottomBar'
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
      </PopLayerProvider>
    </div>
  )
}
