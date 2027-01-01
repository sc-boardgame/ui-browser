import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameSession } from 'sc-console/core'
import type { ConsoleConnection } from './connectionConfig'
import { useConsoleStore } from './consoleStore'
import { RESTORE_BACKOFF_MS, startRestoreLoop } from './restoreLoop'
import { askManager } from './managerGame'
import { restoreConnection, type RestoreOutcome } from './sessionActions'
import { WAKING_RETRY_MS } from './suspendedGame'

vi.mock('./sessionActions', () => ({ restoreConnection: vi.fn() }))
vi.mock('./managerGame', () => ({ askManager: vi.fn(async () => null) }))
vi.mock('./sessionWiring', () => ({ syncGameIdentity: vi.fn(async () => {}) }))

const session = {} as GameSession
const conn: ConsoleConnection = {
  baseUrl: '',
  seats: [{ token: 't', player: 'p1' }],
  hotseat: false,
}

function outcomes(...list: RestoreOutcome[]): void {
  const mock = vi.mocked(restoreConnection).mockReset()
  for (const o of list) mock.mockResolvedValueOnce(o)
}

const gate = () => useConsoleStore.getState().connectGate

beforeEach(() => {
  vi.useFakeTimers()
  useConsoleStore.setState({ connectGate: 'connecting' })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('startRestoreLoop', () => {
  it('keeps retrying an unreachable server and opens the game once it answers', async () => {
    outcomes('unreachable', 'unreachable', 'connected')
    const loop = startRestoreLoop(session, conn)
    await vi.advanceTimersByTimeAsync(0)
    expect(gate()).toBe('unreachable')

    await vi.advanceTimersByTimeAsync(RESTORE_BACKOFF_MS[0]! + RESTORE_BACKOFF_MS[1]!)
    await loop.done
    expect(restoreConnection).toHaveBeenCalledTimes(3)
    expect(gate()).toBeNull()
  })

  it('wakes a suspended game and opens it as soon as its server is up', async () => {
    outcomes('unreachable', 'unreachable', 'connected')
    vi.mocked(askManager)
      .mockResolvedValueOnce({ waking: true })
      .mockResolvedValueOnce({ waking: true })
    const loop = startRestoreLoop(session, conn)
    await vi.advanceTimersByTimeAsync(0)
    expect(gate()).toBe('waking')
    await vi.advanceTimersByTimeAsync(WAKING_RETRY_MS * 2)
    await loop.done
    expect(gate()).toBeNull()
  })

  it('stops at once when the server refuses the seat', async () => {
    outcomes('refused')
    await startRestoreLoop(session, conn).done
    expect(gate()).toBe('refused')
    expect(restoreConnection).toHaveBeenCalledTimes(1)
  })

  it('retryNow skips the wait', async () => {
    outcomes('unreachable', 'connected')
    const loop = startRestoreLoop(session, conn)
    await vi.advanceTimersByTimeAsync(0)
    loop.retryNow()
    await loop.done
    expect(gate()).toBeNull()
  })

  it('stop ends the retries and leaves the gate alone', async () => {
    outcomes('unreachable')
    const loop = startRestoreLoop(session, conn)
    await vi.advanceTimersByTimeAsync(0)
    useConsoleStore.setState({ connectGate: null })
    loop.stop()
    await loop.done
    await vi.advanceTimersByTimeAsync(60_000)
    expect(restoreConnection).toHaveBeenCalledTimes(1)
    expect(gate()).toBeNull()
  })
})
