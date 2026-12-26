/**
 * Blocks a second submit of the same command until the client has fresh legal commands.
 * Commands such as `PassBuildStep` do not name their step, so a double click would skip one.
 */
import type { Command } from 'sc-console/core'
import { useLiveStore } from './liveStore'

/** Upper bound on the block, in case the legal-command refresh never arrives. */
export const REPEAT_BLOCK_MS = 3000

interface Submission {
  key: string
  legal: Command[] | null
  acceptedAt: number | null
}

let last: Submission | null = null

export function isRepeatSubmit(cmd: Command, now = Date.now()): boolean {
  if (last === null || last.key !== JSON.stringify(cmd)) return false
  if (last.acceptedAt === null) return true
  return last.legal === useLiveStore.getState().legal && now - last.acceptedAt < REPEAT_BLOCK_MS
}

/** Records a submit; call the result with whether the server accepted it. */
export function trackSubmit(cmd: Command): (accepted: boolean) => void {
  const submission: Submission = {
    key: JSON.stringify(cmd),
    legal: useLiveStore.getState().legal,
    acceptedAt: null,
  }
  last = submission
  return (accepted) => {
    if (last !== submission) return
    if (accepted) submission.acceptedAt = Date.now()
    else last = null
  }
}

export function resetSubmitGuard(): void {
  last = null
}
