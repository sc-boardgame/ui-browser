// @vitest-environment jsdom
/**
 * One close button for the whole inventory.
 *
 * Maintainer: *"remove the cross close buttons on the resource menu and the staging area - there
 * should be only one close button for the entire inventory (all 3 panels)"*.
 *
 * The three panels are three separate `<Modal>` portals from two different mount points — Inventory
 * and Staging from `BuildOverlay.tsx`, Resources from `hud/bottom/ResourceModalHost.tsx` — tiled
 * into one surface by `buildLayout.ts`. Nothing in either file's own tests could see the total,
 * which is precisely the number the ask is about, so this file renders both mount points together
 * (the way `hud/bottom/BottomHud.tsx` mounts them) and counts what the player would actually see.
 *
 * It counts `.hud-modal__close` across the whole POP LAYER rather than per panel, deliberately:
 * every `<Modal>` portals into that one node, so a fourth panel added later with a `×` of its own
 * shows up here without this file being told about it.
 *
 * `@react-three/fiber` is stubbed the way every sibling render test in this directory stubs it —
 * the panels host 3D model tiles and jsdom has no WebGL context. Nothing asserted here is inside a
 * canvas.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore } from '../../state/placementStore'
import { useUiStore } from '../../state/uiStore'
import { ResourceModalHost } from '../bottom/ResourceModalHost'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildOverlay } from './BuildOverlay'
import { useBuildStore } from './buildStore'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useBuildStore.setState({ open: false, items: [] })
  useUiStore.setState({ resourceModalOpen: false, resourceModalOpenedByBuild: false })
  usePlacementStore.setState({ drag: null })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildOverlay />
        <ResourceModalHost />
      </PopLayerProvider>,
    )
  })
}

/** Every `<Modal>` portals into the one shared pop layer, so this is the player's whole view. */
const closeButtons = () => document.querySelectorAll('.hud-modal__close')
const panels = () => document.querySelectorAll('.hud-modal')

describe('the build inventory — three panels, one ×', () => {
  it('opens all three panels', () => {
    render()
    act(() => {
      useBuildStore.getState().openOverlay()
    })
    // Inventory + Staging from `BuildOverlay`, Resources auto-opened by its mount effect
    // (`openResourceModal('build')`) and hosted by `ResourceModalHost`.
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
    expect(useUiStore.getState().resourceModalOpenedByBuild).toBe(true)
    expect(panels()).toHaveLength(3)
  })

  it('renders exactly one close button across all three', () => {
    render()
    act(() => {
      useBuildStore.getState().openOverlay()
    })
    expect(closeButtons()).toHaveLength(1)
  })

  it('the surviving × belongs to the Inventory panel', () => {
    // Not merely "one of them kept it": the ask names the inventory, and the Inventory panel is the
    // one the overlay is titled for. `.build-modal` is `BuildingModal`'s own root.
    render()
    act(() => {
      useBuildStore.getState().openOverlay()
    })
    const owner = closeButtons()[0]?.closest('.hud-modal')
    expect(owner?.querySelector('.build-modal')).not.toBeNull()
  })

  it('that one × closes all three panels, not just its own', () => {
    // The property that makes a single control honest. `onClose` is `closeOverlay`, and
    // `BuildOverlay`'s unmount effect calls `closeResourceModalIfBuildOwned()` — so the Resources
    // panel, which is not even mounted by that component, goes with it.
    render()
    act(() => {
      useBuildStore.getState().openOverlay()
    })
    expect(panels()).toHaveLength(3)

    act(() => {
      ;(closeButtons()[0] as HTMLButtonElement).click()
    })

    expect(useBuildStore.getState().open).toBe(false)
    expect(useUiStore.getState().resourceModalOpen).toBe(false)
    expect(panels()).toHaveLength(0)
  })

  it('the Resources panel keeps its own × when it is NOT part of the inventory', () => {
    // `showClose={!buildOpen}` rather than a flat `false` — see `ResourceModalHost.tsx`'s header.
    // A user-owned open has no overlay `×` to fall back on, and click-away/Escape are both off, so
    // dropping the button unconditionally would strand the panel with no exit at all.
    render()
    act(() => {
      useUiStore.getState().openResourceModal('user')
    })
    expect(useBuildStore.getState().open).toBe(false)
    expect(panels()).toHaveLength(1)
    expect(closeButtons()).toHaveLength(1)
  })
})
