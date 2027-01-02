// @vitest-environment jsdom
/**
 * sc-boardgame/ui-browser#135: the staging's payment meters and the Auto worker allocation
 * cover EVERY item in the staging, not only the items the current Build step can build. The
 * staging keeps items across steps (`buildStepItems.ts`), so a cart holding a unit and a module
 * during the UNITS step must still ask for (and Auto must still place workers for) both.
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

// The page a live Build order is on. Driven directly so the test needs no wire view.
const overlayPage = vi.hoisted(() => ({ current: 'UNITS' as string | null }))
const specialOrder = vi.hoisted(() => ({
  current: null as { special: 'ORDER' | 'STRATEGIC_AREA' | null; discountUsed: boolean } | null,
}))
vi.mock('../../live/liveReact', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../live/liveReact')>()),
  useOverlayPage: () => overlayPage.current,
  useBuildSpecialOrderInfo: () => specialOrder.current,
}))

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
  res('res-tarsonis-2', 'gas', 2),
]

const worker = (id: string): PlacedItem => ({ id, kind: 'worker', x: 0.5, y: 0.5 })
const transport = (id: string): PlacedItem => ({ id, kind: 'transport', x: 0.5, y: 0.5 })
// A base is built on the BASE step, never on UNITS — the cross-step item in these tests.
const base = (id: string): PlacedItem => ({ id, kind: 'base', x: 0.5, y: 0.5 })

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

/** The payment meters: what the staged items cost, or how much of it is paid. */
function meters(part: 'paid' | 'due'): { crystal: number; gas: number } {
  const value = (type: string) => {
    const numbers = document.querySelectorAll(`.staging-modal__meter--${type} strong`)
    if (numbers.length !== 2) throw new Error(`no ${type} meter`)
    return Number(numbers[part === 'paid' ? 0 : 1]!.textContent)
  }
  return { crystal: value('crystal'), gas: value('gas') }
}

const toggle = () => document.querySelector('.resource-modal__switch') as HTMLButtonElement
const staged = () => useBuildStagingStore.getState().staged

beforeEach(() => {
  overlayPage.current = 'UNITS'
  specialOrder.current = null
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      resourceCards: CARDS,
      workers: { available: 8, unavailable: 0 },
    },
  }))
  useBuildStore.setState({ open: true, items: [] })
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

describe('the staging covers every staged item, whatever the current Build step (#135)', () => {
  it('the cost counts items of a later step too', () => {
    useBuildStore.setState({ items: [worker('w1'), transport('t1'), base('b1')] })
    render()
    // worker 1/0 + transport 1/1 + base 2/0, all on the UNITS step.
    expect(meters('due')).toEqual({ crystal: 4, gas: 1 })
  })

  it('the cost still counts items of an earlier step after the order moved on', () => {
    overlayPage.current = 'BASE'
    useBuildStore.setState({ items: [worker('w1'), transport('t1'), base('b1')] })
    render()
    expect(meters('due')).toEqual({ crystal: 4, gas: 1 })
  })

  it('Auto places workers for every staged item, not only the current step', () => {
    useBuildStore.setState({ items: [transport('t1'), base('b1')] })
    render()
    act(() => toggle().click())
    const placed = staged()
    const crystal = (placed['default-crystal'] ?? 0) + (placed['res-tarsonis-1'] ?? 0)
    const gas = (placed['default-gas'] ?? 0) + (placed['res-tarsonis-2'] ?? 0)
    // transport 1/1 + base 2/0.
    expect({ crystal, gas }).toEqual({ crystal: 3, gas: 1 })
    expect(meters('paid')).toEqual(meters('due'))
  })

  it('Auto keeps the workers for a later step when the current step has nothing staged', () => {
    useBuildStore.setState({ items: [base('b1')] })
    render()
    act(() => toggle().click())
    const placed = staged()
    expect((placed['default-crystal'] ?? 0) + (placed['res-tarsonis-1'] ?? 0)).toBe(2)
  })
})

describe('the staging says that what lies in it is not built yet', () => {
  const note = () => document.querySelector('.staging-modal__not-built')?.textContent

  it('says how to build what belongs to the current step', () => {
    useBuildStore.setState({ items: [worker('w1'), base('b1')] })
    render()
    expect(note()).toBe('Not built yet: drag onto the map')
  })

  it('does not ask to drag what this step cannot build', () => {
    useBuildStore.setState({ items: [base('b1')] })
    render()
    expect(note()).toBe('Not built yet')
  })

  it('says nothing while it is empty, apart from how to build', () => {
    render()
    expect(note()).toBeUndefined()
    expect(document.querySelector('.staging-modal__hint')?.textContent).toContain(
      'drag them onto the map to build',
    )
  })
})

describe("a special order's discount", () => {
  const discounts = () => document.querySelectorAll('.staging-modal__meter-discount').length

  it('lowers the price, and Auto pays no more than that', () => {
    specialOrder.current = { special: 'STRATEGIC_AREA', discountUsed: false }
    useBuildStore.setState({ items: [base('b1')] })
    render()
    expect(meters('due')).toEqual({ crystal: 1, gas: 0 })
    expect(discounts()).toBe(1)
    act(() => toggle().click())
    expect(meters('paid')).toEqual({ crystal: 1, gas: 0 })
  })

  it('never comes off a worker', () => {
    specialOrder.current = { special: 'ORDER', discountUsed: false }
    useBuildStore.setState({ items: [worker('w1')] })
    render()
    expect(meters('due')).toEqual({ crystal: 1, gas: 0 })
    expect(discounts()).toBe(0)
    act(() => useBuildStore.setState({ items: [worker('w1'), base('b1')] }))
    expect(meters('due')).toEqual({ crystal: 2, gas: 0 })
    expect(discounts()).toBe(1)
  })

  it('comes off the gas when only the gas is short', () => {
    specialOrder.current = { special: 'ORDER', discountUsed: false }
    useGameStore.setState((s) => ({
      localPlayer: { ...s.localPlayer, resourceCards: CARDS.filter((c) => c.type === 'crystal') },
    }))
    useBuildStore.setState({ items: [transport('t1')] })
    render()
    act(() => toggle().click())
    expect(meters('paid')).toEqual({ crystal: 1, gas: 0 })
    expect(meters('due')).toEqual({ crystal: 1, gas: 0 })
  })

  it('is gone once used, and an ordinary order has none', () => {
    for (const order of [
      { special: 'STRATEGIC_AREA', discountUsed: true } as const,
      { special: null, discountUsed: false },
    ]) {
      specialOrder.current = order
      useBuildStore.setState({ items: [base('b1')] })
      render()
      expect(meters('due')).toEqual({ crystal: 2, gas: 0 })
      expect(discounts()).toBe(0)
      act(() => root.unmount())
    }
    render()
  })
})
