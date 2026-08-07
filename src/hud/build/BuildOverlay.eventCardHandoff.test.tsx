// @vitest-environment jsdom
/**
 * `<BuildOverlay>` — the M5 technology handoff's OPEN half (iteration 11, M5; doc
 * `.../iteration11/03-resolution-kinds/10-purchaseTechnology.md`).
 *
 * `EventCardOptionsRow.test.tsx` pins that clicking the `overlayTechnology` handoff button bumps
 * `uiStore.buildOverlayOpenRequest`; `BuildingModal.cardFundedTechnology.test.tsx` (§13.19,
 * UNTOUCHED by this milestone) pins that the Technology page renders once the overlay is open and
 * `legal` offers a card-funded purchase. Neither file proves the two halves are actually wired
 * together — that a bump of the request field really does flip `buildStore.open` — which is what
 * this file pins, in mock mode (no live session needed: `useOverlayPage`/
 * `useCardFundedTechnologiesOnOffer` both degrade to `null`/`[]` there regardless, so this is a
 * pure test of the request→open bridge, not of the page it lands on).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The same stub `hud/setup/SetupStaging.test.tsx` and `hud/build/BuildingModal.units.test.tsx`
// carry, for the same reason: once open, this overlay's Inventory tiles each frame a real 3D asset
// in a mini `<Canvas>`, and `@react-three/fiber`'s `<Canvas>` needs a `ResizeObserver` + WebGL
// context jsdom does not have — it throws on mount. Nothing this file asserts on lives inside the
// canvas (`open`, and the plain `.build-modal` DOM), so stubbing it to render nothing is inert here.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PopLayerProvider } from '../common/PopLayer'
import { useBuildStore } from './buildStore'
import { BuildOverlay } from './BuildOverlay'

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildOverlay />
      </PopLayerProvider>,
    )
  })
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  setLiveSession(null) // mock mode — `useOverlayPage()`/`useCardFundedTechnologiesOnOffer()` both degrade
  useBuildStore.setState({ open: false, items: [] })
  useUiStore.setState({ buildOverlayOpenRequest: 0 })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  useLiveStore.getState().clear()
})

describe('<BuildOverlay> — the event-card handoff request (iteration 11, M5)', () => {
  it('renders nothing while closed and no request has been made', () => {
    render()
    expect(useBuildStore.getState().open).toBe(false)
    expect(container.querySelector('.build-modal')).toBeNull()
  })

  it('requestBuildOverlayOpen() opens the overlay — the SAME open() the manual Build button calls', () => {
    render()
    act(() => {
      useUiStore.getState().requestBuildOverlayOpen()
    })
    expect(useBuildStore.getState().open).toBe(true)
    expect(container.querySelector('.build-modal')).not.toBeNull()
  })

  it('never auto-opens on mount — only a REQUEST (never a bare render) flips it', () => {
    // Mounting itself must not bump `open`; only calling the action does. Guards against the
    // effect firing on `buildOverlayOpenRequest`'s OWN initial value rather than on a change.
    render()
    expect(useBuildStore.getState().open).toBe(false)
  })

  it('does not reopen on an unrelated re-render once the player has closed it (steady state)', () => {
    render()
    act(() => {
      useUiStore.getState().requestBuildOverlayOpen()
    })
    expect(useBuildStore.getState().open).toBe(true)

    act(() => {
      useBuildStore.getState().closeOverlay()
    })
    expect(useBuildStore.getState().open).toBe(false)

    // An unrelated store update re-renders the component; `buildOverlayOpenRequest` itself hasn't
    // changed again, so the request-watching effect must not re-fire and spring the overlay back.
    act(() => {
      useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer } }))
    })
    expect(useBuildStore.getState().open).toBe(false)
  })

  it('a second, later request reopens it even after the player closed the first one', () => {
    render()
    act(() => {
      useUiStore.getState().requestBuildOverlayOpen()
    })
    act(() => {
      useBuildStore.getState().closeOverlay()
    })
    expect(useBuildStore.getState().open).toBe(false)

    act(() => {
      useUiStore.getState().requestBuildOverlayOpen()
    })
    expect(useBuildStore.getState().open).toBe(true)
  })
})
