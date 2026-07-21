import { ConsoleProvider } from './console/ConsoleProvider'
import { EngineProvider } from './engine/EngineProvider'
import { MapViewport } from './scene/MapViewport'
import { HudOverlay } from './hud/HudOverlay'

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
          <MapViewport />
          <HudOverlay />
        </EngineProvider>
      </ConsoleProvider>
    </div>
  )
}

export default App
