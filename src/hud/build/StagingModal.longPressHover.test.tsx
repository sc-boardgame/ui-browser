// @vitest-environment jsdom
/**
 * `StagingModal.longPressHover.test.tsx` — Iteration 13, M5 (docs
 * `.../iteration13/02-platform-foundations.md` §5.2, `.../iteration13/04-milestones.md` §2 M5,
 * hazard H5).
 *
 * `StagingModal.tsx`'s own header comment (next to `rawHoveredItemIdRef`/`pointerTypeRef`) explains
 * WHY this call site needs its own bespoke wiring rather than a plain `useLongPressHover` spread:
 * `StagingCanvas.tsx`'s `ParkedItem` — a file this milestone does not own — calls `onHoverItem(id)`
 * directly from its own `onPointerOver`/`onPointerOut`, with no `pointerType`/travel data threaded
 * through. This file pins the workaround that lives entirely on the `StagingModal` side of that
 * boundary: a capture-phase listener on `.staging-modal__drop` tracks the ACTIVE pointer's type
 * ahead of `StagingCanvas`'s own `onHoverItem` call, and `handleHoverItem` uses it to decide whether
 * to apply an id to `hoveredItemId` immediately (mouse) or leave it for the long-press gate.
 *
 * Mirrors `StagingModal.technologyHover.test.tsx`'s own mocking shape (`@react-three/fiber` and
 * `StagingCanvas` stubbed away — jsdom has no WebGL) but ALSO dispatches real native `PointerEvent`s
 * at `.staging-modal__drop`, since THIS suite is exactly about the pointer-type/travel bookkeeping
 * that file's `hover(id)` helper bypasses entirely.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { LONG_PRESS_MS } from '../common/useLongPressHover'

let hoverItem: ((id: string | null) => void) | undefined
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))
vi.mock('./StagingCanvas', () => ({
  StagingCanvas: (props: { onHoverItem?: (id: string | null) => void }) => {
    hoverItem = props.onHoverItem
    return null
  },
}))

import { cardId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore } from '../../state/placementStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { StagingModal } from './StagingModal'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

const TECHNOLOGY_ITEM: PlacedItem = {
  id: 'placed-1',
  kind: 'technology',
  technologyId: 'Burrow',
  x: 0.5,
  y: 0.5,
}

function seedCatalog(): void {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        61: { id: cardId(61), name: 'Burrow', art: '/assets/cards/technology/queenofblades/burrow-1.jpg' },
      },
      technologyCardIds: { ...s.catalog.technologyCardIds, Burrow: cardId(21) },
      factionTechnologyCardIds: { ...s.catalog.factionTechnologyCardIds, KERRIGAN: [cardId(61)] },
    },
  }))
}

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildDragProvider>
          <StagingModal
            race="zerg"
            color="#fff"
            leaderSlug="queenofblades"
            tracks={TRACKS}
            raceCosts={RACE_COSTS}
          />
        </BuildDragProvider>
      </PopLayerProvider>,
    )
  })
}

const popup = () => document.querySelector('.hud-card-enlarged') as HTMLElement | null
const dropEl = () => document.querySelector('.staging-modal__drop') as HTMLElement

function dispatch(type: string, init: Partial<PointerEventInit> & { pointerType?: string } = {}): void {
  act(() => {
    dropEl().dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: 0,
        clientY: 0,
        ...init,
      }),
    )
  })
}

function hover(id: string | null): void {
  act(() => {
    hoverItem?.(id)
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  hoverItem = undefined
  seedCatalog()
  useBuildStore.setState({ items: [TECHNOLOGY_ITEM] })
  usePlacementStore.setState({ drag: null })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useBuildStore.setState({ items: [] })
  usePlacementStore.setState({ drag: null })
  vi.useRealTimers()
})

describe('StagingModal — long-press as hover for a touch/pen pointer over a parked item (M5)', () => {
  it('mouse: hover still applies immediately, unchanged (the pre-existing behaviour, byte-identical)', () => {
    render()
    dispatch('pointerover', { pointerType: 'mouse' })
    hover(TECHNOLOGY_ITEM.id)
    expect(popup()).not.toBeNull()
  })

  it('touch: a bare hover report does NOT show the popup before a long press', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    expect(popup()).toBeNull()
  })

  it('touch: the popup appears once the press is held past LONG_PRESS_MS (done-when #1)', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    expect(popup()).toBeNull()
    advance(LONG_PRESS_MS)
    expect(popup()).not.toBeNull()
  })

  it('touch: does not fire before LONG_PRESS_MS elapses', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    advance(LONG_PRESS_MS - 1)
    expect(popup()).toBeNull()
  })

  it('touch: a move past CLICK_TRAVEL_THRESHOLD_PX cancels the timer — the popup never opens over a drag (H5, done-when #2)', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch', clientX: 0, clientY: 0 })
    dispatch('pointermove', { pointerType: 'touch', clientX: CLICK_TRAVEL_THRESHOLD_PX + 10, clientY: 0 })
    advance(LONG_PRESS_MS * 5)
    expect(popup()).toBeNull()
  })

  it('touch: pointercancel retracts an already-open popup (done-when #3)', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    advance(LONG_PRESS_MS)
    expect(popup()).not.toBeNull()
    dispatch('pointercancel', { pointerType: 'touch' })
    expect(popup()).toBeNull()
  })

  it('touch: pointerup retracts an already-open popup', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    advance(LONG_PRESS_MS)
    expect(popup()).not.toBeNull()
    dispatch('pointerup', { pointerType: 'touch' })
    expect(popup()).toBeNull()
  })

  it('touch: pointerleave retracts a still-pending press before it ever opens', () => {
    // React implements the synthetic (non-bubbling) `onPointerLeave` prop from the native,
    // BUBBLING `pointerout` event (the same way it implements `onMouseLeave` from `mouseout`) —
    // a real device never fires bare `pointerleave` at this handler either, so `pointerout` is
    // the faithful native event to dispatch here, not `pointerleave` itself.
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    dispatch('pointerout', { pointerType: 'touch' })
    advance(LONG_PRESS_MS * 5)
    expect(popup()).toBeNull()
  })

  it('touch: an explicit hover-end report (id === null) always clears immediately, even ungated', () => {
    render()
    dispatch('pointerover', { pointerType: 'touch' })
    hover(TECHNOLOGY_ITEM.id)
    dispatch('pointerdown', { pointerType: 'touch' })
    advance(LONG_PRESS_MS)
    expect(popup()).not.toBeNull()
    hover(null)
    expect(popup()).toBeNull()
  })
})
