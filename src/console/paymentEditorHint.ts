/**
 * paymentEditorHint — the pure "should `PaymentEditor` show the SPO-BG-060 discount hint"
 * derivation (sc-boardgame/ui-browser#9). Extracted out of `PaymentEditor.tsx` into its own
 * module for the same reason `contextBanner.ts`/`screenBuilders.ts`/`menuNav.ts` were: this repo
 * has no jsdom/`@testing-library` dependency (`vite.config.ts`'s default `node` test environment),
 * so a React component's logic must live in a plain function to be unit-tested at all.
 *
 * Mirrors the sibling terminal client's own derivation EXACTLY — `../ui-console/src/tui/editors.ts`
 * (`runPaymentEditor`): `SPO-BG-060`'s discount is claimed EXPLICITLY, by the command's own
 * `useSpecialDiscount` field, so the hint reads it off the command and nothing else. Before this
 * fix, `legal-commands` hardcoded `useSpecialDiscount: false` on every construction command, so the
 * discounted wording never showed anywhere — a separate, now-fixed, server-side bug
 * (sc-boardgame/ui-browser#9). This module reuses `sc-console/core`'s own `costHintLine` verbatim —
 * no wording is reimplemented here, only the "does this command even claim the discount" read.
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
 * derivation does, never a false "need 0"), or `command` doesn't itself claim the discount. Wording
 * is `costHintLine(cost, true)` VERBATIM, never reimplemented — the same function
 * `ui-console/src/tui/editors.ts`'s `runPaymentEditor` calls for the identical case.
 */
export function discountHintLine(command: Command, cost: Cost | undefined): string | undefined {
  if (!cost || !claimsSpecialDiscount(command)) return undefined
  return costHintLine(cost, true)
}
