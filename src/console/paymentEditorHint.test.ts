import { describe, expect, it } from 'vitest'
import { costHintLine, createPaymentState, toWire } from 'sc-console/core'
import type { Command, Cost, PaymentOption } from 'sc-console/core'
import { claimsSpecialDiscount, discountHintLine } from './paymentEditorHint'
import { EMPTY_PAYMENT } from 'sc-console/core'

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

// ── PaymentEditor's empty-payment round trip (sc-boardgame/ui-browser#9) ─────────────────────
//
// `PaymentEditor.tsx` seeds its edit state from `createPaymentState(cmd.payment ?? [], options)`
// and its Confirm button always calls `onConfirm(withPayment(cmd, toWire(state)))` — UNCONDITIONALLY,
// no length/emptiness check anywhere (verified by reading the component: the Confirm button is
// disabled by nothing). This exercises the exact PURE core functions the component calls (never a
// DOM render — this repo has no jsdom/@testing-library dependency) to pin that a genuinely EMPTY
// canonical payment (the discounted zero-mineral case) round-trips back to an EMPTY wire array,
// never to a re-suggested nonzero one and never to something that reads as "incomplete."
describe('PaymentEditor\'s empty-payment round trip (issue #9) — the exact core functions the component calls', () => {
  const oneMineralOption: PaymentOption = {
    id: { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 },
    key: 'res-tarsonis-1',
    label: 'Tarsonis area 1',
    type: 'MINERAL',
    workersAlreadyOn: 0,
  }

  it('an EMPTY canonical payment seeds every option at zero, and toWire hands back an EMPTY payment untouched', () => {
    const state = createPaymentState(EMPTY_PAYMENT, [oneMineralOption])
    expect(state.amounts.get(oneMineralOption.key)).toBe(0)
    expect(toWire(state)).toEqual(EMPTY_PAYMENT)
  })

  it('the SAME empty round trip holds for a command that explicitly claims the discount (issue #9\'s own shape)', () => {
    const discounted = cmd({ '@type': 'BuildUnit', useSpecialDiscount: true, payment: EMPTY_PAYMENT })
    expect(claimsSpecialDiscount(discounted)).toBe(true)
    const state = createPaymentState(
      (discounted as unknown as { payment: typeof EMPTY_PAYMENT }).payment,
      [oneMineralOption],
    )
    expect(toWire(state)).toEqual(EMPTY_PAYMENT)
  })
})
