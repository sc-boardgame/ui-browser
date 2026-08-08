// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>` — the `target` and `branch` rows, driven as GESTURES (iteration 12, M1;
 * 05-testing.md §1 and §3's assertion 3).
 *
 * ── Why this file exists beside `EventCardOptionsRow.test.tsx` ────────────────────────────────
 * That file drives every button with `HTMLElement.click()`, which dispatches a `click` and nothing
 * else. The defect this whole iteration starts from lived entirely in the event that call does NOT
 * dispatch: the tray's click-away fires on `pointerdown`, clears the selection, unmounts the row,
 * and the `click` then lands on nothing — a fully green suite and a completely dead button. So
 * every press below dispatches a real `pointerdown` first and asserts on **both** the effect **and**
 * the survival of the element (hazard H1). A future "simplification" of these back to `.click()`
 * re-opens the defect and silences its own alarm.
 *
 * Mounts `<EventCardTray>` and `<CommandsArea>` TOGETHER, deliberately — neither component is wrong
 * on its own and no test of either in isolation can see this. `EventCardTray.execute.test.tsx` is
 * the template, one plan shape over.
 *
 * `WIRED_TARGET_KINDS` is empty in M1, so each case flips the real set for its duration and puts it
 * back; the last block asserts that with the set empty none of these rows renders at all.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  EventCardResolution,
  PlayerView as WirePlayerView,
  ResolutionModel,
  SubmitResult,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import { HINT_TARGET_BY_KIND, LABEL_CANCEL_TARGETING } from '../eventCardPlay'
import { WIRED_TARGET_KINDS } from '../eventCardTargets'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { isEventCardSelectionSurface } from './eventCardSurfaces'
import { EventCardOptionsRow } from './EventCardOptionsRow'
import { CommandsArea } from './CommandsArea'
import { PopLayerProvider } from '../../hud/common/PopLayer'
import { EventCardTray } from '../../hud/event/EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Rich Vein — `GrantsWorkersAndOptionallyUndepletesArea`: an `'area'` target PLUS a real
 *  abstention ("undeplete nothing"), which is the only bucket-B design that exercises both. */
const RICH_VEIN = 21
const UI = cardId(uiEventCardId(RICH_VEIN))

const DEF = {
  id: RICH_VEIN,
  printedName: 'Rich Vein',
  kind: 'NORMAL',
  stage: 'II',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'GrantsWorkersAndOptionallyUndepletesArea', amount: 2 }],
} as unknown as EventCardDefJson

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
    },
  } as unknown as WirePlayerView
}

function catalog() {
  return {
    units: {},
    cards: { [UI]: { id: UI, name: 'Rich Vein' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

function play(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [RICH_VEIN],
    resolutions: [{ key: RICH_VEIN, value: resolution }],
  })
}

const undepleteNothing = () => res({ '@kind': 'UndepleteAreaChoice', area: null })
const undepleteArea = (planet: string, areaIndex: number) =>
  res({ '@kind': 'UndepleteAreaChoice', area: { planet, areaIndex } })

const wired = WIRED_TARGET_KINDS as Set<'area' | 'route' | 'inPlayCard'>

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

/** Live at Regrouping Step 8 with Rich Vein selected and both its candidates offered. */
function seedSelected(): { abstain: Command; area: Command } {
  const abstain = play(undepleteNothing())
  const area = play(undepleteArea('char', 2))
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal([abstain, area], 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI })
  return { abstain, area }
}

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
        <CommandsArea />
      </PopLayerProvider>,
    )
  })
}

/** A real press: `pointerdown` (what the tray's click-away listens for) and then `click`. */
function press(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  act(() => {
    el.click()
  })
}

function rows(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')]
}

function rowNamed(text: string): HTMLButtonElement | undefined {
  return rows().find((b) => b.textContent === text)
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  useGameStore.setState({ catalog: catalog() })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === RICH_VEIN ? DEF : undefined),
      eventCardName: () => 'Rich Vein',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  wired.delete('area')
  // [Iteration 12, M3] 'route' is now ALSO permanently in `WIRED_TARGET_KINDS` (this milestone's
  // own commit) — restored the same way 'area' already was for M2, so the final "WIRED_TARGET_KINDS
  // empty" assertion below still finds it empty regardless of which cases in this file ran first.
  wired.delete('route')
  // [Iteration 12, M5] 'inPlayCard' is now ALSO permanently in `WIRED_TARGET_KINDS` — same restore,
  // same reason, one milestone over.
  wired.delete('inPlayCard')
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

// ── the `target` plan's button area ───────────────────────────────────────────────────────────

describe('a `target` plan renders the honest remainder, and NOT a list of board things', () => {
  it('shows the hint, the abstention and Cancel — three rows, no route/area enumeration', () => {
    wired.add('area')
    seedSelected()
    mount()

    expect(container.textContent).toContain(HINT_TARGET_BY_KIND.area)
    expect(rowNamed('undeplete nothing')).toBeDefined()
    expect(rowNamed(LABEL_CANCEL_TARGETING)).toBeDefined()
    // Hazard H2: the areas are on the MAP. A button for one here would be a second surface for the
    // same `legal` fact — iteration 11's one real defect, exactly.
    expect(rows().some((b) => /char/.test(b.textContent ?? ''))).toBe(false)
  })

  it('a pointerdown+click on the abstention SUBMITS its offered command by reference', () => {
    wired.add('area')
    const { abstain } = seedSelected()
    mount()

    const button = rowNamed('undeplete nothing')!
    press(button)

    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual` — the element the server offered, carried through untouched.
    expect(submit.mock.calls[0]![0]).toBe(abstain)
  })

  it('the press does not clear the selection, so the row survives its own pointerdown (H1)', () => {
    wired.add('area')
    seedSelected()
    mount()

    const button = rowNamed('undeplete nothing')!
    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    expect(useEventCardPlayStore.getState().selectedCardId).toBe(UI)
    expect(container.contains(button)).toBe(true)
  })

  it('the rows sit inside a marked event-card surface — the attribute is INHERITED, not re-declared', () => {
    // `CommandsArea` already carries `data-event-card-surface` and `isEventCardSelectionSurface`
    // walks ancestors, so these rows need no marker of their own. Asserted rather than assumed:
    // the test above would pass for the wrong reason if the bar ever lost its attribute.
    wired.add('area')
    seedSelected()
    mount()
    expect(isEventCardSelectionSurface(rowNamed(LABEL_CANCEL_TARGETING)!)).toBe(true)
  })

  it('Cancel clears the selection and the composition, and SUBMITS NOTHING', () => {
    wired.add('area')
    seedSelected()
    mount()
    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'area', planet: 'char', areaIndex: 2 })
    })

    press(rowNamed(LABEL_CANCEL_TARGETING)!)

    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    expect(useEventCardComposeStore.getState().picked).toEqual([])
    expect(submit).not.toHaveBeenCalled()
  })
})

// ── the `branch` plan's rows (R-D) ────────────────────────────────────────────────────────────

describe('a `branch` row records the branch AND its model, and submits nothing', () => {
  const MODEL: ResolutionModel = {
    kind: 'gainTransports',
    count: 1,
    routes: { items: [], total: 0, noun: 'routes' },
  } as unknown as ResolutionModel

  function mountBranchRow() {
    act(() => {
      root = createRoot(container)
      root.render(
        <div data-event-card-surface="">
          <EventCardOptionsRow
            plan={{
              kind: 'branch',
              options: [{ kind: 'route', label: 'Gain 1 free transport', model: MODEL }],
            }}
          />
        </div>,
      )
    })
  }

  it('a pointerdown+click sets `branch` and `model` together and calls no submit', () => {
    mountBranchRow()
    press(rowNamed('Gain 1 free transport')!)

    expect(useEventCardComposeStore.getState().branch).toBe('route')
    // `toBe`: the model the bounds were read off, carried by reference all the way to the eventual
    // `toResolution` call. Re-deriving it there is hazard H10 and it throws at RUNTIME.
    expect(useEventCardComposeStore.getState().model).toBe(MODEL)
    expect(submit).not.toHaveBeenCalled()
  })

  it('offers Cancel too — a branch step must be escapable without choosing one', () => {
    mountBranchRow()
    expect(rowNamed(LABEL_CANCEL_TARGETING)).toBeDefined()
  })
})

// ── M1's acceptance criterion, rendered ───────────────────────────────────────────────────────

describe('with WIRED_TARGET_KINDS empty, none of the above renders at all', () => {
  it('Rich Vein still shows its two ordinary candidate buttons and no hint/Cancel row', () => {
    // [Iteration 12, M7] `'unitsToArea'` now ships wired permanently (this milestone's own
    // commit), same as `'area'`/`'route'` before it — so it is temporarily cleared, along with
    // anything else a later milestone has added, for the duration of this one check, and restored
    // afterward (the same save/restore device `eventCardPlay.test.ts`'s own M1 test uses).
    const kinds = WIRED_TARGET_KINDS as Set<string>
    const saved = [...kinds]
    for (const k of saved) kinds.delete(k)
    try {
      expect([...WIRED_TARGET_KINDS]).toEqual([])
      seedSelected()
      mount()

      expect(rowNamed('undeplete nothing')).toBeDefined()
      expect(rowNamed(LABEL_CANCEL_TARGETING)).toBeUndefined()
      expect(container.textContent).not.toContain(HINT_TARGET_BY_KIND.area)
      // The pre-iteration-12 shape: one button per offered candidate, both of them.
      expect(rows().length).toBeGreaterThanOrEqual(2)
    } finally {
      for (const k of saved) kinds.add(k)
    }
  })
})
