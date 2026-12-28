import { loadConnection } from './connectionConfig'

/** `fetch` as this seat, for the few calls to the game server that don't go through the session. */
export function seatFetch(player: string | null, fetchImpl: typeof fetch = fetch): typeof fetch {
  const token = loadConnection().seats.find((seat) => seat.player === player)?.token
  return (input, init) => {
    const headers = new Headers(init?.headers)
    if (token !== undefined) headers.set('Authorization', `Bearer ${token}`)
    return fetchImpl(input, { ...init, headers })
  }
}
