// @vitest-environment jsdom
/**
 * The per-seat viewer fix — reported from live play with two seats in one browser: *"could it be
 * that there is mixing happening ... that event log entries of one player appear in the event log
 * of another player?"*
 *
 * ## What was wrong, and what was NOT
 *
 * The shared tail is **correct and deliberate**: `consoleStore.eventTail` is one monotonic,
 * seq-deduped accumulation across every seat's stream, and `resetView()` pointedly does not clear it
 * on a seat switch. That is bug #2's fix — before it, switching seats showed only that seat's gappy
 * history. Nothing here undoes it, and one row below asserts it still holds.
 *
 * What was wrong is the VIEWER used to phrase those lines. `formatEvent` says "you" when
 * `viewer === player` and "your" vs "their" otherwise, and `EventFeed` built ONE `fmtCtx` from
 * `session.activeSeat` for the whole tail — so a line recorded while seat A was streaming was
 * re-phrased as seat B's the moment B became active, and **the same historical line re-worded itself
 * on every switch**.
 *
 * The delivering seat was available all along and discarded: `SessionCallbacks.onEvent` is
 * `(seq, event, seat)` and `sessionWiring.ts` destructured only the first two.
 *
 * `formatEvent` is mocked to expose exactly the thing under test — the viewer each line was
 * formatted with — because that, not `sc-console`'s phrasing, is what regressed.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('sc-console/core', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    // The whole assertion surface: "<kind> as <viewer>".
    formatEvent: (ev: { '@kind': string }, ctx: { viewer: string | null }) =>
      `${ev['@kind']} as ${ctx.viewer ?? 'nobody'}`,
  }
})

const session = { activeSeat: 'p1', catalog: undefined }
vi.mock('./useConsole', () => ({ useConsole: () => ({ session }) }))

import { useConsoleStore, type FeedEvent } from './consoleStore'
import { EventFeed } from './EventFeed'

const entry = (seq: number, kind: string, seat?: string): FeedEvent =>
  ({ seq, event: { '@kind': kind }, receivedAt: 0, seat }) as unknown as FeedEvent

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<EventFeed />)
  })
}

const lines = () =>
  [...document.querySelectorAll('.console-events__text')].map((el) => el.textContent?.trim())
const seatTags = () =>
  [...document.querySelectorAll('.console-events__seat')].map((el) => el.textContent?.trim())

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  session.activeSeat = 'p1'
  useConsoleStore.setState({ eventTail: [], seats: [] })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useConsoleStore.setState({ eventTail: [], seats: [] })
})

describe('EventFeed — each line is phrased for the seat that RECEIVED it', () => {
  it('formats every entry with its own seat, not with the active one', () => {
    useConsoleStore.setState({
      seats: ['p1', 'p2'],
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2'), entry(3, 'C', 'p1')],
    })
    mount()
    expect(lines()).toEqual(['A as p1', 'B as p2', 'C as p1'])
  })

  it('SWITCHING SEATS DOES NOT RE-WORD HISTORY — the defect, stated directly', () => {
    // Before the fix every line was rebuilt from `session.activeSeat`, so this same tail read
    // entirely as p1's and then entirely as p2's. Nothing was re-fetched; the wording simply moved.
    useConsoleStore.setState({
      seats: ['p1', 'p2'],
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2')],
    })
    mount()
    const before = lines()
    expect(before).toEqual(['A as p1', 'B as p2'])

    // ⚠ The re-render has to be caused by something the feed actually SUBSCRIBES to. A first draft
    // flipped `session.activeSeat` and wrote `activeSeat` to the store — which this component does
    // not select, so it never re-rendered and the row passed against the BROKEN code too. Appending
    // an event is both a real re-render and the real scenario: p2 acts, and p1's older lines must
    // not be re-worded underneath it.
    session.activeSeat = 'p2'
    act(() => {
      useConsoleStore.setState((s) => ({ eventTail: [...s.eventTail, entry(3, 'C', 'p2')] }))
    })

    expect(lines()).toEqual([...before, 'C as p2'])
  })

  it('an entry with no seat is phrased for NOBODY, never for the active seat', () => {
    // A tail rehydrated from a pre-fix persisted blob. `viewer: null` makes `formatEvent` name every
    // player explicitly and claim "you" about none of them — the honest degrade. Assuming the active
    // seat here would be the exact mis-attribution being fixed.
    useConsoleStore.setState({ seats: ['p1', 'p2'], eventTail: [entry(1, 'A')] })
    mount()
    expect(lines()).toEqual(['A as nobody'])
  })
})

describe('EventFeed — the seat label', () => {
  it('is shown per line when more than one seat is held', () => {
    useConsoleStore.setState({
      seats: ['p1', 'p2'],
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2')],
    })
    mount()
    expect(seatTags()).toEqual(['p1', 'p2'])
  })

  it('is absent with a single seat — every line would carry the same tag', () => {
    useConsoleStore.setState({ seats: ['p1'], eventTail: [entry(1, 'A', 'p1')] })
    mount()
    expect(seatTags()).toEqual([])
  })

  it('marks a seatless (rehydrated) entry rather than leaving a hole in the column', () => {
    useConsoleStore.setState({ seats: ['p1', 'p2'], eventTail: [entry(1, 'A')] })
    mount()
    expect(seatTags()).toEqual(['—'])
  })
})

describe('EventFeed — the shared tail is NOT what was wrong', () => {
  it('still shows every seat`s events in one log — bug #2`s fix is untouched', () => {
    // Stated as its own row so a future "fix" that filters the feed to the active seat fails here
    // and has to argue with bug #2 rather than silently re-opening it.
    useConsoleStore.setState({
      seats: ['p1', 'p2'],
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2')],
    })
    mount()
    expect(lines()).toHaveLength(2)
  })
})
