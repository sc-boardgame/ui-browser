// @vitest-environment jsdom
/**
 * The resource overview's worker drop rules and layout:
 *  - an illegal drop (empty pool, a full permanent field, a card past its force-mine limit) is
 *    refused with a short message instead of being placed or staged;
 *  - Leadership-granted permanent fields render under the default headers with their own value;
 *  - the title + worker pool sit in one sticky head above the scrolling cards.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { planetId } from '../../engine/types'
import type { ResourceCardState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useConsoleStore } from '../../console/consoleStore'
import { useBuildStore } from '../build/buildStore'
import { ResourceModal } from './ResourceModal'

const permanent = (
  id: string,
  type: 'crystal' | 'gas',
  value: number,
  workersPlaced: number,
  grantedBy?: string,
): ResourceCardState => ({
  id,
  planetId: planetId(''),
  areaIndex: 0,
  type,
  value,
  art: `/assets/resources/${type}-blank.png`,
  workersPlaced,
  isDefault: true,
  ...(grantedBy !== undefined ? { grantedBy } : {}),
})

const CARDS: ResourceCardState[] = [
  {
    id: 'res-tarsonis-1',
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type: 'crystal',
    value: 2,
    art: '/assets/resources/crystal-blank.png',
    workersPlaced: 0,
    depletionState: 'NONE',
  },
  permanent('default-crystal', 'crystal', 4, 0),
  permanent('default-gas', 'gas', 2, 0),
  permanent('granted-2', 'crystal', 2, 2, 'Orbital Platform'), // already full
]

let container: HTMLDivElement
let root: Root | null = null

function seed(available: number): void {
  const s = useGameStore.getState()
  useGameStore.setState({
    ready: true,
    localPlayer: {
      ...s.localPlayer,
      resourceCards: CARDS.map((c) => ({ ...c })),
      workers: { available, unavailable: 0 },
    },
    catalog: { ...s.catalog, resourceHeaders: { crystal: '/h-crystal.png', gas: '/h-gas.png' } },
  })
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<ResourceModal />)
  })
}

/** Lays the pool out at (0,0) and each card's snap anchor far away from it and from each other. */
function layOut(): Map<string, { x: number; y: number }> {
  const at = new Map<string, { x: number; y: number }>()
  const pool = container.querySelector('.resource-modal__pool') as HTMLElement
  pool.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40)
  const anchors = [
    ...container.querySelectorAll('.resource-modal__card-snap-anchor'),
  ] as HTMLElement[]
  // Render order: default crystal, default gas, granted crystal, then the planet card.
  const ids = ['default-crystal', 'default-gas', 'granted-2', 'res-tarsonis-1']
  anchors.forEach((el, i) => {
    const x = 1000 + i * 1000
    el.getBoundingClientRect = () => new DOMRect(x - 10, 990, 20, 20)
    at.set(ids[i]!, { x, y: 1000 })
  })
  return at
}

function dragPoolWorkerTo(point: { x: number; y: number }): void {
  const source = container.querySelector(
    '.resource-modal__pool .resource-modal__worker--source',
  ) as HTMLElement
  act(() => {
    source.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: 50, clientY: 20 }),
    )
  })
  act(() => {
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerId: 1,
        clientX: point.x,
        clientY: point.y,
      }),
    )
  })
  act(() => {
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 1,
        clientX: point.x,
        clientY: point.y,
      }),
    )
  })
}

const workersOn = (id: string) =>
  useGameStore.getState().localPlayer.resourceCards.find((c) => c.id === id)!.workersPlaced
const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
  useBuildStore.setState({ open: false })
  useBuildStagingStore.getState().clear()
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
})

describe('ResourceModal — illegal worker drops are refused', () => {
  it('places a worker on a legal card with no message', () => {
    seed(3)
    mount()
    const at = layOut()
    dragPoolWorkerTo(at.get('res-tarsonis-1')!)
    expect(workersOn('res-tarsonis-1')).toBe(1)
    expect(alertText()).toBeNull()
  })

  it('refuses a full permanent field and says why', () => {
    seed(3)
    mount()
    const at = layOut()
    dragPoolWorkerTo(at.get('granted-2')!)
    expect(workersOn('granted-2')).toBe(2)
    expect(alertText()).toMatch(/can't be force mined/)
  })

  it('refuses any drop from an empty pool', () => {
    seed(0)
    mount()
    const at = layOut()
    dragPoolWorkerTo(at.get('default-crystal')!)
    expect(workersOn('default-crystal')).toBe(0)
    expect(alertText()).toBe('No workers left in the pool.')
  })

  it("in staging mode, refuses staging past a card's force-mine limit", () => {
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true })
    useBuildStore.setState({ open: true })
    seed(9)
    mount()
    const at = layOut()
    // value 2 + two force mines is the most a fresh card can take (RES-BG-100).
    for (let i = 0; i < 5; i += 1) dragPoolWorkerTo(at.get('res-tarsonis-1')!)
    expect(useBuildStagingStore.getState().staged['res-tarsonis-1']).toBe(4)
    expect(alertText()).toMatch(/No more workers fit/)
  })
})

describe('ResourceModal — layout', () => {
  it('shows a granted field under the default headers with its own value', () => {
    seed(3)
    mount()
    const rows = [
      ...container.querySelectorAll('.resource-modal__grid > .resource-modal__header-row'),
    ]
    expect(rows).toHaveLength(2)
    const granted = rows[1]!.querySelector('.resource-modal__header--granted') as HTMLElement
    expect(granted.title).toBe('Orbital Platform')
    // Orbital Platform's value 2, drawn as one numeral.
    expect(granted.querySelectorAll('.resource-modal__granted-value g')).toHaveLength(1)
    // Orbital Platform grants minerals only: the gas column of its row is an empty gap.
    expect(rows[1]!.children).toHaveLength(2)
    expect(rows[1]!.children[1]!.querySelector('img')).toBeNull()
  })

  it('keeps the title and worker pool together in the sticky head, outside the card grid', () => {
    seed(3)
    mount()
    const head = container.querySelector('.resource-modal__head')!
    expect(head.querySelector('.resource-modal__title')).not.toBeNull()
    expect(head.querySelector('.resource-modal__pool')).not.toBeNull()
    expect(head.querySelector('.resource-modal__grid')).toBeNull()
  })

  it('ignores a card scrolled under the sticky head as a drop target', () => {
    seed(3)
    mount()
    const at = layOut()
    // The cards are visible only below the head (y 1500..5000); every anchor sits at y 1000.
    const head = container.querySelector('.resource-modal__head') as HTMLElement
    head.getBoundingClientRect = () => new DOMRect(0, 0, 300, 1500)
    container.getBoundingClientRect = () => new DOMRect(0, 0, 300, 5000)
    dragPoolWorkerTo(at.get('res-tarsonis-1')!)
    expect(workersOn('res-tarsonis-1')).toBe(0)
  })
})

describe('ResourceModal — round resource tokens (RES-BW-105)', () => {
  function seedTokens(crystal: number, gas: number): void {
    seed(3)
    const s = useGameStore.getState()
    useGameStore.setState({ localPlayer: { ...s.localPlayer, resourceTokens: { crystal, gas } } })
  }
  function staging(): void {
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true })
    useBuildStore.setState({ open: true })
  }
  const cell = (type: 'crystal' | 'gas') =>
    container.querySelector(`.resource-modal__tokens--${type}`) as HTMLElement | null
  const click = (el: Element) => act(() => (el as HTMLElement).click())

  it('renders no token row for a player without tokens', () => {
    seedTokens(0, 0)
    mount()
    expect(container.querySelector('.resource-modal__token-row')).toBeNull()
  })

  it('sits between the worker pool and the default fields, one stack per held type', () => {
    seedTokens(2, 0)
    mount()
    const grid = container.querySelector('.resource-modal__grid')!
    expect(grid.firstElementChild!.classList.contains('resource-modal__token-row')).toBe(true)
    expect(cell('crystal')!.querySelector('.resource-modal__token-count')!.textContent).toBe('2')
    // No gas tokens: the gas column keeps its place empty.
    expect(cell('gas')).toBeNull()
    expect(grid.firstElementChild!.children).toHaveLength(2)
  })

  it('is display-only outside a payment step', () => {
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true }) // live, build overlay closed
    seedTokens(2, 1)
    mount()
    const stack = cell('crystal')!.querySelector(
      '.resource-modal__token-stack',
    ) as HTMLButtonElement
    expect(stack.disabled).toBe(true)
    click(stack)
    expect(useBuildStagingStore.getState().staged).toEqual({})
  })

  it('marks one token per click, shown greyed with an orange count, and stops at what is held', () => {
    staging()
    seedTokens(2, 1)
    mount()
    const stack = cell('crystal')!.querySelector('.resource-modal__token-stack')!
    click(stack)
    expect(cell('crystal')!.querySelector('.resource-modal__token-count')!.textContent).toBe('1')
    expect(cell('crystal')!.querySelector('.resource-modal__token-used')!.textContent).toBe('1')
    click(stack)
    click(stack) // only two held
    expect(cell('crystal')!.querySelector('.resource-modal__token-count')!.textContent).toBe('0')
    expect(cell('crystal')!.querySelector('.resource-modal__token-used')!.textContent).toBe('2')
    expect(useBuildStagingStore.getState().staged).toEqual({ 'token:crystal': 2 })
    // The marked token gives one back.
    click(cell('crystal')!.querySelector('.resource-modal__token-marked')!)
    expect(useBuildStagingStore.getState().staged).toEqual({ 'token:crystal': 1 })
  })

  it('marked tokens never count against the worker pool, and Return workers keeps them', () => {
    staging()
    seedTokens(1, 1)
    mount()
    click(cell('gas')!.querySelector('.resource-modal__token-stack')!)
    const poolCount = () =>
      container.querySelector('.resource-modal__pool .resource-modal__worker-count')!.textContent
    expect(poolCount()).toBe('3')
    act(() => useBuildStagingStore.getState().place('default-crystal', 1, 3))
    expect(poolCount()).toBe('2')
    click(container.querySelector('.resource-modal__return')!)
    expect(useBuildStagingStore.getState().staged).toEqual({ 'token:gas': 1 })
  })
})
