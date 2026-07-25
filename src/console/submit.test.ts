import { describe, expect, it } from 'vitest'
import { ApiVersionError } from 'sc-console/core'
import type { Command, FmtCtx, Rejection, SubmitResult } from 'sc-console/core'
import { runSubmit } from './submit'
import type { SubmitSessionLike } from './submit'

const fmtCtx: FmtCtx = { viewer: 'player1', catalog: undefined }
const command = { '@type': 'BuildWorkers', player: 'player1' } as unknown as Command

const rejection: Rejection = {
  '@kind': 'NotYourTurn',
  rule: 'R-TURN-1',
  expected: 'player2',
  actual: 'player1',
} as unknown as Rejection

function fakeSession(behavior: () => Promise<SubmitResult>): SubmitSessionLike {
  return { submit: () => behavior() }
}

describe('runSubmit', () => {
  it('returns "sent" for an accepted command (never re-prints events)', async () => {
    const session = fakeSession(async () => ({ ok: true, events: [] }))
    const out = await runSubmit(session, command, true, fmtCtx)
    expect(out.kind).toBe('sent')
  })

  it('loops back to the editor for a rejected EDITABLE command', async () => {
    const session = fakeSession(async () => ({ ok: false, rejection }))
    const out = await runSubmit(session, command, true, fmtCtx)
    expect(out.kind).toBe('reject-editable')
    if (out.kind !== 'reject-editable') throw new Error('expected reject-editable')
    expect(out.lines).toHaveLength(3) // formatRejection's headline / explanation / rule block
    expect(out.lines[0]).toContain('NotYourTurn')
    expect(out.lines[2]).toContain('R-TURN-1')
  })

  it('makes a non-editable rejection a one-shot sticky back at the menu', async () => {
    const session = fakeSession(async () => ({ ok: false, rejection }))
    const out = await runSubmit(session, command, false, fmtCtx)
    expect(out.kind).toBe('reject-sticky')
    if (out.kind !== 'reject-sticky') throw new Error('expected reject-sticky')
    expect(out.lines[0]).toContain('Rejected')
  })

  it('maps an ApiVersionError to the fatal blocking case', async () => {
    const session = fakeSession(async () => {
      throw new ApiVersionError(2, 3)
    })
    const out = await runSubmit(session, command, true, fmtCtx)
    expect(out.kind).toBe('fatal')
    if (out.kind !== 'fatal') throw new Error('expected fatal')
    expect(out.message).toContain('apiVersion')
  })

  it('surfaces any other transport throw as a one-shot error notice', async () => {
    const session = fakeSession(async () => {
      throw new Error('cannot reach server')
    })
    const out = await runSubmit(session, command, true, fmtCtx)
    expect(out.kind).toBe('error')
    if (out.kind !== 'error') throw new Error('expected error')
    expect(out.lines[0]).toContain('cannot reach server')
  })

  // M10.1: two new rejection kinds (BuildingLevelSkipped, InvalidTechRequiredUnitDestroyCost)
  // flow through `formatRejection` for free — no bespoke handling needed here, just confirming
  // they render rather than falling through to an "unknown rejection" path.
  it.each([
    { '@kind': 'BuildingLevelSkipped', rule: 'R-BLD-1', track: 'Supply', currentLevel: 1, attemptedLevel: 3 },
    {
      '@kind': 'InvalidTechRequiredUnitDestroyCost',
      rule: 'R-BLD-2',
      requiredType: 'high-templar',
      requiredCount: 2,
    },
  ])('formats the new M10.1 rejection kind $@kind', async (rej) => {
    const session = fakeSession(async () => ({ ok: false, rejection: rej as unknown as Rejection }))
    const out = await runSubmit(session, command, false, fmtCtx)
    expect(out.kind).toBe('reject-sticky')
    if (out.kind !== 'reject-sticky') throw new Error('expected reject-sticky')
    expect(out.lines[0]).toContain(rej['@kind'])
    expect(out.lines.some((l) => l.includes(rej.rule))).toBe(true)
  })
})
