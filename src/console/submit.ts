/**
 * submit — the PURE submit-result classification the confirm screen drives. Extracted from the
 * component so the accepted / rejected / editable-loop / transport-error / fatal-version
 * branches are unit-tested without a DOM (a fake `{ submit }` is all the test needs).
 */
import { ApiVersionError, formatRejection } from 'sc-console/core'
import type { Command, FmtCtx, SubmitResult } from 'sc-console/core'

export type SubmitOutcome =
  | { kind: 'sent' }
  | { kind: 'reject-editable'; lines: string[] }
  | { kind: 'reject-sticky'; lines: string[] }
  | { kind: 'error'; lines: string[] }
  | { kind: 'fatal'; message: string }

/** What `session.submit` must expose (structural — lets a test fake it with no network). */
export interface SubmitSessionLike {
  submit(cmd: Command | Record<string, unknown>): Promise<SubmitResult>
}

export async function runSubmit(
  session: SubmitSessionLike,
  command: Command,
  editable: boolean,
  fmtCtx: FmtCtx,
): Promise<SubmitOutcome> {
  try {
    const result = await session.submit(command)
    if (result.ok) return { kind: 'sent' }
    const lines = formatRejection(result.rejection, fmtCtx)
    return editable ? { kind: 'reject-editable', lines } : { kind: 'reject-sticky', lines }
  } catch (err) {
    if (err instanceof ApiVersionError) return { kind: 'fatal', message: err.message }
    return { kind: 'error', lines: [`✗ ${(err as Error).message}`] }
  }
}
