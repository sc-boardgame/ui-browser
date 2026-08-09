// @vitest-environment jsdom
/**
 * The per-seat viewer fix — reported from live play with two seats in one browser: *"could it be
 * that there is mixing happening ... that event log entries of one player appear in the event log
 * of another player?"*
 *
 * ## What the tail is now, and why bug #2 is not being re-opened
 *
 * The tail is still ONE accumulation across every seat's stream, and `resetView()` still does not
 * clear it on a seat switch — that is bug #2's fix and it stands. What changed is that entries now
 * carry the seat that received them, and the FEED filters to the active one.
 *
 * That is not the same thing as the gappy per-seat history bug #2 was about. There, a seat switch
 * reloaded that seat's own short server-side history. Here the tail accumulates continuously from
 * every seat's stream for the whole connection, and dedup is PER SEAT (`appendEvent`) — so both
 * seats' copies of an event are kept and each seat's filtered view is complete. Dedup across seats
 * would have made these views gappy in a new way, decided by which stream won the race.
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

describe('EventFeed — only the ACTIVE seat`s entries are shown', () => {
  it('hides the other seat`s lines entirely', () => {
    // > **CORRECTION, and it is the point of this whole file now.** The first attempt at the
    // > report ("event log entries of one player appear in the event log of another player") fixed
    // > the MIS-ATTRIBUTION — every line had been phrased for whoever was active, so history
    // > re-worded itself on each seat switch — and then LABELLED each line with its seat. The
    // > maintainer rejected that: *"you prefixed the event log message with the player it belongs
    // > to — what I want: Only the event log entries that belong to the currently selected seat
    // > should be shown!!"* Labelling makes mixing legible; it does not remove it.
    useConsoleStore.setState({
      activeSeat: 'p1',
      eventTail: [entry(1, 'Mine', 'p1'), entry(2, 'Theirs', 'p2'), entry(3, 'AlsoMine', 'p1')],
    })
    mount()
    expect(lines()).toEqual(['Mine as p1', 'AlsoMine as p1'])
  })

  it('switching seats swaps which lines are visible', () => {
    useConsoleStore.setState({
      activeSeat: 'p1',
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2')],
    })
    mount()
    expect(lines()).toEqual(['A as p1'])
    act(() => {
      useConsoleStore.setState({ activeSeat: 'p2' })
    })
    expect(lines()).toEqual(['B as p2'])
  })

  it('shows everything when NO seat is held — an empty panel would read as broken', () => {
    useConsoleStore.setState({
      activeSeat: null,
      eventTail: [entry(1, 'A', 'p1'), entry(2, 'B', 'p2')],
    })
    mount()
    expect(lines()).toHaveLength(2)
  })

  it('hides a seatless entry — a pre-fix persisted tail cannot be attributed', () => {
    // It was redacted for whichever seat was active when it was received, which is exactly what
    // must not leak. Self-healing: every new event carries its seat.
    useConsoleStore.setState({ activeSeat: 'p1', eventTail: [entry(1, 'Legacy')] })
    mount()
    expect(lines()).toEqual([])
  })

  it('carries NO seat label any more — the rejected half', () => {
    useConsoleStore.setState({ activeSeat: 'p1', eventTail: [entry(1, 'A', 'p1')] })
    mount()
    expect(document.querySelector('.console-events__seat')).toBeNull()
  })
})

describe('EventFeed — each surviving line is still phrased for its OWN seat', () => {
  it('formats with entry.seat, not with a shared active-seat ctx', () => {
    // Not redundant with the filter: keeping the two rules independent is what stops a future
    // change to either one silently reintroducing lines phrased for the wrong viewer.
    useConsoleStore.setState({ activeSeat: 'p2', eventTail: [entry(1, 'A', 'p2')] })
    mount()
    expect(lines()).toEqual(['A as p2'])
  })

  it('a seatless entry would format for NOBODY if it were ever shown', () => {
    // Reachable via the no-seat-held branch above, where nothing can be attributed.
    useConsoleStore.setState({ activeSeat: null, eventTail: [entry(1, 'A')] })
    mount()
    expect(lines()).toEqual(['A as nobody'])
  })
})
