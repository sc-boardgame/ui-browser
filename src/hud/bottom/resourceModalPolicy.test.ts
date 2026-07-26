import { describe, expect, it } from 'vitest'
import {
  RESOURCE_MODAL_LIVE_HINT,
  RESOURCE_MODAL_STAGING_HINT,
  resourceModalMode,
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
      "workers are assigned when paying for builds — see the console's payment step",
    )
  })
})

describe('RESOURCE_MODAL_STAGING_HINT', () => {
  it('is the exact doc 03 §4 wording', () => {
    expect(RESOURCE_MODAL_STAGING_HINT).toBe('drag workers onto resources to pay for this build')
  })
})
