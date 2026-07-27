/**
 * buildStepFlow — the Build overlay's step-driven page derivation (Iteration 5, Stream 8 part B,
 * doc `.../iteration5/09-build-overlay-step-flow.md` §1/§2.1). Pure, no React/store access, so it
 * is colocated-tested against hand-built `WirePlayerView` fixtures exactly like `commandBridge.ts`'s
 * matchers.
 *
 * ## §1 — the load-bearing decision
 *
 * The Build overlay's visible PAGE is `Frame.BuildFrame.step`, read straight off the live wire
 * view. There is deliberately no local page counter: three things fall out for free —
 *  1. `BLD-BG-070`'s skip (no base on the active planet ⇒ the frame can open directly at
 *     `UPGRADES`) just works, because the page is whatever the frame says, not "page 1 unless
 *     told otherwise."
 *  2. "Is a base allowed?" is never predicted client-side — passing from `UPGRADES` and reading
 *     back whatever frame (if any) comes next answers it for free (see `BuildPage`'s doc comment).
 *  3. The console and this map overlay can never disagree — both read the same frame off the same
 *     wire view.
 *
 * ## §2.1 — the clearing effect's trigger condition
 *
 * `handleBuildStepChange` is the pure half of the "clear on step change, not on button click"
 * requirement: it only compares the previous and next derived page and fires the clearing actions
 * on an actual difference — deliberately blind to WHERE the change came from (this session's own
 * Next-step click, a step passed from the console, or another of the player's own seats moving the
 * same order). The component wiring it up (`hud/build/BuildOverlay.tsx`) supplies the actions as a
 * plain object so this module never needs to import anything from `hud/**` (forbidden — `live/**`
 * must never import `hud/**`, `src/live/importBoundary.test.ts` rule 2) or `state/**` stores
 * directly; dependency injection keeps the trigger condition testable with no store/React at all.
 *
 * ## The `order.owner` guard (Iteration 5, Stream 8 part C — flagged by part B, resolved here)
 *
 * `wire.state.flow.stack` (`view.state.flow.stack`, per `view.ts`'s own doc comment) is GLOBAL
 * game state, not scoped to the viewer — it is whichever frame the WHOLE GAME is currently
 * resolving, regardless of who is looking. `topFrame(view)` returning a `BuildFrame` therefore
 * does NOT mean it's YOUR `BuildFrame`.
 *
 * Is this reachable? Yes: `hud/bottom/BuildableUnits.tsx`'s "Build" button opens the overlay
 * unconditionally (`useBuildStore.getState().openOverlay`, no gate at all — not on whose turn it
 * is, not on whether the local player has an order of their own in flight). So a player can open
 * their OWN idle Build overlay while a DIFFERENT player's Execution turn is actively resolving that
 * other player's own Build order. Every client shares one re-seeded `wireView` (`liveWiring.ts`'s
 * "one coalesced re-seed", hookup guide §2.4) — so the moment the acting player's `flow.stack`
 * head becomes THEIR `BuildFrame`, every OTHER player's idle overlay would, without this guard,
 * derive that SAME step and silently walk its own page through UNITS → UPGRADES → BASE in lockstep
 * with a game it has no part in — an observed player's build order paging a bystander's own modal.
 *
 * `OrderId.owner` (`ids.ts`) is the fact that closes this: `BuildFrame.order.owner` is public (an
 * `OrderId`'s owner/type/index identity is never redacted — only which PLANET a face-down order
 * sits on is withheld, per `PLAN-BG-060`/`docs/architecture.md §6`, an entirely different
 * memory element). `buildPageForStep` now requires `top.order.owner === view.player` (`view.player`
 * is the VIEWER's own id, always present and un-redacted) before returning a page at all — a
 * `BuildFrame` open for anyone else's order derives `null`, the same "no page" result as no
 * `BuildFrame` being open at all. This costs one extra `if`, mirrors `viewerOwnsTopOrder`'s own
 * "compare against `view.player`" shape in `commandBridge.ts`, and needs no client-side rulebook —
 * it's reading a public field the wire already provides, never guessing intent.
 */
import { topFrame } from 'sc-console/core'
import type { PlayerView as WirePlayerView } from 'sc-console/core'

/** The Build overlay's three sub-step pages — verbatim the engine's own `BuildStep` enum values
 *  (`UNITS` → `UPGRADES` → `BASE`, `BLD-BG-020`/`BLD-BG-030`). No fourth "no page" member: absence
 *  of a page is represented by `buildPageForStep` returning `null`, not a member of this type — so
 *  a component reading `BuildPage` can never treat "no frame" as if it were a real page. */
export type BuildPage = 'UNITS' | 'UPGRADES' | 'BASE'

/**
 * The Build overlay's current page, derived from the live wire view — `null` when there is no
 * open `BuildFrame` right now (either the player never opened one, or the last `PassBuildStep`
 * closed the order). `topFrame` is used rather than a `findFrame` scan because only the innermost,
 * currently-resolving frame can ever be a `BuildFrame` awaiting THIS player's next Build command
 * (mirrors `matchBuildUnitDrop`'s own `topFrame` read).
 */
export function buildPageForStep(view: WirePlayerView): BuildPage | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'BuildFrame') return null
  // See this module's header: `flow.stack` is global, so a `BuildFrame` at the top of the stack
  // may belong to a DIFFERENT player's own Build order. Only ever derive a page for YOUR OWN.
  if (top.order.owner !== view.player) return null
  return top.step
}

/**
 * Whether the currently open `BuildFrame` (the viewer's OWN, same ownership guard as
 * `buildPageForStep`) is a SPECIAL Build order, and whether its one-resource `SPO-BG-060` discount
 * has already been claimed this order — sc-boardgame/ui-browser#9: nothing in the Build overlay
 * told the player a special order was even in play, let alone whether the discount was still
 * available. Both fields (`order.special`, `specialDiscountUsed`) are already on the wire
 * `BuildFrame` (M10.4) — this is purely a read, no client-side rule. `null` under the exact same
 * conditions `buildPageForStep` returns `null` (no open frame, or it isn't the viewer's own), so a
 * caller can gate rendering on `page !== null` and this together without them ever disagreeing.
 */
export interface BuildSpecialOrderInfo {
  special: boolean
  discountUsed: boolean
}

export function buildSpecialOrderInfo(view: WirePlayerView): BuildSpecialOrderInfo | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'BuildFrame') return null
  if (top.order.owner !== view.player) return null
  return { special: top.order.special, discountUsed: top.specialDiscountUsed }
}

/** What the §2.1 clearing effect needs to invoke — supplied by the caller so this module stays
 *  free of any `hud/**`/`state/**` store import (see the module header). */
export interface BuildStepClearActions {
  clearItems: () => void
  clearPending: () => void
  clearStaging: () => void
}

/**
 * Runs the §2.1 clearing sequence (cart → pending placement → staged-payment workers) exactly when
 * the derived page actually CHANGED, and reports whether it fired so the caller can layer its own
 * "no frame came back ⇒ close the overlay" decision on top (§1) without duplicating the comparison.
 * `prevPage === nextPage` (including `null === null`, the "never had a page, still don't" case) is
 * a no-op — deliberately so a fresh mount/reopen with an already-composed cart doesn't wipe it
 * (`buildStore.openOverlay`'s own "cart deliberately NOT cleared on open" contract).
 */
export function handleBuildStepChange(
  prevPage: BuildPage | null,
  nextPage: BuildPage | null,
  actions: BuildStepClearActions,
): boolean {
  if (prevPage === nextPage) return false
  actions.clearItems()
  actions.clearPending()
  actions.clearStaging()
  return true
}

/**
 * The Build overlay's open/close reaction to a step transition (Iteration 6, Stream D1, docs
 * `.../iteration6/06-build-resource-modal-fixes.md` §1.2) — a pure function of the previous/next
 * derived page plus whether `handleBuildStepChange` reports a REAL transition (`changed`), so
 * `hud/build/BuildOverlay.tsx` can derive both halves of the lifecycle from the exact same two
 * observations without a second, differently-shaped condition:
 *
 *  - `'close'` — a real transition landed on "no page" (the order closed). This is doc 09 §1's
 *    existing rule, unchanged by this addition — just given a name here so both halves read the
 *    same way at the call site.
 *  - `'open'`  — a real transition moved FROM "no page" TO some page: a fresh Build order just
 *    opened for this viewer. **Steady state never returns `'open'`** — dismissing the overlay with
 *    its own `×` while the order stays open does not change `nextPage` (it is still whatever step
 *    the frame is on), so `changed` is `false` and this returns `'none'`. That is the property that
 *    keeps the overlay dismissible: an auto-open must fire only on the transition itself, never on
 *    every render while the order remains open, or the `×` would be unable to keep it closed.
 *  - `'none'`  — anything else: a page-to-page transition (e.g. `UNITS` → `UPGRADES`, which the
 *    Next-step button already drives without needing the overlay to reopen), or no transition at
 *    all — including the case `prevPageRef` exists to prevent: mounting onto an ALREADY-open Build
 *    step. `prevPageRef` is seeded with the first observed page (not `null`), so on that first
 *    render `prevPage === nextPage` and `changed` is `false` before this function ever sees it. One
 *    documented consequence: a player who reloads the browser mid-Build-order will NOT get an
 *    auto-open (the reload's first render has nothing to compare against). That is an accepted
 *    trade-off, not an oversight — the Build button still opens the overlay manually, and
 *    reopening a modal out from under someone mid-reload would be its own annoyance — and it is
 *    pinned by a test here rather than left for the next reader to "fix" into a spring-back bug.
 */
export type BuildOverlayLifecycleAction = 'open' | 'close' | 'none'

export function buildOverlayLifecycleAction(
  prevPage: BuildPage | null,
  nextPage: BuildPage | null,
  changed: boolean,
): BuildOverlayLifecycleAction {
  if (!changed) return 'none'
  if (nextPage === null) return 'close'
  if (prevPage === null) return 'open'
  return 'none'
}
