import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveConnection } from './connectionConfig'
import { seatFetch } from './seatFetch'

function storage(): Storage {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as Storage
}

async function headersSentAs(player: string | null): Promise<Headers> {
  const sent = vi.fn<typeof fetch>(async () => new Response())
  await seatFetch(player, sent)('https://game.example.com/api/bug-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  })
  expect(sent.mock.calls[0]![1]?.method).toBe('POST')
  return sent.mock.calls[0]![1]!.headers as Headers
}

describe('seatFetch', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('identifies the seat and keeps what the caller sent', async () => {
    vi.stubGlobal('localStorage', storage())
    saveConnection({
      baseUrl: 'https://game.example.com',
      seats: [
        { player: 'player1', token: 'one' },
        { player: 'player2', token: 'two' },
      ],
    })

    const headers = await headersSentAs('player2')
    expect(headers.get('Authorization')).toBe('Bearer two')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('sends no seat when there is none', async () => {
    vi.stubGlobal('localStorage', storage())
    expect((await headersSentAs('player1')).has('Authorization')).toBe(false)
    expect((await headersSentAs(null)).has('Authorization')).toBe(false)
  })
})
