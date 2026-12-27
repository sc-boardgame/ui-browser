import { CatalogIndex } from 'sc-console/core'
import { RECORDING_FORMAT, type Recording } from './recording'
import type { ReplayLink } from './replayLink'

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

async function read<T>(link: ReplayLink, path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${link.managerUrl}/api/replay${path}`, {
      headers: { authorization: `Bearer ${link.ticket}` },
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

export const readGame = (link: ReplayLink) => read<ReplayGame>(link, '')

export async function readCatalog(link: ReplayLink, broodWar: boolean): Promise<CatalogIndex> {
  return new CatalogIndex(await read(link, '/catalog'), { broodWar })
}

export async function readRecording(link: ReplayLink, seat: string): Promise<Recording> {
  const recording = await read<Recording>(link, `/seats/${encodeURIComponent(seat)}`)
  if (recording.format !== RECORDING_FORMAT) throw new ReplayError('unreadable')
  return recording
}
