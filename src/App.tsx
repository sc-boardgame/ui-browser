import { ConsoleProvider } from './console/ConsoleProvider'
import { EngineProvider } from './engine/EngineProvider'
import { MapViewport } from './scene/MapViewport'
import { HudOverlay } from './hud/HudOverlay'
import { FactionTheme } from './hud/useFactionTheme'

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
          <MapViewport />
          <HudOverlay />
        </EngineProvider>
      </ConsoleProvider>
    </div>
  )
}

export default App
