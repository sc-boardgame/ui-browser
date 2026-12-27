/**
 * A recorded game as one seat saw it: the board at the start, then for every step what happened
 * and how the board changed. The server writes it (`GET /admin/replay/{player}`).
 */
import type { PlayerView, RedactedEvent } from 'sc-console/core'

/**
 * `null` unchanged, `[0, value]` replaced, `[1, {field: delta}, [removed]?]` an object,
 * `[2, length, {index: delta}]` an array cut or grown to `length`.
 */
export type JsonDelta =
  | null
  | [0, unknown]
  | [1, Record<string, JsonDelta>]
  | [1, Record<string, JsonDelta>, string[]]
  | [2, number, Record<string, JsonDelta>]

export interface RecordedStep {
  /** The number of the step's last event. */
  seq: number
  actor: string | null
  events: RedactedEvent[]
  delta: JsonDelta
}

export interface Recording {
  format: number
  player: string
  start: PlayerView
  steps: RecordedStep[]
}

export const RECORDING_FORMAT = 1

/** The value after `delta`. Everything unchanged is shared with `before`, which stays as it was. */
export function applyDelta(before: unknown, delta: JsonDelta): unknown {
  if (delta === null) return before
  if (delta[0] === 0) return delta[1]
  if (delta[0] === 1) {
    const after = { ...(before as Record<string, unknown>) }
    for (const [field, change] of Object.entries(delta[1])) {
      after[field] = applyDelta(after[field], change)
    }
    for (const field of delta[2] ?? []) delete after[field]
    return after
  }
  const after = (before as unknown[]).slice(0, delta[1])
  for (const [index, change] of Object.entries(delta[2])) {
    after[Number(index)] = applyDelta(after[Number(index)], change)
  }
  return after
}

/** Every board of the game in order: the start, then one per step. */
export function boardsOf(recording: Recording): PlayerView[] {
  const boards = [recording.start]
  let board: unknown = recording.start
  for (const step of recording.steps) {
    board = applyDelta(board, step.delta)
    boards.push(board as PlayerView)
  }
  return boards
}
