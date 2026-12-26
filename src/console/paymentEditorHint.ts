/**
 * paymentEditorHint — the pure "should `PaymentEditor` show the SPO-BG-060 discount hint"
 * derivation (sc-boardgame/ui-browser#9). Extracted out of `PaymentEditor.tsx` into its own
 * module for the same reason `contextBanner.ts`/`screenBuilders.ts`/`menuNav.ts` were: this repo
 * has no jsdom/`@testing-library` dependency (`vite.config.ts`'s default `node` test
 * environment), so a React component's logic must live in a plain function to be unit-tested at
 * all.
 */
import { costHintLine } from 'sc-console/core'
import type { Command, Cost } from 'sc-console/core'

/** Whether `command` claims the special-order discount (`useSpecialDiscount === true`). Every
 *  command type without that field (most of them) simply isn't special — this never throws and
 *  never assumes the field exists. */
export function claimsSpecialDiscount(command: Command): boolean {
  return (command as unknown as { useSpecialDiscount?: boolean }).useSpecialDiscount === true
}

/**
 * The discount hint line for `PaymentEditor`'s tally header, or `undefined` when there's nothing
 * honest to say — no resolvable `cost` (falls back the same way `PaymentEditor.tsx`'s own `cost`
 * derivation does, never a false "need 0"), or `command` doesn't itself claim the discount.
 */
export function discountHintLine(command: Command, cost: Cost | undefined): string | undefined {
  if (!cost || !claimsSpecialDiscount(command)) return undefined
  return costHintLine(cost, true)
}
