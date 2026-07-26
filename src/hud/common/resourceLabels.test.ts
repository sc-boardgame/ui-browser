import { describe, expect, it } from 'vitest'
import { RESOURCE_LABEL } from './resourceLabels'

describe('RESOURCE_LABEL — terminology guardrail (Iteration 4, doc 03 §2)', () => {
  it('calls the blue resource "Minerals", never the old capitalized name', () => {
    expect(RESOURCE_LABEL.crystal).toBe('Minerals')
  })

  it('keeps "Gas" as-is', () => {
    expect(RESOURCE_LABEL.gas).toBe('Gas')
  })
})
