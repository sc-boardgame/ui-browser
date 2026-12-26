// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>` — the `target` plan's Confirm row, iteration 12 M4's own gesture half
 * (`04-milestones.md` §2.6's M4 row; `05-testing.md` §2's M4 table).
 *
 * `EventCardOptionsRow.targeting.test.tsx` (M1) already covers the `target` plan's hint/abstention/
 * Cancel rows as GESTURES, and `EventCardOptionsRow.branch.test.tsx` (M8) covers the `branch` rows
 * the same way. This file is the third leg: the Confirm row that only appears when `plan.compose`
 * is non-null (Refinery Sabotage, Materials Shortage). Same template as both — a real `pointerdown`
 * before every `click` (hazard H1), because a `.click()`-only test is exactly what let iteration
 * 11's options row ship dead.
 *
 * Picks are simulated through `eventCardComposeStore.toggle` directly, standing in for the map's own
 * click handler (`liveGestures.ts`'s `handleEventCardAreaClick`, owned by M2/out of this milestone's
 * scope) — the same substitution `EventCardOptionsRow.targeting.test.tsx`'s Cancel test already
 * makes for the identical reason.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import { LABEL_CANCEL_TARGETING, LABEL_CONFIRM_COMPOSE } from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { isEventCardSelectionSurface } from './eventCardSurfaces'
import { CommandsArea } from './CommandsArea'
import { PopLayerProvider } from '../../hud/common/PopLayer'
import { EventCardTray } from '../../hud/event/EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Refinery Sabotage — `DepleteAreas(maxAreas: 2, optional: true)`, this milestone's own design. */
const SABOTAGE = 22
const UI = cardId(uiEventCardId(SABOTAGE))

const DEF = {
  id: SABOTAGE,
  printedName: 'Refinery Sabotage',
  kind: 'NORMAL',
  stage: 'II',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'DepleteAreas', maxAreas: 2, optional: true }],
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
      // `resolutionModelsFor`'s `DepleteAreas` case reads `ctx.view.state.planets` (through
      // `resourceAreaLabel`) once `ctx.view` itself is present — unlike a bare `undefined` labelCtx
      // (which the pure `eventCardPlay.test.ts` fixtures use), `liveLabelCtx()` in a mounted
      // component always supplies a real `view`, so this needs a real (if empty) array rather than
      // being omitted.
      planets: [],
    },
  } as unknown as WirePlayerView
}

function catalog() {
  return {
    units: {},
    cards: { [UI]: { id: UI, name: 'Refinery Sabotage' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

const depleteAreasChoice = (areas: { planet: string; areaIndex: number }[]) =>
  res({ '@kind': 'DepleteAreasChoice', areas })

const AREA0 = { planet: 'char', areaIndex: 0 }
const AREA1 = { planet: 'char', areaIndex: 1 }

function play(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [SABOTAGE],
    resolutions: [{ key: SABOTAGE, value: resolution }],
  })
}

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

/** Live at Regrouping Step 8, Refinery Sabotage selected, the non-exhaustive sample offered. */
function seedSelected(): { area0: Command; area1: Command } {
  const area0 = play(depleteAreasChoice([AREA0]))
  const area1 = play(depleteAreasChoice([AREA1]))
  const legal = [area0, area1, play(depleteAreasChoice([]))]
  useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI })
  return { area0, area1 }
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

function confirmRow(): HTMLButtonElement | undefined {
  return rows().find((b) => (b.textContent ?? '').startsWith(LABEL_CONFIRM_COMPOSE))
}

function pick(planet: string, areaIndex: number) {
  act(() => {
    useEventCardComposeStore.getState().toggle({ kind: 'area', planet, areaIndex })
  })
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
      eventCardDef: (id: number) => (id === SABOTAGE ? DEF : undefined),
      eventCardName: () => 'Refinery Sabotage',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

describe('the Confirm row only exists for a composable `target` plan', () => {
  it('renders, showing the picked count against the printed max', () => {
    seedSelected()
    mount()
    const button = confirmRow()
    expect(button).toBeDefined()
    expect(button!.textContent).toBe(`${LABEL_CONFIRM_COMPOSE} 0 of 2`)

    pick('char', 0)
    expect(confirmRow()!.textContent).toBe(`${LABEL_CONFIRM_COMPOSE} 1 of 2`)
  })

  it('is enabled at 0 picks — the optional case (`model.optional`) — and stays enabled through the bound', () => {
    seedSelected()
    mount()
    expect(confirmRow()!.disabled).toBe(false)
    pick('char', 0)
    pick('char', 1)
    expect(confirmRow()!.disabled).toBe(false)
  })

  it('is disabled once picks exceed `compose.max`', () => {
    seedSelected()
    mount()
    pick('char', 0)
    pick('char', 1)
    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'area', planet: 'char', areaIndex: 2 })
    })
    expect(confirmRow()!.disabled).toBe(true)
  })
})

describe('pressing Confirm is a real pointer gesture (hazard H1)', () => {
  it('a pointerdown+click with zero picks SUBMITS the optional "deplete nothing" composition', () => {
    const { area0 } = seedSelected()
    mount()

    press(confirmRow()!)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as Command & { resolutions: { key: number; value: EventCardResolution }[] }
    // Every field but `resolutions` is `toBe`-identical to the carrier (the shifted identity rule,
    // `07-implementation-seams.md` §3 step 5) — `area0` is the carrier this plan's `confirm` closure
    // was built over (`targetPlan`'s own target order puts the first single-area candidate first).
    expect(sent['@type']).toBe(area0['@type' as keyof Command])
    expect((sent as unknown as { player: string }).player).toBe((area0 as unknown as { player: string }).player)
    expect((sent as unknown as { cards: unknown }).cards).toBe((area0 as unknown as { cards: unknown }).cards)
    expect(sent.resolutions.find((e) => e.key === SABOTAGE)!.value).toEqual({ '@kind': 'DepleteAreasChoice', areas: [] })
  })

  it('a pointerdown+click with two picks SUBMITS both areas, matched by reference — never invented', () => {
    seedSelected()
    mount()
    pick('char', 0)
    pick('char', 1)

    press(confirmRow()!)

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { resolutions: { key: number; value: EventCardResolution }[] }
    const value = sent.resolutions.find((e) => e.key === SABOTAGE)!.value as unknown as { areas: unknown[] }
    // `toBe`: the SAME `AreaResourceCardId`-shaped objects the offered candidates already carried
    // (07 §2.1 — matched, never constructed), not a pair built fresh from the picked scalars.
    expect(value.areas).toEqual([AREA0, AREA1])
    expect(value.areas[0]).toBe(AREA0)
    expect(value.areas[1]).toBe(AREA1)
  })

  it('the press does not clear the tray selection, so the row survives its own pointerdown', () => {
    seedSelected()
    mount()
    const button = confirmRow()!
    act(() => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    expect(useEventCardPlayStore.getState().selectedCardId).toBe(UI)
    expect(container.contains(button)).toBe(true)
  })

  it('sits inside the marked event-card surface — the attribute is INHERITED, not re-declared', () => {
    seedSelected()
    mount()
    expect(isEventCardSelectionSurface(confirmRow()!)).toBe(true)
  })
})

describe('a selection change clears `picked` (hazard H7)', () => {
  it('Cancel clears the pick alongside the selection', () => {
    seedSelected()
    mount()
    pick('char', 0)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)

    const cancel = rows().find((b) => b.textContent === LABEL_CANCEL_TARGETING)!
    press(cancel)

    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })

  it('selecting a DIFFERENT card empties the previous composition — `EventCardTray`\'s own clear-down effect', () => {
    seedSelected()
    mount()
    pick('char', 0)
    pick('char', 1)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(2)

    act(() => {
      useEventCardPlayStore.setState({ selectedCardId: null })
    })

    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })
})
