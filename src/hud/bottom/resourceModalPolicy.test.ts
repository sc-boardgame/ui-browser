import { describe, expect, it } from 'vitest'
import { RESOURCE_MODAL_LIVE_HINT, resourceModalDndDisabled } from './resourceModalPolicy'

describe('resourceModalDndDisabled', () => {
  it('is disabled in live mode', () => {
    expect(resourceModalDndDisabled(true)).toBe(true)
  })

  it('is enabled (not disabled) in mock mode — the modal is untouched', () => {
    expect(resourceModalDndDisabled(false)).toBe(false)
  })
})

describe('RESOURCE_MODAL_LIVE_HINT', () => {
  it('is the exact doc 04 §4.3 wording', () => {
    expect(RESOURCE_MODAL_LIVE_HINT).toBe(
      "workers are assigned when paying for builds — see the console's payment step",
    )
  })
})
