import { describe, expect, it } from 'vitest'
import { costHintLine } from 'sc-console/core'
import type { Command, Cost } from 'sc-console/core'
import { claimsSpecialDiscount, discountHintLine } from './paymentEditorHint'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

describe('claimsSpecialDiscount', () => {
  it('true only when useSpecialDiscount is exactly true', () => {
    expect(claimsSpecialDiscount(cmd({ '@type': 'BuildUnit', useSpecialDiscount: true }))).toBe(true)
  })

  it('false when useSpecialDiscount is false', () => {
    expect(claimsSpecialDiscount(cmd({ '@type': 'BuildUnit', useSpecialDiscount: false }))).toBe(false)
  })

  it('false when the command has no useSpecialDiscount field at all (e.g. MoveUnit)', () => {
    expect(claimsSpecialDiscount(cmd({ '@type': 'MoveUnit' }))).toBe(false)
  })

  it('false for a truthy-but-not-strictly-true value (never coerces)', () => {
    expect(claimsSpecialDiscount(cmd({ '@type': 'BuildUnit', useSpecialDiscount: 1 }))).toBe(false)
  })
})

describe('discountHintLine (sc-boardgame/ui-browser#9)', () => {
  const cost: Cost = { mineral: 2, gas: 1 }

  it('undefined when there is no resolvable cost, even if the command claims the discount', () => {
    const discounted = cmd({ '@type': 'BuildUnit', useSpecialDiscount: true })
    expect(discountHintLine(discounted, undefined)).toBeUndefined()
  })

  it('undefined when the command does not claim the discount, even with a resolvable cost', () => {
    const plain = cmd({ '@type': 'BuildUnit', useSpecialDiscount: false })
    expect(discountHintLine(plain, cost)).toBeUndefined()
  })

  it('undefined for a command type with no useSpecialDiscount field at all', () => {
    expect(discountHintLine(cmd({ '@type': 'MoveUnit' }), cost)).toBeUndefined()
  })

  it('renders costHintLine(cost, true) VERBATIM when the command claims the discount and cost resolves', () => {
    const discounted = cmd({ '@type': 'BuildUnit', useSpecialDiscount: true })
    expect(discountHintLine(discounted, cost)).toBe(costHintLine(cost, true))
    // Pin the actual wording too, so a change to core's phrasing is visible here.
    expect(discountHintLine(discounted, cost)).toContain('special discount')
  })
})
