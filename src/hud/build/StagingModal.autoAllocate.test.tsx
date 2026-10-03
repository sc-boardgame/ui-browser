// @vitest-environment jsdom
/**
 * The resource overview's Auto toggle, end to end through `StagingModal` (which owns the Requested
 * cost the allocation pays for) and `ResourceModal` (which owns the switch). The allocation rule
 * itself is pinned in `buildResources.test.ts`; this file pins WHEN it runs.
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
vi.mock('./StagingCanvas', () => ({ StagingCanvas: () => null }))

import { planetId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts, ResourceCardState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { PopLayerProvider } from '../common/PopLayer'
import { ResourceModal } from '../bottom/ResourceModal'
import { BuildDragProvider } from './BuildDragContext'
import { StagingModal } from './StagingModal'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 1 },
  base: { crystal: 2, gas: 0 },
}

function res(
  id: string,
  type: 'crystal' | 'gas',
  value: number,
  isDefault = false,
): ResourceCardState {
  return {
    id,
    planetId: planetId(isDefault ? '' : 'tarsonis'),
    areaIndex: 0,
    type,
    value,
    art: '',
    workersPlaced: 0,
    isDefault: isDefault || undefined,
  }
}

const CARDS: ResourceCardState[] = [
  res('default-crystal', 'crystal', 1, true),
  res('default-gas', 'gas', 1, true),
  res('res-tarsonis-1', 'crystal', 2),
]

const worker = (id: string): PlacedItem => ({ id, kind: 'worker', x: 0.5, y: 0.5 })
const transport = (id: string): PlacedItem => ({ id, kind: 'transport', x: 0.5, y: 0.5 })

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildDragProvider>
          <ResourceModal />
          <StagingModal
            race="terran"
            color="#fff"
            leaderSlug="jimraynor"
            tracks={TRACKS}
            raceCosts={RACE_COSTS}
          />
        </BuildDragProvider>
      </PopLayerProvider>,
    )
  })
}

const toggle = () => document.querySelector('.resource-modal__switch') as HTMLButtonElement | null
const returnButton = () => document.querySelector('.resource-modal__return') as HTMLButtonElement | null
const staged = () => useBuildStagingStore.getState().staged

beforeEach(() => {
  // Live mode with no wire view yet: the resource overview is in its 'staging' mode (the only one
  // that shows the switch) and no page is derived, so every staged item counts.
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      resourceCards: CARDS,
      workers: { available: 5, unavailable: 0 },
    },
  }))
  useBuildStore.setState({ open: true, items: [worker('w1'), worker('w2')] })
  useBuildStagingStore.setState({ staged: {}, autoAllocate: false })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useBuildStore.setState({ open: false, items: [] })
  useBuildStagingStore.setState({ staged: {}, autoAllocate: false })
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
})

describe('the Auto worker-allocation toggle', () => {
  it('sits in the resource overview while a build is being staged, off by default', () => {
    render()
    expect(toggle()).not.toBeNull()
    expect(toggle()!.getAttribute('aria-checked')).toBe('false')
    expect(staged()).toEqual({})
  })

  it('stages the workers that pay for the staging the moment it is switched on', () => {
    render()
    act(() => toggle()!.click())
    expect(toggle()!.getAttribute('aria-checked')).toBe('true')
    expect(staged()).toEqual({ 'default-crystal': 1, 'res-tarsonis-1': 1 })
  })

  it('follows the staging as items are added and removed', () => {
    render()
    act(() => toggle()!.click())
    act(() => useBuildStore.setState({ items: [worker('w1'), worker('w2'), transport('t1')] }))
    expect(staged()).toEqual({ 'default-crystal': 1, 'res-tarsonis-1': 2, 'default-gas': 1 })
    act(() => useBuildStore.setState({ items: [] }))
    expect(staged()).toEqual({})
  })

  it('keeps a hand-placed tweak across a re-seed that changes nothing', () => {
    render()
    act(() => toggle()!.click())
    act(() => useBuildStagingStore.getState().setStaged({ 'res-tarsonis-1': 2 }))
    act(() =>
      useGameStore.setState((s) => ({
        localPlayer: { ...s.localPlayer, resourceCards: CARDS.map((c) => ({ ...c })) },
      })),
    )
    expect(staged()).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('leaves the workers where they are when switched off', () => {
    render()
    act(() => toggle()!.click())
    act(() => toggle()!.click())
    act(() => useBuildStore.setState({ items: [] }))
    expect(staged()).toEqual({ 'default-crystal': 1, 'res-tarsonis-1': 1 })
  })

  it('Return workers sends every staged worker back to the pool and switches Auto off', () => {
    render()
    expect(returnButton()!.disabled).toBe(true)
    act(() => toggle()!.click())
    expect(returnButton()!.disabled).toBe(false)
    act(() => returnButton()!.click())
    expect(staged()).toEqual({})
    expect(toggle()!.getAttribute('aria-checked')).toBe('false')
    // Auto stays off: a change to the staging no longer re-places them.
    act(() => useBuildStore.setState({ items: [worker('w1')] }))
    expect(staged()).toEqual({})
  })
})
