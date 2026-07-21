import { describe, expect, it, beforeEach } from 'vitest'
import type { FmtCtx, Rejection } from 'sc-console/core'
import type { SubmitOutcome } from '../commandBridge'
import { LIVE_TOAST_CAP, toastLinesForOutcome, useLiveToastStore } from './liveToasts'

const fmtCtx: FmtCtx = { viewer: 'p1', catalog: undefined }

describe('toastLinesForOutcome', () => {
  it('returns null for a successful submit (nothing flashes)', () => {
    expect(toastLinesForOutcome({ kind: 'ok' }, fmtCtx)).toBeNull()
  })

  it('formats a rejection into the 3-line block', () => {
    const rejection = { '@kind': 'NotYourTurn', rule: 'R-TURN-1' } as unknown as Rejection
    const lines = toastLinesForOutcome({ kind: 'rejected', rejection }, fmtCtx)
    expect(lines).toHaveLength(3)
    expect(lines?.[0]).toContain('NotYourTurn')
    expect(lines?.[2]).toContain('R-TURN-1')
  })

  it('renders a transport error as a single ✗ line', () => {
    const out: SubmitOutcome = { kind: 'error', message: 'cannot reach server' }
    expect(toastLinesForOutcome(out, fmtCtx)).toEqual(['✗ cannot reach server'])
  })
})

describe('useLiveToastStore', () => {
  beforeEach(() => useLiveToastStore.setState({ toasts: [] }))

  it('push enqueues and returns an id; dismiss removes it', () => {
    const id = useLiveToastStore.getState().push(['hello'])
    expect(useLiveToastStore.getState().toasts).toHaveLength(1)
    useLiveToastStore.getState().dismiss(id)
    expect(useLiveToastStore.getState().toasts).toHaveLength(0)
  })

  it('caps the queue at LIVE_TOAST_CAP', () => {
    for (let i = 0; i < LIVE_TOAST_CAP + 3; i++) useLiveToastStore.getState().push([`t${i}`])
    expect(useLiveToastStore.getState().toasts).toHaveLength(LIVE_TOAST_CAP)
    // oldest dropped, newest kept
    expect(useLiveToastStore.getState().toasts.at(-1)?.lines[0]).toBe(`t${LIVE_TOAST_CAP + 2}`)
  })
})
