// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveConnection } from './connectionConfig'
import { useConsoleStore } from './consoleStore'
import { askManager } from './managerGame'
import {
  installLettingGo,
  installWaking,
  LET_GO_AFTER_MS,
  LOST_AFTER_MS,
  WAKING_RETRY_MS,
} from './suspendedGame'

vi.mock('./managerGame', () => ({ askManager: vi.fn() }))

const AWAKE = { waking: false, suspends: true }
const WAKING = { waking: true, suspends: true }
const before = useConsoleStore.getState()
const waking = () => useConsoleStore.getState().waking
const connection = (connectionState: 'live' | 'reconnecting' | 'stopped' | 'connecting') =>
  useConsoleStore.setState({ connectionState })

function look(at: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: at, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

let dispose: () => void
beforeEach(() => {
  vi.useFakeTimers()
  look('visible')
  useConsoleStore.setState({ connectionState: 'live', connectGate: null })
  vi.mocked(askManager).mockReset().mockResolvedValue(AWAKE)
})
afterEach(() => {
  dispose()
  useConsoleStore.setState(before, true)
  vi.useRealTimers()
})

describe('a game that was suspended', () => {
  /** What a resync does to the stream. */
  const reconnect = vi.fn<() => Promise<void>>()
  const serverIs = (up: boolean) =>
    reconnect.mockImplementation(async () => {
      connection('stopped')
      if (!up) throw new Error('503')
      connection('connecting')
      connection('live')
    })
  beforeEach(() => {
    reconnect.mockReset()
    dispose = installWaking(reconnect)
  })

  it('is woken and connects again as soon as its server is up', async () => {
    vi.mocked(askManager).mockResolvedValue(WAKING)
    serverIs(false)
    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(LOST_AFTER_MS)
    expect(askManager).toHaveBeenCalledWith('wake', undefined, { method: 'POST' })
    expect(waking()).toBe(true)
    await vi.advanceTimersByTimeAsync(WAKING_RETRY_MS * 3)
    expect(reconnect).toHaveBeenCalledTimes(4)
    expect(waking()).toBe(true)

    serverIs(true)
    await vi.advanceTimersByTimeAsync(WAKING_RETRY_MS)
    expect(waking()).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reconnect).toHaveBeenCalledTimes(5)
  })

  it('keeps being tried when its connection is lost again right away', async () => {
    vi.mocked(askManager).mockResolvedValue(WAKING)
    reconnect.mockImplementation(async () => {
      connection('connecting')
      queueMicrotask(() => connection('reconnecting'))
    })
    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(LOST_AFTER_MS + WAKING_RETRY_MS * 2)
    expect(reconnect).toHaveBeenCalledTimes(3)
  })

  it('is left to the stream if the game is awake, and not asked about for a short interruption', async () => {
    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(LOST_AFTER_MS - 1)
    connection('live')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(askManager).not.toHaveBeenCalled()

    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(LOST_AFTER_MS)
    expect(askManager).toHaveBeenCalledTimes(1)
    expect(reconnect).not.toHaveBeenCalled()
  })

  it('is not kept up by a spectator', async () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    })
    saveConnection({ baseUrl: '', seats: [{ player: 'spectator', token: 'watch' }] })
    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(60_000)
    vi.unstubAllGlobals()
    expect(askManager).not.toHaveBeenCalled()
  })

  it('is not woken by a page that nobody looks at', async () => {
    look('hidden')
    connection('reconnecting')
    await vi.advanceTimersByTimeAsync(600_000)
    expect(askManager).not.toHaveBeenCalled()
    look('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(askManager).toHaveBeenCalledTimes(1)
  })

  it('connects again after the page let go of it, and says so if it can’t', async () => {
    serverIs(false)
    look('hidden')
    connection('stopped')
    useConsoleStore.setState({ waking: true })
    look('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(reconnect).toHaveBeenCalledTimes(1)
    expect(waking()).toBe(false)
  })
})

describe('a page that nobody looks at', () => {
  const letGo = vi.fn()
  beforeEach(() => {
    letGo.mockReset()
    dispose = installLettingGo(letGo)
  })

  it('lets go of a game that is suspended when nobody is at it', async () => {
    look('hidden')
    await vi.advanceTimersByTimeAsync(LET_GO_AFTER_MS - 1)
    expect(letGo).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(letGo).toHaveBeenCalledTimes(1)
  })

  it.each([{ waking: false, suspends: false }, null])(
    'stays connected to any other (%o)',
    async (answer) => {
      vi.mocked(askManager).mockResolvedValue(answer)
      look('hidden')
      await vi.advanceTimersByTimeAsync(LET_GO_AFTER_MS * 2)
      expect(letGo).not.toHaveBeenCalled()
    },
  )

  it('stays connected if somebody came back in time', async () => {
    look('hidden')
    await vi.advanceTimersByTimeAsync(LET_GO_AFTER_MS - 1)
    look('visible')
    await vi.advanceTimersByTimeAsync(LET_GO_AFTER_MS)
    expect(letGo).not.toHaveBeenCalled()
  })
})
