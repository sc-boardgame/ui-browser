import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, SubmitResult } from 'sc-console/core'
import { submitDirect } from './commandBridge'
import { useLiveStore } from './liveStore'
import { REPEAT_BLOCK_MS, resetSubmitGuard } from './submitGuard'

const PASS = { '@type': 'PassBuildStep', player: 'p1' } as unknown as Command
const OTHER = { '@type': 'PassMobilizeStep', player: 'p1' } as unknown as Command
const ACCEPTED = { ok: true, events: [] } as SubmitResult
const REJECTED = { ok: false, rejection: { '@kind': 'NotYourTurn' } } as unknown as SubmitResult

beforeEach(() => {
  resetSubmitGuard()
  useLiveStore.getState().setLegal([PASS], 1, 'p1')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('submitDirect: repeated commands', () => {
  it('sends a command once when it is submitted twice in a row', async () => {
    const submit = vi.fn(async () => ACCEPTED)
    const [first, second] = await Promise.all([
      submitDirect({ submit }, PASS),
      submitDirect({ submit }, { ...PASS }),
    ])
    expect(first.kind).toBe('ok')
    expect(second.kind).toBe('repeat')
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('still blocks after acceptance until new legal commands arrive', async () => {
    const submit = vi.fn(async () => ACCEPTED)
    await submitDirect({ submit }, PASS)
    expect((await submitDirect({ submit }, PASS)).kind).toBe('repeat')

    useLiveStore.getState().setLegal([PASS], 2, 'p1')
    expect((await submitDirect({ submit }, PASS)).kind).toBe('ok')
  })

  it('unblocks by itself if the legal commands never refresh', async () => {
    vi.useFakeTimers()
    const submit = vi.fn(async () => ACCEPTED)
    await submitDirect({ submit }, PASS)
    vi.advanceTimersByTime(REPEAT_BLOCK_MS)
    expect((await submitDirect({ submit }, PASS)).kind).toBe('ok')
  })

  it('allows a retry after a rejection or a network error, and any other command at any time', async () => {
    const submit = vi
      .fn<() => Promise<SubmitResult>>()
      .mockResolvedValueOnce(REJECTED)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(ACCEPTED)
    expect((await submitDirect({ submit }, PASS)).kind).toBe('rejected')
    expect((await submitDirect({ submit }, PASS)).kind).toBe('error')
    expect((await submitDirect({ submit }, PASS)).kind).toBe('ok')
    expect((await submitDirect({ submit }, OTHER)).kind).toBe('ok')
  })
})
