/**
 * refreshPolicy — the PURE seq-guard predicate behind `DoMenu`'s event-driven auto-refresh.
 * Extracted next to `menuNav.ts`, following this repo's "pure module + test" convention (mirrors
 * `hud/common/modalDismissPolicy.ts`), so the guard logic is unit-tested without mounting
 * `DoMenu` or touching React.
 * - `'menu'` — rebuilds IN PLACE, preserving the drilled-down path (`DoMenu`'s `refreshStale`).
 * - `'empty'` — re-OPENS from the root (`DoMenu`'s `openMenu`), since there is no path to
 *   preserve on the "Nothing to do" screen.
 * - `'button'`/`'loading'`: no tree is being shown yet — nothing to keep in sync.
 * - `'confirm'`: yanking the menu out from under a user mid-confirm is worse than staleness
 *   (`ConfirmSend` already handles a stale command via its own rejection path).
 */

/** The screen kinds this predicate distinguishes between — a structural subset of `DoMenu`'s own
 *  `Screen['kind']` union, kept separate so this module has zero React/component imports (any
 *  string literal type assignable to `DoMenu`'s `screen.kind` satisfies this by structural
 *  typing). */
export type RefreshableScreenKind = 'button' | 'loading' | 'empty' | 'menu' | 'confirm'

/**
 * Whether `DoMenu`'s staleness effect should re-fetch right now.
 * - `false` for any screen kind other than `'menu'`/`'empty'`.
 * - `false` while either seq is `undefined` (nothing built yet, or no event observed yet) — an
 *   unguarded effect here would fire on mount before there's anything meaningful to compare.
 * - `true` only once `lastSeq` has actually advanced past `builtAtSeq` — the guard that stops an
 *   ungated effect on `lastSeq` from re-fetching on every event of every seat.
 */
export function shouldAutoRefresh(
  screenKind: RefreshableScreenKind,
  lastSeq: number | undefined,
  builtAtSeq: number | undefined,
): boolean {
  if (screenKind !== 'menu' && screenKind !== 'empty') return false
  if (lastSeq === undefined || builtAtSeq === undefined) return false
  return lastSeq !== builtAtSeq
}
