// @vitest-environment jsdom
/**
 * `EventCardStaging` × M2 — the cancel and `pointerId` rows of doc
 * `.../iteration13/05-testing.md` §3.3, for the two presses this surface owns.
 *
 * Both are gift gestures with no cart entry behind them, which is exactly why their cancel had to
 * be got right rather than waved through:
 *
 *  - **the granted-unit tile** starts a real `'grantedUnit'` `PlacementDrag`, and its release
 *    submits a `PlayEventCard` + `GainUnitsChoice`. A cancel must run `cancelPlacementDrag` (the
 *    release's preamble, no dispatch) and never `releasePlacementDrag`.
 *  - **the transport tile** binds no `pointermove` at all — before M2 it bound a single bare
 *    `window` `pointerup` listener, so an interrupted press left that listener attached *forever*
 *    and the next release anywhere on screen resolved the transport gift. That is the sharpest
 *    version of the D2 defect in the whole app, and the third test below is it.
 *
 * The offers are stubbed at the `liveReact`/`liveGestures` boundary rather than rebuilt from a
 * catalog fixture (`EventCardStaging.test.tsx` does the full-fixture version, and its assertions
 * are about the offers; these are about the listeners).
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

const OFFER = {
  cardId: 21,
  optionIndex: 0,
  label: '2× Marine',
  units: [] as readonly never[],
}

const stubs = vi.hoisted(() => ({ transportInfo: null as unknown }))

vi.mock('../../live/liveReact', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useGrantedUnitOffers: () => OFFERS,
    useLiveLegalSeq: () => 0,
  }
})

const placement = vi.hoisted(() => ({
  cancelPlacementDrag: vi.fn(),
  releasePlacementDrag: vi.fn(async () => {}),
  trackPlacementGround: vi.fn(),
}))
vi.mock('../build/placementDrag', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, ...placement }
})

const gestures = vi.hoisted(() => ({
  liveModeActive: vi.fn(() => true),
  eventCardTransportGainInfo: vi.fn(() => stubs.transportInfo),
}))
vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, ...gestures }
})

const resolveSceneDropTarget = vi.hoisted(() => vi.fn(() => null))
vi.mock('../../live/sceneDrop', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, resolveSceneDropTarget }
})

import { usePlacementStore } from '../../state/placementStore'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardStaging } from './EventCardStaging'

const OFFERS = [OFFER]
const DRAG_POINTER = 21
const OTHER_POINTER = 22

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardStaging />
      </PopLayerProvider>,
    )
  })
}

/** Both tiles carry the same `event-card-staging__tile` class (the transport tile is the LAST one
 *  rendered — see the component's tile list), so they are told apart by position, exactly as
 *  `EventCardStaging.test.tsx` does. */
function tiles(): HTMLElement[] {
  return [...document.querySelectorAll('.event-card-staging__tile')] as HTMLElement[]
}

function unitTile(): HTMLElement {
  const el = tiles()[0]
  expect(el, 'no granted-unit tile rendered').toBeDefined()
  return el!
}

function transportTile(): HTMLElement {
  const all = tiles()
  const el = all[all.length - 1]
  expect(el, 'no transport tile rendered').toBeDefined()
  return el!
}

function press(el: HTMLElement, pointerId = DRAG_POINTER): void {
  act(() => {
    el.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId, clientX: 40, clientY: 50 }),
    )
  })
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 60, clientY = 70): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

/** Runs `body` with jsdom taught the two pointer-capture methods it does not implement, so
 *  `beginPointerSession` reaches its capture-SUCCEEDED branch — the only branch that binds
 *  `lostpointercapture` (it bubbles, so it means something only to the session actually holding
 *  the capture; see `scene/dnd/pointerSession.ts`'s header). Restored afterwards, so every other
 *  row keeps running on the window fallback. */
function withPointerCapture(body: () => void): void {
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {} })
  try {
    body()
  } finally {
    delete (Element.prototype as Partial<Element>).setPointerCapture
    delete (Element.prototype as Partial<Element>).releasePointerCapture
  }
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  stubs.transportInfo = null
  placement.cancelPlacementDrag.mockClear()
  placement.releasePlacementDrag.mockClear()
  placement.trackPlacementGround.mockClear()
  resolveSceneDropTarget.mockClear()
  usePlacementStore.setState({ drag: null, pending: [] })
})

afterEach(() => {
  fire('pointerup', DRAG_POINTER) // close any session a test leaves live
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  usePlacementStore.setState({ drag: null, pending: [] })
})

describe('EventCardStaging — the granted-unit drag on pointercancel', () => {
  it('aborts through cancelPlacementDrag, never through releasePlacementDrag', () => {
    mount()
    press(unitTile())
    expect(usePlacementStore.getState().drag?.kind).toBe('grantedUnit')

    fire('pointercancel')

    expect(placement.cancelPlacementDrag).toHaveBeenCalledTimes(1)
    expect(placement.releasePlacementDrag).not.toHaveBeenCalled()
  })

  it('losing the CAPTURED tile aborts the same way', () => {
    // This drag captures the tile it started on, so that is where its `lostpointercapture` listener
    // lives and where the event has to arrive — see `withPointerCapture` above.
    withPointerCapture(() => {
      mount()
      const tile = unitTile()
      press(tile)

      act(() => {
        tile.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: DRAG_POINTER }))
      })

      expect(placement.cancelPlacementDrag).toHaveBeenCalledTimes(1)
      expect(placement.releasePlacementDrag).not.toHaveBeenCalled()
    })
  })

  it('a FOREIGN pointerup does not release the gift (hazard H13)', () => {
    mount()
    press(unitTile())

    fire('pointerup', OTHER_POINTER)

    expect(placement.releasePlacementDrag).not.toHaveBeenCalled()

    fire('pointerup', DRAG_POINTER, 12, 34)
    expect(placement.releasePlacementDrag).toHaveBeenCalledWith(12, 34)
  })

  it('a FOREIGN pointermove tracks no ground position', () => {
    mount()
    press(unitTile())
    placement.trackPlacementGround.mockClear()

    fire('pointermove', OTHER_POINTER, 500, 500)

    expect(placement.trackPlacementGround).not.toHaveBeenCalled()
  })

  it('CONTROL — pointerup still runs the shared release', () => {
    mount()
    press(unitTile())

    fire('pointerup', DRAG_POINTER, 77, 88)

    expect(placement.releasePlacementDrag).toHaveBeenCalledWith(77, 88)
    expect(placement.cancelPlacementDrag).not.toHaveBeenCalled()
  })
})

describe('EventCardStaging — the transport tile, the D2 defect at its sharpest', () => {
  beforeEach(() => {
    stubs.transportInfo = { offer: { count: 1 }, pickedCount: 0 }
  })

  it('an interrupted press leaves NO listener behind to resolve a later release', () => {
    mount()
    press(transportTile())

    fire('pointercancel')
    // Before M2 the bare `window` pointerup listener survived the cancel, so THIS release — a
    // release the player made for some entirely unrelated reason — resolved the transport gift.
    fire('pointerup', DRAG_POINTER, 400, 400)

    expect(resolveSceneDropTarget).not.toHaveBeenCalled()
  })

  it('a FOREIGN pointerup does not resolve the gift', () => {
    mount()
    press(transportTile())

    fire('pointerup', OTHER_POINTER)

    expect(resolveSceneDropTarget).not.toHaveBeenCalled()
  })

  it('CONTROL — the pressing pointer\'s own release still resolves it', () => {
    mount()
    press(transportTile())

    fire('pointerup', DRAG_POINTER, 15, 25)

    expect(resolveSceneDropTarget).toHaveBeenCalledTimes(1)
  })
})
