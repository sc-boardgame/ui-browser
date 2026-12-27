import { describe, expect, it, vi } from 'vitest'
import { REPLAY_STORAGE_KEY, takeReplayLink } from './replayLink'

const TICKET = 'T'.repeat(43)
const LINK = `#t=${TICKET}`

function memoryStore(): Storage {
  const values = new Map<string, string>()
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
  } as Storage
}

describe('takeReplayLink', () => {
  it('leaves every other address alone', () => {
    const replaceUrl = vi.fn()
    const env = { path: '/play/join', fragment: LINK, store: memoryStore(), replaceUrl }
    expect(takeReplayLink(env)).toEqual({ kind: 'none' })
    expect(replaceUrl).not.toHaveBeenCalled()
  })

  it('takes the ticket out of the address bar and keeps it for a reload', () => {
    const store = memoryStore()
    const replaceUrl = vi.fn()
    expect(takeReplayLink({ path: '/play/replay', fragment: LINK, store, replaceUrl })).toEqual({
      kind: 'replay',
      ticket: TICKET,
    })
    expect(replaceUrl).toHaveBeenCalledWith('/play/replay')
    expect(takeReplayLink({ path: '/play/replay', fragment: '', store, replaceUrl })).toEqual({
      kind: 'replay',
      ticket: TICKET,
    })
  })

  it.each([
    ['no ticket', '#b=x'],
    ['an unreadable ticket', '#t=%3Cscript%3E'],
  ])('refuses %s, and still clears the address bar', (_what, fragment) => {
    const store = memoryStore()
    const replaceUrl = vi.fn()
    expect(takeReplayLink({ path: '/replay', fragment, store, replaceUrl }).kind).toBe('failed')
    expect(replaceUrl).toHaveBeenCalledWith('/replay')
    expect(store.getItem(REPLAY_STORAGE_KEY)).toBeNull()
  })

  it('works without storage', () => {
    const env = { path: '/replay', store: null, replaceUrl: () => {} }
    expect(takeReplayLink({ ...env, fragment: LINK }).kind).toBe('replay')
    expect(takeReplayLink({ ...env, fragment: '' }).kind).toBe('failed')
  })
})
