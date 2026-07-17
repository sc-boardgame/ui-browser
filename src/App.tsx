import { EngineProvider } from './engine/EngineProvider'
import { MapViewport } from './scene/MapViewport'
import { HudOverlay } from './hud/HudOverlay'

function App() {
  return (
    <div id="app-root">
      <EngineProvider>
        <MapViewport />
        <HudOverlay />
      </EngineProvider>
    </div>
  )
}

export default App
