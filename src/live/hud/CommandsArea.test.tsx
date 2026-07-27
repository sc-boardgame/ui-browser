// @vitest-environment jsdom
/**
 * Component-level render test for `<CommandsArea>` (Iteration 6, M11, doc 07 §4(b)). Everything
 * about WHICH commands appear and in which tier is pinned as PURE logic in `../commandsArea.test.ts`
 * and the submit-path bypass is pinned in `../liveGestures.test.ts`'s `submitStrategyChoice`
 * describe block — this file only checks that the two Strategy-family rows wire those pieces to
 * the DOM correctly:
 *
 *  - `UseIndustrialStrategy` renders as an ordinary row and submits its canonical payment verbatim
 *    on click, WITHOUT ever touching `consoleStore.pendingConfirm`/`open` (the hard rule this whole
 *    milestone exists to satisfy — README §5 decision 5, doc 05 §4 step 16).
 *  - `UseSpecializedStrategy` opens a small in-bar menu (never a popover, never the console) whose
 *    checkboxes come from the viewer's own discard/draw pile; Confirm submits the edited command
 *    EXACTLY ONCE; Cancel sends nothing at all.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly against a real `jsdom` DOM, mirroring
 * `hud/common/ConfirmModal.test.tsx` (no testing-library — not a repo dependency).
 */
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

  it('UseIndustrialStrategy: a plain row that submits the canonical payment verbatim, exactly once, and NEVER opens the console', async () => {
    const offered = cmd({
      '@type': 'UseIndustrialStrategy',
      player: 'p1',
      card: 'ec-1',
      payment: [{ key: 'mineral', value: 3 }],
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    render()

    const row = container.querySelector<HTMLButtonElement>('.live-commands__row')
    expect(row).not.toBeNull()

    await act(async () => {
      row?.click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // verbatim — same object identity
    // The hard rule this milestone exists to satisfy (README §5 decision 5): no Strategy gesture
    // may open the console panel, even though this command carries an `editable` aspect.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('UseSpecializedStrategy: collapsed by default — clicking opens the in-bar menu, never the console', () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [101] })
    useLiveStore.getState().setProjection(regroupingWireView(), {} as never)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    render()

    expect(container.querySelector('.live-commands__strategy-menu')).toBeNull()
    const row = container.querySelector<HTMLButtonElement>('.live-commands__row')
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
      container.querySelector<HTMLButtonElement>('.live-commands__row')?.click()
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
      container.querySelector<HTMLButtonElement>('.live-commands__row')?.click()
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
