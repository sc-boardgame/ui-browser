import { CatalogIndex } from 'sc-console/core'
import { managerUrl } from '../platform/runtimeConfig'
import { withoutTrailingSlashes } from '../platform/url'
import { RECORDING_FORMAT, type Recording } from './recording'

/** `GET /api/replay` of the manager. */
export interface ReplayGame {
  displayName: string
  players: { playerId: string; name: string | null }[]
  /** The seats this link opens; the first is shown first. */
  seats: string[]
  /** False when only the beginning could be played again with today's rules. */
  whole: boolean
}

export type ReplayProblem = 'expired' | 'unreachable' | 'unreadable'

export class ReplayError extends Error {
  readonly problem: ReplayProblem

  constructor(problem: ReplayProblem) {
    super(`The replay is ${problem}`)
    this.problem = problem
  }
}

async function read<T>(ticket: string, path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${withoutTrailingSlashes(managerUrl())}/api/replay${path}`, {
      headers: { authorization: `Bearer ${ticket}` },
    })
  } catch {
    throw new ReplayError('unreachable')
  }
  if (response.status === 401 || response.status === 403 || response.status === 404) {
    throw new ReplayError('expired')
  }
  if (!response.ok) throw new ReplayError('unreachable')
  try {
    return (await response.json()) as T
  } catch {
    throw new ReplayError('unreadable')
  }
}

export const readGame = (ticket: string) => read<ReplayGame>(ticket, '')

export async function readCatalog(ticket: string, broodWar: boolean): Promise<CatalogIndex> {
  return new CatalogIndex(await read(ticket, '/catalog'), { broodWar })
}

export async function readRecording(ticket: string, seat: string): Promise<Recording> {
  const seatNumber = Number(/^player(\d{1,2})$/.exec(seat)?.[1])
  if (!seatNumber) throw new ReplayError('unreadable')
  const recording = await read<Recording>(ticket, `/seats/player${seatNumber}`)
  if (recording.format !== RECORDING_FORMAT) throw new ReplayError('unreadable')
  return recording
}
