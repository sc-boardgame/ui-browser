// @vitest-environment jsdom
/**
 * Render test for `<RetreatPicker>`. The selection→command logic is pinned as PURE logic in
 * `retreatPickerStore.test.ts`; this file only checks that the component wires that logic to the
 * DOM: nothing rendered when idle, one row per `retreatUnitChoices` entry when pending, the
 * always-shown overflow caution, and that Confirm submits through the session with the SELECTED
 * units while Cancel submits nothing.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  PlayerView as WirePlayerView,
  Retreat,
  SubmitResult,
  UnitId,
} from 'sc-console/core'
import { RetreatPicker } from './RetreatPicker'
import { useRetreatPickerStore } from './retreatPickerStore'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'

// `owner` defaults to the viewer ('p1'); the opponent's unit below passes its own explicitly —
// `UnitId.owner` is a real, required field of the mirrored wire shape now, so a unit's owner is
// carried by its id, not only by the (legacy) `controller` field beside it.
const u = (type: string, index: number, owner = 'p1'): UnitId => ({ owner, type, index })

const ORDER = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 3 }

const offered = {
  '@type': 'Retreat',
  player: 'p1',
  order: ORDER,
  units: [u('marine', 0)], // canonical preselection: marine 0 only
  route: null,
  destAreaIndex: 2,
} as unknown as Retreat

/** A view whose open `BattleFrame` sits on tarsonis area 0, with three of the viewer's units in
 *  it — exactly what `retreatUnitChoices` reads (a real core function, not stubbed). */
function battleView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'BattleFrame', order: ORDER, planet: 'tarsonis', areaIndex: 0 }],
      },
      units: [
        {
          key: 1,
          value: {
            id: u('marine', 0),
            controller: 'p1',
            location: { '@kind': 'InArea', planet: 'tarsonis', areaIndex: 0 },
          },
        },
        {
          key: 2,
          value: {
            id: u('marine', 1),
            controller: 'p1',
            location: { '@kind': 'InArea', planet: 'tarsonis', areaIndex: 0 },
          },
        },
        {
          key: 3,
          value: {
            id: u('ghost', 7),
            controller: 'p1',
            location: { '@kind': 'InArea', planet: 'tarsonis', areaIndex: 0 },
          },
        },
        // Not the viewer's, and elsewhere — neither may appear as a choice.
        {
          key: 4,
          value: {
            id: u('zealot', 1, 'p2'),
            controller: 'p2',
            location: { '@kind': 'InArea', planet: 'tarsonis', areaIndex: 0 },
          },
        },
        {
          key: 5,
          value: {
            id: u('marine', 9),
            controller: 'p1',
            location: { '@kind': 'InArea', planet: 'braken', areaIndex: 0 },
          },
        },
      ],
    },
  } as unknown as WirePlayerView
}

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

function rows(): HTMLInputElement[] {
  return [...container.querySelectorAll<HTMLInputElement>('.live-retreat__row input')]
}

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === text,
  )
  if (!found) throw new Error(`no "${text}" button rendered`)
  return found
}

beforeEach(() => {
  useRetreatPickerStore.setState({ pending: null })
  useLiveStore.getState().clear()
  submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => ({ ok: true }) as SubmitResult)
  setLiveSession({ submit } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(<RetreatPicker />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setLiveSession(null)
})

describe('<RetreatPicker>', () => {
  it('renders nothing when no retreat is pending', () => {
    expect(container.querySelector('.live-retreat')).toBeNull()
  })

  it("lists one row per eligible unit, preselected from the command's own units list", () => {
    act(() => {
      useLiveStore.getState().setProjection(battleView(), {} as never)
      useRetreatPickerStore.getState().open(offered)
    })

    // The viewer's three units in the battle area — never the opponent's, never one elsewhere.
    expect(rows()).toHaveLength(3)
    expect(rows().map((r) => r.checked)).toEqual([true, false, false])
    expect(container.querySelector('.live-retreat__tally')!.textContent).toBe('1 unit will retreat')
  })

  // Doc 03 §5, option 1: a static caution, always shown, computing nothing.
  it('always shows the overflow caution and says who goes first', () => {
    act(() => {
      useLiveStore.getState().setProjection(battleView(), {} as never)
      useRetreatPickerStore.getState().open(offered)
    })
    const caution = container.querySelector('.live-retreat__caution')!.textContent!
    expect(caution).toMatch(/destroyed/i)
    expect(caution).toMatch(/last in the list are destroyed/)
    // No computed count anywhere — the number of doomed units is not knowable client-side.
    expect(caution).not.toMatch(/\d/)
  })

  it('Confirm submits ONE Retreat carrying exactly the ticked units, and closes', async () => {
    act(() => {
      useLiveStore.getState().setProjection(battleView(), {} as never)
      useRetreatPickerStore.getState().open(offered)
    })
    // Tick the second unit (marine 1) as well.
    act(() => rows()[1]!.click())
    expect(container.querySelector('.live-retreat__tally')!.textContent).toBe(
      '2 units will retreat',
    )

    await act(async () => {
      button('Confirm').click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as Retreat
    expect(sent['@type']).toBe('Retreat')
    expect(sent.units).toEqual([u('marine', 0), u('marine', 1)])
    // Every other field is the server's own, carried through by `withRetreatUnits`.
    expect(sent.order).toBe(ORDER)
    expect(sent.destAreaIndex).toBe(2)
    expect(useRetreatPickerStore.getState().pending).toBeNull()
    expect(container.querySelector('.live-retreat')).toBeNull()
  })

  it('Cancel submits nothing and closes — a cancelled retreat leaves the board untouched', async () => {
    act(() => {
      useLiveStore.getState().setProjection(battleView(), {} as never)
      useRetreatPickerStore.getState().open(offered)
    })

    await act(async () => {
      button('Cancel').click()
    })

    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBeNull()
  })

  it('Escape closes without submitting', async () => {
    act(() => {
      useLiveStore.getState().setProjection(battleView(), {} as never)
      useRetreatPickerStore.getState().open(offered)
    })

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })

    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBeNull()
  })

  it('renders an honest empty state when the view offers no eligible units', () => {
    act(() => {
      // No projected view at all — `retreatUnitChoices` has nothing to read.
      useRetreatPickerStore.getState().open(offered)
    })
    expect(rows()).toHaveLength(0)
    expect(container.querySelector('.live-retreat__empty')).not.toBeNull()
  })
})
