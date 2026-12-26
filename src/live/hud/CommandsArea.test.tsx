// @vitest-environment jsdom
/**
 * Component-level render test for `<CommandsArea>` (Iteration 6, M11, doc 07 §4(b); NARROWED by
 * the iteration6 integration fix — the two-surfaces defect, `commandsArea.ts`'s header
 * CORRECTION). Everything about WHICH commands appear and in which tier is pinned as PURE logic in
 * `../commandsArea.test.ts` and the submit-path bypass is pinned in `../liveGestures.test.ts`'s
 * `submitStrategyChoice` describe block — this file only checks that the bar's one remaining
 * Strategy-family row wires those pieces to the DOM correctly, plus the negative case the
 * integration fix exists to guarantee:
 *
 *  - `UseSpecializedStrategy` opens a small in-bar menu (never a popover, never the console) whose
 *    checkboxes come from the viewer's own discard/draw pile; Confirm submits the edited command
 *    EXACTLY ONCE; Cancel sends nothing at all.
 *  - `UseIndustrialStrategy`/`DeclineStrategyChoice` render NO row in this bar at all, even when
 *    legal — they moved to the overlay's Strategy page (doc 11 §2–§4). This is the DOM-level pin
 *    of the defect fix: before it, this same fixture rendered a plain `UseIndustrialStrategy` row
 *    that submitted its canonical payment verbatim, duplicating the overlay's own Pay button.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly against a real `jsdom` DOM, mirroring
 * `hud/common/ConfirmModal.test.tsx` (no testing-library — not a repo dependency).
 */
import { workersOnly } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** A session recording every submit and answering with a fixed result — mirrors
 *  `liveGestures.test.ts`'s own `recordingSession` helper (kept local: that helper isn't exported,
 *  by design — every gesture-level test lives beside the gesture, this is the one component test). */
function recordingSession(result: SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'PLAY_EVENT_CARDS',
            owesDiscard: [],
            pendingStrategyChoices: ['p1'],
          },
        ],
      },
      players: [
        {
          key: 'p1',
          value: { hand: [], discardPile: [101, 102], combatCardDrawPile: [103] },
        },
      ],
      routes: [],
    },
  } as unknown as WirePlayerView
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

describe('<CommandsArea> — the Strategy-family rows (M11, doc 07 §4(b))', () => {
  it('renders nothing when legal is empty (the empty case doc 05 §4 step 12 calls out)', () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    render()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  // [integration fix, this file's header CORRECTION] Deliberately changed from the M11 version of
  // this test, which asserted `UseIndustrialStrategy` rendered a plain row here and submitted its
  // canonical payment verbatim through `submitStrategyChoice`. It no longer does: the bar renders
  // NOTHING for it now (the overlay's Strategy page — `hud/build/BuildingModal.tsx`'s
  // `StrategyPage` — is its one surface), which is the DOM-level half of the two-surfaces defect
  // fix. `DeclineStrategyChoice` is pinned alongside it for the same reason (the overlay's own
  // Decline button is now its one surface too).
  it('UseIndustrialStrategy/DeclineStrategyChoice: NO row renders in the bar, even when legal (integration fix — moved to the overlay Strategy page)', () => {
    const industrial = cmd({
      '@type': 'UseIndustrialStrategy',
      player: 'p1',
      card: 'ec-1',
      payment: workersOnly([{ key: 'mineral' as never, value: 3 }]),
    })
    const decline = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 'ec-1' })
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([industrial, decline], 1, 'p1')

    render()

    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Look at the map',
    ])
  })

  it('UseSpecializedStrategy: collapsed by default — clicking opens the in-bar menu, never the console', () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [101] })
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    render()

    expect(container.querySelector('.live-commands__strategy-menu')).toBeNull()
    const row = container.querySelector<HTMLButtonElement>('.live-commands__row:not(.live-commands__map-toggle)')
    expect(row).not.toBeNull()

    act(() => {
      row?.click()
    })

    expect(container.querySelector('.live-commands__strategy-menu')).not.toBeNull()
    expect(useConsoleStore.getState().open).toBe(false) // opening the menu never opens the console
    // The checkbox list comes from the viewer's OWN discard pile + combat-card draw pile — never
    // the hand (that's DiscardCombatCards' different source) — per `recoverableCardChoices`.
    const checks = container.querySelectorAll('.live-commands__strategy-menu-check')
    expect(checks.length).toBe(3) // 2 discard + 1 draw pile, from regroupingWireView()
  })

  it('UseSpecializedStrategy: Confirm submits the edited card set EXACTLY ONCE, still never touching the console', async () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [101] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    render()
    act(() => {
      container.querySelector<HTMLButtonElement>('.live-commands__row:not(.live-commands__map-toggle)')?.click()
    })

    // Toggle the second checkbox (card 102, currently unselected) on, alongside the canonical 101.
    const boxes = Array.from(container.querySelectorAll<HTMLInputElement>('.live-commands__strategy-menu-check input'))
    expect(boxes.length).toBe(3)
    act(() => {
      boxes[1]?.click() // card 102
    })

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('.live-commands__strategy-menu-actions button'))
    const confirmBtn = buttons.find((b) => b.textContent === 'Confirm')
    expect(confirmBtn).toBeDefined()

    await act(async () => {
      confirmBtn?.click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as unknown as { '@type': string; cards: number[] }
    expect(sent['@type']).toBe('UseSpecializedStrategy')
    expect(new Set(sent.cards)).toEqual(new Set([101, 102])) // canonical 101 + newly-toggled 102
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
    // The menu closes back to the collapsed row after a successful confirm.
    expect(container.querySelector('.live-commands__strategy-menu')).toBeNull()
  })

  it('UseSpecializedStrategy: Cancel closes the menu and sends nothing at all', () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [101] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    render()
    act(() => {
      container.querySelector<HTMLButtonElement>('.live-commands__row:not(.live-commands__map-toggle)')?.click()
    })
    expect(container.querySelector('.live-commands__strategy-menu')).not.toBeNull()

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('.live-commands__strategy-menu-actions button'))
    const cancelBtn = buttons.find((b) => b.textContent === 'Cancel')
    act(() => {
      cancelBtn?.click()
    })

    expect(container.querySelector('.live-commands__strategy-menu')).toBeNull()
    expect(submit).not.toHaveBeenCalled()
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

// ── Iteration 7, Stream C: the gesture-owned starting-forces Confirm row (doc 05 §5, risk R6) ──
//
// Added by the iteration-7 integration audit. Stream C added `StartingForcesConfirmRow` to this
// component but left this file — the very test that pins iteration 6's two-surfaces defect fix —
// untouched, so the R6 property had no DOM-level pin for the one command iteration 7 adds a
// bespoke row for. These cases are that pin. What they assert that the pure/gesture tests cannot:
// that `PlaceStartingForces` reaches the bar through EXACTLY ONE surface — the gesture-owned row —
// and never additionally as a plain `commandsAreaEntries` candidate button, even though it is
// sitting right there in `legal` the whole time.

import { useStartingForcesStore } from '../../state/startingForcesStore'

/** A `SetupFrame` at `PLACE_STARTING_FORCES`, shaped like a real server frame. */
function startingForcesWireView(step = 'PLACE_STARTING_FORCES'): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          { '@kind': 'SetupFrame', step, pendingBaseDecision: null, pendingZAxisRoutePlacement: [] },
        ],
      },
      players: [{ key: 'p1', value: { hand: [], discardPile: [], combatCardDrawPile: [] } }],
      routes: [],
    },
  } as unknown as WirePlayerView
}

const startingForces = (unitAreaIndexes: number[], transportRoute: number) =>
  cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })

/** Every `.live-commands__row` currently in the bar, as trimmed text. */
function rowTexts(): string[] {
  return [...container.querySelectorAll('.live-commands__row')].map((b) => (b.textContent ?? '').trim())
}

describe('<CommandsArea> — the starting-forces Confirm row (Iteration 7, doc 05 §5)', () => {
  const offered = startingForces([1, 2], 5)

  beforeEach(() => {
    // Own reset — this store did not exist when the shared `beforeEach` above was written, and
    // that block is a neighbour's (this file's append-only discipline).
    useStartingForcesStore.getState().clear()
  })

  afterEach(() => {
    useStartingForcesStore.getState().clear()
  })

  it('renders EXACTLY ONE row for PlaceStartingForces — the gesture-owned Confirm, never a plain candidate button (R6)', () => {
    useLiveStore.getState().setProjection(startingForcesWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    render()

    // `PlaceStartingForces` is in `legal` — if it were ever admitted to `COMMANDS_AREA_TIERS`
    // instead of `EXCLUDED_COMMAND_TYPES`, a second, plain "Place starting forces" button would
    // appear here alongside the Confirm row. That is the iteration-6 defect, in this iteration's
    // clothes.
    expect(rowTexts()).toHaveLength(1)
    expect(rowTexts()[0]).toBe('Confirm')
    expect(container.querySelector('.live-commands__title')?.textContent).toBe('Place your starting forces')
  })

  it('shows the N-of-M progress count and stays DISABLED until everything is assigned', () => {
    useLiveStore.getState().setProjection(startingForcesWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    render()

    const button = () => container.querySelector('.live-commands__row') as HTMLButtonElement
    const progress = () => container.querySelector('.live-commands__sub')?.textContent
    expect(progress()).toBe('0 of 2 units placed')
    expect(button().disabled).toBe(true)

    act(() => {
      useStartingForcesStore.getState().assign(0, 1)
      useStartingForcesStore.getState().assign(1, 2)
    })
    // Every UNIT placed, but the transport was never chosen — the seeded draft's own
    // `transportRoute` is a real legal value, so without the store's separate "chosen" fact this
    // would enable on the strength of a route the player never picked.
    expect(progress()).toBe('2 of 2 units placed')
    expect(button().disabled).toBe(true)

    act(() => useStartingForcesStore.getState().setTransportRoute('route-a-b', 5 as never))
    expect(button().disabled).toBe(false)
  })

  it('clicking Confirm submits the OFFERED candidate verbatim, exactly once, bypassing the console mailbox', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection(startingForcesWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    render()
    act(() => {
      useStartingForcesStore.getState().assign(0, 1)
      useStartingForcesStore.getState().assign(1, 2)
      useStartingForcesStore.getState().setTransportRoute('route-a-b', 5 as never)
    })

    await act(async () => {
      ;(container.querySelector('.live-commands__row') as HTMLButtonElement).click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // the legal entry's own identity, not the draft
    // `PlaceStartingForces` declares `editable: ['areaList']`, so a `submitAndReport` route would
    // have parked it in the console's editor mailbox instead — the second surface doc 05 §5 forbids.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('renders no row at all outside PLACE_STARTING_FORCES, even with a legal candidate', () => {
    useLiveStore.getState().setProjection(startingForcesWireView('PLACE_PLANETS_ROUND_1'), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    render()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  it('renders no row in mock mode on the identical store state (the byte-identical regression)', () => {
    useLiveStore.getState().setProjection(startingForcesWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    useConsoleStore.setState({ mapLive: false })
    render()
    expect(container.querySelector('.live-commands')).toBeNull()
  })
})

// ── The decision panel (`commandsArea.ts` §1b): commands with no board surface of their own ─────
describe('<CommandsArea> — the decision panel', () => {
  it('renders one heading per decision and one button per candidate, and a click submits it directly', async () => {
    const decline = cmd({ '@type': 'DeclineOrderStackRotation', player: 'p1' })
    const rotate = cmd({ '@type': 'RotateOrderStack', player: 'p1', planet: 'tarsonis' })
    const search = cmd({ '@type': 'SearchCombatDeck', player: 'p1', card: 7 })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([rotate, decline, search], 1, 'p1')

    render()

    const titles = [...container.querySelectorAll('.live-commands__decision-title')].map((n) => n.textContent)
    expect(titles).toEqual(['Khala Devotee: rotate an order stack', 'Search your combat deck for a card'])
    const buttons = container.querySelectorAll<HTMLButtonElement>('.live-commands__decision .live-commands__row')
    expect(buttons).toHaveLength(3)
    expect(container.textContent).not.toContain('console')

    await act(async () => {
      buttons[1]!.click()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(decline)
    expect(useConsoleStore.getState().open).toBe(false)
    setLiveSession(null)
  })
})
