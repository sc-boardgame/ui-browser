// @vitest-environment jsdom
/**
 * Render tests for the parked-technology hover popup (maintainer request: *"I also want to see the
 * technology card pop up when hovering over it in the staging area. When dragging it it needs to
 * disappear though"*).
 *
 * `StagingModal` owns the popup rather than `StagingCanvas` because a parked card is an R3F mesh —
 * there is no DOM card to hover and no portal to render from inside that reconciler. The canvas
 * reports the hovered item id up through its existing `onHoverItem` callback (already there for the
 * per-item cost chip) and this modal decides what to show.
 *
 * `@react-three/fiber` is stubbed exactly as `BuildingModal.units.test.tsx` stubs it — the 3D
 * content is not what's under test, and jsdom has no WebGL. That means `onHoverItem` is never fired
 * by a real pointer event here; the tests drive the same state the canvas would, through
 * `buildStore`/`placementStore`, which is the seam the popup actually reads.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let hoverItem: ((id: string | null) => void) | undefined
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))
// The canvas is stubbed away, so capture the `onHoverItem` callback `StagingModal` hands it and
// fire it directly — the real hover seam, without a real pointer event.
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

/** Kerrigan's own Burrow copy (61) and the Overmind's (21) — the same two-faction fixture
 *  `ownTechnologyCard.test.ts` uses, so a regression to the global lowest-id bridge shows up as a
 *  wrong card face here too, not just in that module's own unit tests. */
function seedCatalog(): void {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        21: { id: cardId(21), name: 'Burrow', art: '/assets/cards/technology/theovermind/burrow-1.jpg' },
        61: { id: cardId(61), name: 'Burrow', art: '/assets/cards/technology/queenofblades/burrow-1.jpg' },
      },
      technologyCardIds: { ...s.catalog.technologyCardIds, Burrow: cardId(21) },
      factionTechnologyCardIds: {
        ...s.catalog.factionTechnologyCardIds,
        OVERMIND: [cardId(21)],
        KERRIGAN: [cardId(61)],
      },
    },
  }))
}

const TECHNOLOGY_ITEM: PlacedItem = {
  id: 'placed-1',
  kind: 'technology',
  technologyId: 'Burrow',
  x: 0.5,
  y: 0.5,
}

const UNIT_ITEM: PlacedItem = { id: 'placed-2', kind: 'unit', unitDefId: 'zerg_zergling', x: 0.2, y: 0.2 }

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
const popupImg = () => popup()?.querySelector('img')?.getAttribute('src')

function hover(id: string | null): void {
  act(() => {
    hoverItem?.(id)
  })
}

beforeEach(() => {
  hoverItem = undefined
  seedCatalog()
  useBuildStore.setState({ items: [TECHNOLOGY_ITEM, UNIT_ITEM] })
  usePlacementStore.setState({ drag: null })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useBuildStore.setState({ items: [] })
  usePlacementStore.setState({ drag: null })
})

describe('StagingModal — the parked-technology hover popup', () => {
  it('shows nothing until something is hovered', () => {
    render()
    expect(popup()).toBeNull()
  })

  it('pops the hovered technology`s own card, and clears it again on leave', () => {
    render()
    hover(TECHNOLOGY_ITEM.id)
    expect(popup()).not.toBeNull()
    hover(null)
    expect(popup()).toBeNull()
  })

  it('shows the VIEWER`s faction copy, not the catalog`s globally-lowest id for that name', () => {
    render()
    hover(TECHNOLOGY_ITEM.id)
    // queenofblades -> KERRIGAN -> CardId 61. The global `technologyCardIds` bridge would have
    // resolved 'Burrow' to the Overmind's 21 (see ownTechnologyCard.ts's header).
    expect(popupImg()).toBe('/assets/cards/technology/queenofblades/burrow-1.jpg')
  })

  it('prefers the EXACT staged copy when the drag carried one', () => {
    useBuildStore.setState({ items: [{ ...TECHNOLOGY_ITEM, technologyCardId: 21 }] })
    render()
    hover(TECHNOLOGY_ITEM.id)
    expect(popupImg()).toBe('/assets/cards/technology/theovermind/burrow-1.jpg')
  })

  it('does not pop for a non-technology parked item', () => {
    render()
    hover(UNIT_ITEM.id)
    expect(popup()).toBeNull()
  })

  /**
   * The maintainer's own caveat, and a real hazard rather than a nicety: `StagingCanvas`'s
   * `ParkedItem` returns `null` while its placement drag is in flight, so the hovered mesh
   * UNMOUNTS mid-gesture and may never emit the `onPointerOut` that would otherwise clear the
   * hover. These cases pin the `placementStore` gate that closes that hole — deliberately WITHOUT
   * clearing the hover id first, which is exactly the state the missing pointer-out leaves behind.
   */
  it('disappears the moment a placement drag starts, even with the hover id still set', () => {
    render()
    hover(TECHNOLOGY_ITEM.id)
    expect(popup()).not.toBeNull()

    act(() => {
      usePlacementStore.setState({ drag: { placedItemId: TECHNOLOGY_ITEM.id } as never })
    })
    expect(popup()).toBeNull()
  })

  it('comes back once the drag ends, if the pointer is still reported over the item', () => {
    render()
    hover(TECHNOLOGY_ITEM.id)
    act(() => {
      usePlacementStore.setState({ drag: { placedItemId: TECHNOLOGY_ITEM.id } as never })
    })
    expect(popup()).toBeNull()

    act(() => {
      usePlacementStore.setState({ drag: null })
    })
    expect(popup()).not.toBeNull()
  })

  it('stays gone when the item itself is removed while hovered', () => {
    render()
    hover(TECHNOLOGY_ITEM.id)
    act(() => {
      useBuildStore.setState({ items: [UNIT_ITEM] })
    })
    expect(popup()).toBeNull()
  })
})
