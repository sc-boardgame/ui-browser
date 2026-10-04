import { describe, expect, it } from 'vitest'
import {
  isSevereForceMineOutcome,
  RESOURCE_MODAL_LIVE_HINT,
  RESOURCE_MODAL_STAGING_HINT,
  resourceModalMode,
  stagingForceMineHint,
  workerDropRefusal,
} from './resourceModalPolicy'

describe('resourceModalMode — doc 03 §4 table, all four cells', () => {
  it('isLive=false, buildOpen=false → mock', () => {
    expect(resourceModalMode(false, false)).toBe('mock')
  })

  it('isLive=false, buildOpen=true → mock (mock mode is untouched by the build overlay)', () => {
    expect(resourceModalMode(false, true)).toBe('mock')
  })

  it('isLive=true, buildOpen=false → readonly', () => {
    expect(resourceModalMode(true, false)).toBe('readonly')
  })

  it('isLive=true, buildOpen=true → staging', () => {
    expect(resourceModalMode(true, true)).toBe('staging')
  })
})

describe('RESOURCE_MODAL_LIVE_HINT', () => {
  it('is the exact doc 04 §4.3 wording', () => {
    expect(RESOURCE_MODAL_LIVE_HINT).toBe(
      'workers are assigned when paying for builds — open the Build overlay to stage them',
    )
  })
})

describe('RESOURCE_MODAL_STAGING_HINT', () => {
  it('is the exact doc 03 §4 wording', () => {
    expect(RESOURCE_MODAL_STAGING_HINT).toBe('drag workers onto resources to pay for this build')
  })
})

// --- force-mine consequence hint (sc-boardgame/ui-browser#9) ---
describe('stagingForceMineHint', () => {
  it('is undefined outside staging mode, regardless of outcome', () => {
    expect(stagingForceMineHint('mock', 'DOUBLE_FORCE_MINE_FULL_DEPLETE')).toBeUndefined()
    expect(stagingForceMineHint('readonly', 'ILLEGAL')).toBeUndefined()
  })

  it('is undefined in staging mode for a NORMAL outcome — nothing special to say', () => {
    expect(stagingForceMineHint('staging', 'NORMAL')).toBeUndefined()
  })

  it('is undefined in staging mode when the outcome itself is undefined (capacity unknown)', () => {
    expect(stagingForceMineHint('staging', undefined)).toBeUndefined()
  })

  it('has a distinct hint for SINGLE_FORCE_MINE', () => {
    expect(stagingForceMineHint('staging', 'SINGLE_FORCE_MINE')).toBe(
      'force mine — card will be partially depleted',
    )
  })

  it('has a distinct hint for DOUBLE_FORCE_MINE_FULL_DEPLETE', () => {
    expect(stagingForceMineHint('staging', 'DOUBLE_FORCE_MINE_FULL_DEPLETE')).toBe(
      'force mine — FULL DEPLETE (card destroyed)',
    )
  })

  it('has a distinct hint for ILLEGAL', () => {
    expect(stagingForceMineHint('staging', 'ILLEGAL')).toBe('illegal — will be rejected')
  })
})

describe('isSevereForceMineOutcome', () => {
  it('is false for undefined/NORMAL/SINGLE_FORCE_MINE', () => {
    expect(isSevereForceMineOutcome(undefined)).toBe(false)
    expect(isSevereForceMineOutcome('NORMAL')).toBe(false)
    expect(isSevereForceMineOutcome('SINGLE_FORCE_MINE')).toBe(false)
  })

  it('is true for DOUBLE_FORCE_MINE_FULL_DEPLETE and ILLEGAL', () => {
    expect(isSevereForceMineOutcome('DOUBLE_FORCE_MINE_FULL_DEPLETE')).toBe(true)
    expect(isSevereForceMineOutcome('ILLEGAL')).toBe(true)
  })
})

describe('workerDropRefusal', () => {
  it('refuses any drop once the pool is empty', () => {
    expect(workerDropRefusal(0, 'NORMAL', false)).toBe('No workers left in the pool.')
  })

  it('refuses an illegal placement, worded for permanent and planet fields', () => {
    expect(workerDropRefusal(3, 'ILLEGAL', true)).toMatch(/can't be force mined/)
    expect(workerDropRefusal(3, 'ILLEGAL', false)).toMatch(/No more workers fit/)
  })

  it('allows normal placements and force mines', () => {
    expect(workerDropRefusal(3, 'NORMAL', false)).toBeUndefined()
    expect(workerDropRefusal(3, 'SINGLE_FORCE_MINE', false)).toBeUndefined()
    expect(workerDropRefusal(3, 'DOUBLE_FORCE_MINE_FULL_DEPLETE', false)).toBeUndefined()
  })
})
