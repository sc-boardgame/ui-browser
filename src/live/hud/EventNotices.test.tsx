// @vitest-environment jsdom
/**
 * `EventNotices` — the subscription half of the top-right notifier.
 *
 * `formatEvent` is mocked to the identity of the event's `@kind`, so the assertions are about
 * WHICH events were announced rather than about `sc-console`'s phrasing (which has its own
 * tests, and which this component deliberately does not re-derive).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('sc-console/core', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, formatEvent: (ev: { '@kind': string }) => ev['@kind'] }
})

// The session is reached through `live/sessionRegistry`, not `useConsole` — the `live -> console`
// import boundary allows only `consoleStore`/`connectionConfig`, and this component's first draft
// failed `importBoundary.test.ts` for exactly that. Mocked here so the test needs no wired session.
vi.mock('../sessionRegistry', () => ({ getLiveSession: () => ({ catalog: undefined }) }))

import { useConsoleStore } from '../../console/consoleStore'
import { usePlayerNamesStore } from '../../state/playerNames'
import { NOTICE_DISMISS_MS, useEventNoticeStore } from './eventNotices'
import { EventNotices } from './EventNotices'

type Entry = { seq: number; event: { '@kind': string } }

const tail = (...kinds: [number, string][]): Entry[] =>
  kinds.map(([seq, kind]) => ({ seq, event: { '@kind': kind } }))

function setTail(entries: Entry[]): void {
  act(() => {
    useConsoleStore.setState({ eventTail: entries as never })
  })
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<EventNotices />)
  })
}

const shown = () => [...document.querySelectorAll('.live-event-notice')].map((el) => el.textContent)

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useEventNoticeStore.getState().clear()
  useConsoleStore.setState({ eventTail: [] })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useEventNoticeStore.getState().clear()
  useConsoleStore.setState({ eventTail: [] })
})

describe('EventNotices: player names', () => {
  it("shows a seat under its player's name", () => {
    mount()
    act(() => {
      usePlayerNamesStore.setState({ names: { player2: 'Ada' } })
      useEventNoticeStore.getState().push('Player2 took a base from player1', 'player2')
    })
    expect(shown()).toEqual(['Ada took a base from Player 1'])
    act(() => usePlayerNamesStore.setState({ names: {} }))
  })
})

describe('EventNotices — only events that arrive AFTER mounting are announced', () => {
  it('announces nothing for a tail that already existed — the reload case', () => {
    // The defect this prevents: `eventTail` survives a reload via localStorage, so without the
    // watermark every page open would fire a burst of notices for a previous session's events —
    // each claiming, by existing, that it just happened.
    setTail(tail([1, 'OldA'], [2, 'OldB']))
    mount()
    expect(shown()).toEqual([])
  })

  it('announces a genuinely new event', () => {
    setTail(tail([1, 'Old']))
    mount()
    setTail(tail([1, 'Old'], [2, 'New']))
    expect(shown()).toEqual(['New'])
  })

  it('never re-announces an event it has already seen', () => {
    setTail(tail([1, 'Old']))
    mount()
    setTail(tail([1, 'Old'], [2, 'New']))
    // A re-render with the same tail — a new array identity, same contents, which is what an
    // unrelated store write produces.
    setTail(tail([1, 'Old'], [2, 'New']))
    expect(shown()).toEqual(['New'])
  })

  it('announces a whole burst, newest at the TOP', () => {
    setTail(tail([1, 'Old']))
    mount()
    setTail(tail([1, 'Old'], [2, 'A'], [3, 'B'], [4, 'C']))
    expect(shown()).toEqual(['C', 'B', 'A'])
  })

  it('is driven by SEQ, not by array position — a capped tail that pruned its front announces nothing', () => {
    // `appendEvent` prunes from the FRONT at `EVENT_TAIL_CAP`. A subscriber comparing positions
    // would read the shift as new events; a watermark over `seq` cannot.
    setTail(tail([1, 'A'], [2, 'B'], [3, 'C']))
    mount()
    setTail(tail([2, 'B'], [3, 'C'])) // same length would be a reset; this is shorter, so…
    // …the reset branch fires and clears — asserted directly in the reset row below. What matters
    // here is that nothing is ANNOUNCED for entries the watermark has already passed.
    expect(shown()).toEqual([])
  })
})

describe('EventNotices — the queue drains from the BOTTOM, one every 2 seconds', () => {
  it('a lone notice disappears after NOTICE_DISMISS_MS, and not before', () => {
    vi.useFakeTimers()
    try {
      setTail(tail([1, 'Old']))
      mount()
      setTail(tail([1, 'Old'], [2, 'New']))
      expect(shown()).toEqual(['New'])

      // Just short of the deadline it is still there — the half that catches a timer set to the
      // wrong constant, which "it eventually disappears" alone would not.
      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS - 1)
      })
      expect(shown()).toEqual(['New'])

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(shown()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a BURST drains one at a time from the bottom, not all at once', () => {
    // Per-notice timers started at push time meant a burst started N timers together and all N
    // vanished together two seconds later — a flash, unreadable. The ask: *"only the message at
    // the bottom disappears after 2 seconds -> then the next message at the bottom after 2
    // seconds and so on."*
    vi.useFakeTimers()
    try {
      setTail(tail([1, 'Old']))
      mount()
      setTail(tail([1, 'Old'], [2, 'A'], [3, 'B'], [4, 'C']))
      expect(shown()).toEqual(['C', 'B', 'A']) // newest at the top, oldest ('A') at the bottom

      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS)
      })
      expect(shown()).toEqual(['C', 'B']) // only the bottom one went

      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS)
      })
      expect(shown()).toEqual(['C'])

      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS)
      })
      expect(shown()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a new arrival does NOT restart the bottom message`s countdown', () => {
    // The load-bearing half of the dependency choice. If the drain effect keyed on the array or its
    // length, every arrival would cancel and restart the timer — and under a steady stream of
    // events the oldest notice would never expire at all.
    vi.useFakeTimers()
    try {
      setTail(tail([1, 'Old']))
      mount()
      setTail(tail([1, 'Old'], [2, 'First']))

      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS - 10)
      })
      // A new message lands with 10ms left on the bottom one's clock.
      setTail(tail([1, 'Old'], [2, 'First'], [3, 'Second']))
      expect(shown()).toEqual(['Second', 'First'])

      act(() => {
        vi.advanceTimersByTime(10)
      })
      // 'First' went on schedule; 'Second' is now the bottom and starts its own two seconds.
      expect(shown()).toEqual(['Second'])

      act(() => {
        vi.advanceTimersByTime(NOTICE_DISMISS_MS - 1)
      })
      expect(shown()).toEqual(['Second'])
      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(shown()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('the cadence is steady — a long queue empties at one notice per interval', () => {
    vi.useFakeTimers()
    try {
      setTail(tail([1, 'Old']))
      mount()
      setTail(tail([1, 'Old'], [2, 'a'], [3, 'b'], [4, 'c'], [5, 'd']))
      expect(shown()).toHaveLength(4)

      for (let remaining = 3; remaining >= 0; remaining--) {
        act(() => {
          vi.advanceTimersByTime(NOTICE_DISMISS_MS)
        })
        expect(shown()).toHaveLength(remaining)
      }
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('EventNotices — a feed reset', () => {
  it('clears the queue and re-baselines, so the next game`s events still announce', () => {
    // `connect` to another game wipes the tail and its seqs restart from 1.
    setTail(tail([1, 'A']))
    mount()
    setTail(tail([1, 'A'], [2, 'B']))
    expect(shown()).toEqual(['B'])

    setTail([]) // reset
    expect(shown()).toEqual([])

    setTail(tail([1, 'NewGame']))
    expect(shown()).toEqual(['NewGame'])
  })
})

describe('EventNotices — a player with several seats', () => {
  const of = (seat: string, ...kinds: [number, string][]) =>
    tail(...kinds).map((entry) => ({ ...entry, seat }))
  const goTo = (activeSeat: string | null) =>
    act(() => {
      useConsoleStore.setState({ activeSeat })
    })
  beforeEach(() => goTo('player1'))
  afterEach(() => goTo(null))

  it('tells the new seat in its own words what is still on screen, and nothing older', () => {
    const before = [...of('player1', [1, 'Old'])]
    setTail(before)
    mount()
    const mine = [...before, ...of('player1', [2, 'YouA'], [3, 'YouB'])]
    setTail(mine)
    expect(shown()).toEqual(['YouB', 'YouA'])

    goTo('player2')
    expect(shown()).toEqual([])
    // The history of a seat arrives when it is opened, not always in one piece.
    setTail([...mine, ...of('player2', [1, 'TheyOld'], [2, 'TheyA'])])
    setTail([...mine, ...of('player2', [1, 'TheyOld'], [2, 'TheyA'], [3, 'TheyB'], [4, 'New'])])
    expect(shown()).toEqual(['New', 'TheyB', 'TheyA'])
  })
})

describe('EventNotices — rendering', () => {
  it('renders nothing at all (not an empty container) when there is nothing to show', () => {
    mount()
    expect(document.querySelector('.live-event-notices')).toBeNull()
  })

  it('is a polite live region', () => {
    setTail(tail([1, 'Old']))
    mount()
    setTail(tail([1, 'Old'], [2, 'New']))
    const notice = document.querySelector('.live-event-notice')!
    // `status`, not `alert`: narration of something that already happened must not interrupt a
    // screen-reader user mid-sentence, once per event.
    expect(notice.getAttribute('role')).toBe('status')
  })
})

describe('EventNotices: a click dismisses a message at once', () => {
  const button = (i: number) =>
    document.querySelectorAll('.live-event-notice')[i]!.querySelector('button')!
  const click = (i: number) => act(() => button(i).click())

  function announce(...kinds: string[]): void {
    mount()
    setTail(kinds.map((kind, i) => ({ seq: i + 1, event: { '@kind': kind } })))
  }

  it('removes the clicked message and leaves the others', () => {
    announce('A', 'B', 'C')
    click(1)
    expect(shown()).toEqual(['C', 'A'])
    click(0)
    expect(shown()).toEqual(['A'])
    click(0)
    expect(document.querySelector('.live-event-notices')).toBeNull()
  })

  it('gives the next message at the bottom its full time', () => {
    vi.useFakeTimers()
    try {
      announce('A', 'B')
      act(() => vi.advanceTimersByTime(NOTICE_DISMISS_MS - 1))
      click(1)
      act(() => vi.advanceTimersByTime(NOTICE_DISMISS_MS - 1))
      expect(shown()).toEqual(['B'])
      act(() => vi.advanceTimersByTime(1))
      expect(shown()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not bring up older messages the screen had no room for', () => {
    const style = document.createElement('style')
    style.textContent = '.live-event-notice:nth-child(n + 3) { display: none; }'
    document.head.appendChild(style)
    try {
      announce('A', 'B', 'C', 'D')
      click(0)
      expect(shown()).toEqual(['C'])
    } finally {
      style.remove()
    }
  })

  it('is no click-away, so an open menu stays open', () => {
    announce('A')
    const clickAway = vi.fn()
    document.addEventListener('pointerdown', clickAway)
    button(0).dispatchEvent(new Event('pointerdown', { bubbles: true }))
    document.removeEventListener('pointerdown', clickAway)
    expect(clickAway).not.toHaveBeenCalled()
  })
})
