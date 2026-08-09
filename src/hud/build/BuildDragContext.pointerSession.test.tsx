// @vitest-environment jsdom
/**
 * `BuildDragProvider` × M2 — doc `.../iteration13/02-platform-foundations.md` §4.3's
 * `BuildDragContext` / `placementDrag` row:
 *
 * > clear `placementStore.drag`, restore panel opacity, leave the staged piece where it was.
 *
 * The provider runs TWO gestures off one set of listeners (`payload.target`), and they abort
 * differently, so both are pinned:
 *
 *  - `'toMap'` — the parked-piece → board drag. Its cancel must reach `cancelPlacementDrag` and
 *    **not** `releasePlacementDrag`, which is the one that dispatches on `drag.kind` and submits a
 *    real command. (What `cancelPlacementDrag` itself does, and does not do, is pinned directly in
 *    `placementDrag.pointerSession.test.ts` — including the control that proves the same world,
 *    released instead of cancelled, really would submit.)
 *  - `'toStaging'` — the inventory-tile → parking drag. Its cancel must add no cart item.
 *
 * `./placementDrag` is spied on so the routing itself is the assertion; the module's own behaviour
 * is tested next door.
 */
import { act, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const placement = vi.hoisted(() => ({
  cancelPlacementDrag: vi.fn(),
  releasePlacementDrag: vi.fn(async () => {}),
  trackPlacementGround: vi.fn(),
}))

vi.mock('./placementDrag', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, ...placement }
})

const getStagingDropRect = vi.hoisted(() => vi.fn(() => ({ left: 0, top: 0, width: 200, height: 200 })))
vi.mock('./stagingDropTarget', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, getStagingDropRect }
})

import { BuildDragProvider } from './BuildDragContext'
import { BuildDragContext } from './buildDragApi'
import type { BuildDragApi, BuildDragPayload } from './buildDragApi'
import { useBuildStore } from './buildStore'

const DRAG_POINTER = 4
const OTHER_POINTER = 6

const TO_MAP: BuildDragPayload = {
  kind: 'unit',
  unitDefId: 'marine',
  label: 'Marine',
  color: '#fff',
  target: 'toMap',
}
const TO_STAGING: BuildDragPayload = {
  kind: 'unit',
  unitDefId: 'marine',
  label: 'Marine',
  color: '#fff',
  target: 'toStaging',
}

let container: HTMLDivElement
let root: Root | null = null
let api: BuildDragApi | null = null

function Consumer() {
  api = useContext(BuildDragContext)
  return null
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <BuildDragProvider>
        <Consumer />
      </BuildDragProvider>,
    )
  })
}

function start(payload: BuildDragPayload): void {
  act(() => api!.startDrag(payload, 10, 20))
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 60, clientY = 60): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  api = null
  placement.cancelPlacementDrag.mockClear()
  placement.releasePlacementDrag.mockClear()
  placement.trackPlacementGround.mockClear()
  useBuildStore.setState({ items: [] })
})

afterEach(() => {
  fire('pointerup', DRAG_POINTER) // close any session a test leaves live
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useBuildStore.setState({ items: [] })
})

describe("BuildDragProvider — the 'toMap' gesture's cancel", () => {
  it('routes to cancelPlacementDrag and NEVER to releasePlacementDrag', () => {
    mount()
    start(TO_MAP)
    fire('pointermove')

    fire('pointercancel')

    expect(placement.cancelPlacementDrag).toHaveBeenCalledTimes(1)
    expect(placement.releasePlacementDrag).not.toHaveBeenCalled()
  })

  // [Staging-drag regression fix] THE row this defect was hiding behind. The provider's gesture
  // starts from an API call, so its session opens with `ADOPT_FIRST_POINTER_ID` and never captures
  // — and `lostpointercapture` bubbles, so on `window` it heard every OTHER element's release.
  // `useStagingItemPress` hands this very gesture over by disposing its own press session, which
  // releases the capture it took on `document.body`; the browser delivers that
  // `lostpointercapture` right after `startDrag` has bound, it bubbled to `window`, and the staging
  // drag cancelled itself on its first move. See `stagingDragHandover.test.tsx`, which drives the
  // whole hand-over under a real capture model — this row pins the unit-level rule it rests on.
  it('a stray lostpointercapture does NOT abort it — this session captured nothing', () => {
    mount()
    start(TO_MAP)

    fire('lostpointercapture')

    expect(placement.cancelPlacementDrag).not.toHaveBeenCalled()
    // ...and the drag is still live, so the release still submits.
    fire('pointerup', DRAG_POINTER, 33, 44)
    expect(placement.releasePlacementDrag).toHaveBeenCalledWith(33, 44)
  })

  it('a later pointerup after the cancel releases nothing — the listeners went away', () => {
    mount()
    start(TO_MAP)
    fire('pointercancel')

    fire('pointerup')

    expect(placement.releasePlacementDrag).not.toHaveBeenCalled()
  })

  it('CONTROL — pointerup still releases, exactly as before M2', () => {
    mount()
    start(TO_MAP)
    fire('pointerup', DRAG_POINTER, 33, 44)

    expect(placement.releasePlacementDrag).toHaveBeenCalledWith(33, 44)
    expect(placement.cancelPlacementDrag).not.toHaveBeenCalled()
  })
})

describe("BuildDragProvider — the 'toStaging' gesture's cancel", () => {
  it('adds no cart item — the tile stays in its inventory row', () => {
    mount()
    start(TO_STAGING)
    fire('pointermove', DRAG_POINTER, 100, 100)

    fire('pointercancel', DRAG_POINTER, 100, 100)

    expect(useBuildStore.getState().items).toEqual([])
    // ...and it does NOT go through the map gesture's abort either.
    expect(placement.cancelPlacementDrag).not.toHaveBeenCalled()
  })

  it('CONTROL — pointerup inside the parking rect still parks the item', () => {
    mount()
    start(TO_STAGING)
    fire('pointerup', DRAG_POINTER, 100, 100)

    expect(useBuildStore.getState().items).toHaveLength(1)
  })
})

describe('BuildDragProvider — pointerId isolation (adopted, since startDrag carries no event)', () => {
  it('latches onto the dragging pointer, and a FOREIGN pointerup does not release', () => {
    mount()
    start(TO_MAP)
    fire('pointermove', DRAG_POINTER) // latches the session onto the dragging finger

    fire('pointerup', OTHER_POINTER)

    expect(placement.releasePlacementDrag).not.toHaveBeenCalled()

    fire('pointerup', DRAG_POINTER, 77, 88)
    expect(placement.releasePlacementDrag).toHaveBeenCalledWith(77, 88)
  })

  it('a FOREIGN pointermove tracks no ground position', () => {
    mount()
    start(TO_MAP)
    fire('pointermove', DRAG_POINTER, 10, 10)
    placement.trackPlacementGround.mockClear()

    fire('pointermove', OTHER_POINTER, 500, 500)

    expect(placement.trackPlacementGround).not.toHaveBeenCalled()
  })
})
