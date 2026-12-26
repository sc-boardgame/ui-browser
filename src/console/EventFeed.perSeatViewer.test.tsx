// @vitest-environment jsdom
/**
 * The per-seat viewer fix — reported from live play with two seats in one browser: *"could it be
 * that there is mixing happening... that event log entries of one player appear in the event log
 * of another player?"*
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
    // The first attempt at the report ("event log entries of one player appear in the event log
    // of another player") fixed the MIS-ATTRIBUTION — every line had been phrased for whoever
    // was active, so history re-worded itself on each seat switch — and then LABELLED each line
    // with its seat. Labelling makes mixing legible; it does not remove it.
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
