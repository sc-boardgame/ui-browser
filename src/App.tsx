import { ConsoleProvider } from './console/ConsoleProvider'
import { EngineProvider } from './engine/EngineProvider'
import { MapViewport } from './scene/MapViewport'
import { HudOverlay } from './hud/HudOverlay'
import { FactionTheme } from './hud/useFactionTheme'
import { UiScale } from './hud/UiScale'
import { FullscreenGesture } from './hud/FullscreenGesture'
import { OrientationGate } from './hud/OrientationGate'
import { ContextMenuSuppressor } from './hud/ContextMenuSuppressor'
import { ErrorBoundary, SceneCrashed } from './shell/ErrorBoundary'

function App() {
  return (
    <div id="app-root">
      {/* Hoisted to the App root (hookup Phase 3, doc 02 §2.1): ConsoleProvider owns the ONE
          GameSession shared by the console panel AND the map. EngineProvider (below) reads it via
          useConsole() to select mock vs. live rendering — the dependency arrow is
          EngineProvider -> useConsole(), never the reverse. ConsoleProvider's own internals are
          unchanged; only the mount point moved (it used to wrap only <ConsolePanel/> inside
          HudOverlay). */}
      <ConsoleProvider>
        <EngineProvider>
          {/* Stream B3: render-nothing effect that keeps `--faction-accent` (see index.css)
              in sync with the local player's faction color, so HUD chrome re-tints itself.
              Needs the store seeded by EngineProvider, so it's mounted inside it. */}
          <FactionTheme />
          {/* Iteration 13, M1: render-nothing effect that keeps `--ui-scale`/`--ui-font-scale`
              (see index.css) in sync with the live viewport, same shape as <FactionTheme/> just
              above. Does not need anything EngineProvider seeds, but is mounted alongside it,
              per docs/agents/tasks/iteration13/03-scaling-and-fit.md §2.2. */}
          <UiScale />
          {/* Mobile-only, first-tap fullscreen (maintainer ruling — see
              src/platform/mobilePwa.ts's header). Mounted alongside <UiScale/> for the same
              "no store dependency, but consistent with its siblings' mount point" reason;
              reads useUiStore/usePlacementStore imperatively rather than needing anything
              EngineProvider seeds. Renders nothing, attaches no listener at all on desktop. */}
          <FullscreenGesture />
          {/* The Android half of "no long-press marking/copy menu over the app" — iOS gets it
              from `-webkit-touch-callout: none` in index.css, a property Blink never implemented,
              so Android needs the `contextmenu` event cancelled instead. Renders nothing; the
              console panel and every editable field keep their menu. See
              `src/platform/contextMenuPolicy.ts`. */}
          <ContextMenuSuppressor />
          {/* [Iteration 16 follow-up] Landscape-only on handhelds — asks for the real
              `screen.orientation.lock` where it exists, and covers the app with a rotate-me gate
              where it does not (every iOS browser). See `platform/orientationLock.ts`. */}
          <OrientationGate />
          <ErrorBoundary fallback={<SceneCrashed what="map" />}>
            <MapViewport />
          </ErrorBoundary>
          <HudOverlay />
        </EngineProvider>
      </ConsoleProvider>
    </div>
  )
}

export default App
