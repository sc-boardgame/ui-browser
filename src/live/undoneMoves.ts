import type { LoggedEvent } from 'sc-console/core'

/** The log without the moves that were undone. `UndoPointSet` leads the events of every move that
 *  can be; `events` are in the order they happened. */
export function withoutUndoneMoves(events: readonly LoggedEvent[]): readonly LoggedEvent[] {
  if (!events.some((e) => e.event['@kind'] === 'MoveUndone')) return events
  const kept: LoggedEvent[] = []
  let starts: number[] = []
  for (const entry of events) {
    const kind = entry.event['@kind']
    if (kind === 'MoveUndone') {
      kept.length = starts.pop() ?? kept.length
      continue
    }
    if (kind === 'UndoPointSet') starts.push(kept.length)
    if (kind === 'UndoPointsCleared') starts = []
    kept.push(entry)
  }
  return kept
}
