/**
 * `eventNotices.ts` — the queue behind the top-right event notifier.
 *
 * Pure store mechanics, so this file can assert the maintainer's two structural rules directly,
 * with no DOM and no timers: *"the new message appear at the top and existing messages will be moved
 * down"*, and the 2-second lifetime. The ordering rule lives in the STORE rather than in a
 * `flex-direction`, which is what makes it assertable here at all — see the module header.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_NOTICES, NOTICE_DISMISS_MS, useEventNoticeStore } from './eventNotices'

const texts = () => useEventNoticeStore.getState().notices.map((n) => n.text)

beforeEach(() => {
  useEventNoticeStore.getState().clear()
})

describe('push — newest first, which IS the maintainer`s "new message appears at the top"', () => {
  it('prepends, so a later push sits above an earlier one', () => {
    useEventNoticeStore.getState().push('first')
    useEventNoticeStore.getState().push('second')
    expect(texts()).toEqual(['second', 'first'])
  })

  it('holds that ordering across a burst — the case the rule is actually about', () => {
    for (const t of ['a', 'b', 'c', 'd']) useEventNoticeStore.getState().push(t)
    expect(texts()).toEqual(['d', 'c', 'b', 'a'])
  })

  it('gives every notice a distinct id, even for identical text', () => {
    // Two identical events in one fold are real (two units destroyed, same phrasing). Sharing a key
    // would drop one from the render and, worse, make `dismiss` remove both.
    useEventNoticeStore.getState().push('same')
    useEventNoticeStore.getState().push('same')
    const ids = useEventNoticeStore.getState().notices.map((n) => n.id)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('the cap', () => {
  it(`keeps at most ${MAX_NOTICES}`, () => {
    for (let i = 0; i < MAX_NOTICES + 4; i++) useEventNoticeStore.getState().push(`n${i}`)
    expect(useEventNoticeStore.getState().notices).toHaveLength(MAX_NOTICES)
  })

  it('drops the OLDEST, never the newest — the one being looked at survives', () => {
    for (let i = 0; i < MAX_NOTICES + 2; i++) useEventNoticeStore.getState().push(`n${i}`)
    const shown = texts()
    expect(shown[0]).toBe(`n${MAX_NOTICES + 1}`) // newest, at the top
    expect(shown).not.toContain('n0') // oldest, gone
    expect(shown).not.toContain('n1')
  })
})

describe('dismiss and clear', () => {
  it('dismiss removes exactly one notice, by id, leaving the order intact', () => {
    for (const t of ['a', 'b', 'c']) useEventNoticeStore.getState().push(t)
    const middle = useEventNoticeStore.getState().notices[1]!
    useEventNoticeStore.getState().dismiss(middle.id)
    expect(texts()).toEqual(['c', 'a'])
  })

  it('dismissing an id that is already gone is a no-op, not a throw', () => {
    // Every notice owns a timer; a timer that fires after its notice was cleared by a feed reset is
    // an ordinary race, not an error.
    useEventNoticeStore.getState().push('a')
    const [only] = useEventNoticeStore.getState().notices
    useEventNoticeStore.getState().dismiss(only!.id)
    expect(() => useEventNoticeStore.getState().dismiss(only!.id)).not.toThrow()
    expect(texts()).toEqual([])
  })

  it('clear empties the queue', () => {
    for (const t of ['a', 'b']) useEventNoticeStore.getState().push(t)
    useEventNoticeStore.getState().clear()
    expect(texts()).toEqual([])
  })
})

describe('the lifetime constant', () => {
  it('is the 2.5 seconds the maintainer asked for, stated once', () => {
    // Pinned because it is a requirement, not a taste setting. Asked for as 2s, then adjusted to
    // 2.5s — a one-constant change precisely because every other file reads it from here rather
    // than restating it, which is what the pin protects.
    expect(NOTICE_DISMISS_MS).toBe(2500)
  })
})
