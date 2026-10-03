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
 * ## §2.1 — the step-change effect's trigger condition
 *
 * `handleBuildStepChange` is the pure half of the "react to a step change, not to a button click"
 * requirement: it only compares the previous and next derived page and fires its action on an
 * actual difference — deliberately blind to WHERE the change came from (this session's own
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
 * memory element). `overlayPageForFrame` requires `top.order.owner === view.player` (`view.player`
 * is the VIEWER's own id, always present and un-redacted) before returning a page at all — a
 * `BuildFrame`/`ResearchFrame` open for anyone else's order derives `null`, the same "no page"
 * result as no such frame being open at all. This costs one extra `if` per frame kind, mirrors
 * `viewerOwnsTopOrder`'s own "compare against `view.player`" shape in `commandBridge.ts`, and needs
 * no client-side rulebook — it's reading a public field the wire already provides, never guessing
 * intent.
 *
 * ## Iteration 6, Stream H1 (doc `.../iteration6/10-technology-purchase.md` §2) — `BuildPage` widens
 * to `OverlayPage`
 *
 * The overlay stopped being Build-only: a Research order's own `TECHNOLOGY` step drives the same
 * overlay through the same page-cursor mechanism. `overlayPageForFrame` is the generalization of
 * the function above this section used to be — it now reads EITHER a `BuildFrame` (verbatim, same
 * three steps, same owner guard) OR a `ResearchFrame` (new: only its `TECHNOLOGY` step maps to a
 * page; `COMBAT_CARDS` and `SPECIAL_CAPABILITY` have no purchasing UI and must keep deriving `null`
 * — see doc 10 §2.2's three preserved invariants). `BuildPage`/`buildPageForStep` are kept as
 * byte-identical deprecated aliases SOLELY so `buildStepFlow.test.ts`'s pre-existing, pinned cases
 * (doc `.../iteration6/05-milestones-testing-acceptance.md` §1's "own reviewable commit with the
 * existing cases untouched") keep compiling and passing with zero edits — every new call site
 * (`liveReact.useOverlayPage`, `BuildOverlay.tsx`, `BuildingModal.tsx`) uses the new names. Do not
 * add further consumers of the deprecated names.
 *
 * ## Iteration 6, Stream I-a (doc `.../iteration6/11-strategy-payment.md` §2–§4) — the Industrial
 * Strategy payment: a THIRD frame kind, and a guard shaped differently from the other two
 *
 * A `RegroupingFrame` at `step === 'DESTROY_BASES_AND_TRANSPORTS'` drives its own page,
 * `'STRATEGY'`, whenever `pendingStrategyChoices` (a roster of players who still owe their
 * Strategy-card choice this Regrouping Phase, computed once at phase-open) names the viewer. This
 * is deliberately a **roster membership test, not an `order.owner` test** — a `RegroupingFrame`
 * carries no `order` field at all (it isn't driven by any one player's order the way a
 * `BuildFrame`/`ResearchFrame` is; every player with a pending Strategy card gets asked in
 * sequence), so `top.order.owner === view.player` cannot even be written here. Per
 * `api-reference.md:373-374`, Regrouping Steps 1–7 themselves wait on this choice being answered —
 * the overlay auto-opening for `'STRATEGY'` (via the SAME `buildOverlayLifecycleAction` machinery
 * below) is therefore not merely a convenience, it is the ONLY surface that can unblock the phase
 * once the console redirect option was ruled out (README §5, decision 5).
 *
 * ### CORRECTION (iteration6 integration fix — two-surfaces defect) — roster membership alone is
 * NOT enough to gate this page
 *
 * The paragraph above is half right and half wrong, found only once part two's Commands area
 * (doc 07 §4(b)) and this page were integrated together. `pendingStrategyChoices` is a SINGLE
 * roster shared by all three Strategy-choice commands (`EventCardDecider.strategyChoiceRoster`
 * OR's together `OffersConquestPointForResourceCostAtRegroupingOpen` (Industrial),
 * `OffersEventCardDrawAtRegroupingOpen` (Progressive) and `OffersCombatCardRecoveryAtRegroupingOpen`
 * (Specialized)) — it means "this player owes *some* Strategy decision," never "owes the Industrial
 * one specifically." A player holding only a Specialized Strategy card IS on the roster, yet
 * `legalUseIndustrialStrategy` for them returns nothing (`LegalCommandGenerator.java:2390-2415`
 * requires the effect-specific match too). Gating `'STRATEGY'` on roster membership alone therefore
 * used to auto-open this page for that player with `useIndustrialStrategyPayment()` (`liveReact.ts`)
 * resolving to `null` — a page that opens itself and has nothing on it (`StrategyPage`'s own
 * "no Strategy choice owed right now" branch, `hud/build/BuildingModal.tsx`), while their REAL
 * pending decision (`UseSpecializedStrategy`) sat in the Commands-area bar the whole time.
 *
 * `overlayPageForFrame` now takes a second, OPTIONAL `legal` parameter and — for the `'STRATEGY'`
 * branch only — additionally requires `matchUseIndustrialStrategy(legal).candidates.length > 0`:
 * a presence-check over `legal` (README §4's standing rule), reusing `commandBridge.ts`'s own
 * matcher rather than re-deriving which Strategy kind is pending from the roster or the card's
 * effect type. `legal` defaults to `[]` so every pre-existing `BuildFrame`/`ResearchFrame` call site
 * (none of which reads `legal` at all) is unaffected; `useOverlayPage()` (`liveReact.ts`) always
 * passes the real one.
 */
import { topFrame } from 'sc-console/core'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
// integration-fix CORRECTION (this module's header): the `'STRATEGY'` page's gate needs a
// presence-check over `legal` for `UseIndustrialStrategy` specifically, on top of the roster
// membership test — reusing `commandBridge.ts`'s own matcher rather than re-deriving which
// Strategy kind is pending.
import { matchUseIndustrialStrategy } from './commandBridge'

/**
 * The overlay's page. `UNITS`/`UPGRADES`/`BASE` are verbatim the engine's own `BuildStep` enum
 * values (`BLD-BG-020`/`BLD-BG-030`); `TECHNOLOGY` is the Research order's own purchasing step
 * (`ResearchStep`, Iteration 6 Stream H). `STRATEGY` is the Industrial Strategy card's payment,
 * driven by a `RegroupingFrame` rather than any player's own order (Iteration 6 Stream I-a, doc
 * `.../iteration6/11-strategy-payment.md` §4) — see this module's header for the roster-membership
 * guard that page uses instead of the `order.owner` check the other three share. No fifth "no
 * page" member: absence of a page is represented by `overlayPageForFrame` returning `null`, never a
 * member of this union — so a component reading `OverlayPage` can never treat "no frame" as if it
 * were a real page.
 */
export type OverlayPage = 'UNITS' | 'UPGRADES' | 'BASE' | 'TECHNOLOGY' | 'STRATEGY'

/** @deprecated Byte-identical alias for `OverlayPage`, kept only so `buildStepFlow.test.ts`'s
 *  pre-existing cases compile unmodified (see this module's header, Iteration 6 Stream H1). New
 *  code should reference `OverlayPage` directly. */
export type BuildPage = OverlayPage

/**
 * The overlay's current page, derived from the live wire view — `null` when there is no open
 * `BuildFrame`/`ResearchFrame` awaiting this player's next command right now (the player never
 * opened one, the last `PassBuildStep`/`PassResearchStep`/purchase closed the order, or the open
 * frame belongs to someone else — see the owner guard below). `topFrame` is used rather than a
 * `findFrame` scan because only the innermost, currently-resolving frame can ever be awaiting THIS
 * player's next command (mirrors `matchBuildUnitDrop`'s own `topFrame` read).
 *
 * Four invariants, each load-bearing (doc `.../iteration6/10-technology-purchase.md` §2.2; the
 * fourth added by doc `.../iteration6/11-strategy-payment.md` §4):
 *  1. **The `order.owner === view.player` guard applies to `BuildFrame`/`ResearchFrame`.**
 *     `flow.stack` is global — a frame on top may belong to a DIFFERENT player's order. Skipping
 *     this guard for `ResearchFrame` would open the overlay on an opponent's research turn.
 *  2. **`topFrame`, not `findFrame`** — see above.
 *  3. **`COMBAT_CARDS` and `SPECIAL_CAPABILITY` return `null`.** Neither Research step has
 *     purchasing UI: `COMBAT_CARDS` is the Commands-area prompt (doc 07 §4) and
 *     `SPECIAL_CAPABILITY` is a mandatory two-way choice. The overlay must never open for them.
 *  4. **`RegroupingFrame` uses a ROSTER MEMBERSHIP guard, not `order.owner`, PLUS a presence-check
 *     over `legal`.** It has no `order` field at all. `'STRATEGY'` is returned only when
 *     `step === 'DESTROY_BASES_AND_TRANSPORTS'`, `pendingStrategyChoices` names `view.player`, AND
 *     a legal `UseIndustrialStrategy` is actually offered — the roster alone only proves the player
 *     owes *some* Strategy decision, not that it's the Industrial one (this module's header,
 *     "CORRECTION" section). Every other Regrouping step, every `RegroupingFrame` that doesn't name
 *     this player, and a named player whose only pending card is Specialized/Progressive all return
 *     `null`.
 *
 * @param legal The viewer's current legal commands. OPTIONAL, defaulting to `[]`, purely so every
 *   pre-existing `BuildFrame`/`ResearchFrame` call site (which never needed `legal`) keeps compiling
 *   unmodified. `useOverlayPage()` (`liveReact.ts`) always passes the real list; omitting it for a
 *   `RegroupingFrame` degrades `'STRATEGY'` to `null`, never to a false positive.
 */
export function overlayPageForFrame(view: WirePlayerView, legal: readonly Command[] = []): OverlayPage | null {
  const top = topFrame(view)
  if (!top) return null
  // See this module's header: `flow.stack` is global, so the top frame may belong to a DIFFERENT
  // player's own order. Only ever derive a page for YOUR OWN.
  if (top['@kind'] === 'BuildFrame' && top.order.owner === view.player) return top.step
  if (top['@kind'] === 'ResearchFrame' && top.order.owner === view.player) {
    return top.step === 'TECHNOLOGY' ? 'TECHNOLOGY' : null
  }
  // [Iteration 6, Stream I-a; tightened by the integration fix, this module's header] RegroupingFrame
  // carries no `order` — the guard is roster membership (`pendingStrategyChoices`, computed once at
  // Regrouping-Phase-open) rather than ownership, AND — since that roster is shared by all three
  // Strategy-choice commands — a presence-check over `legal` for `UseIndustrialStrategy` specifically,
  // so this page never auto-opens empty for a player whose only pending card is Specialized/Progressive.
  if (top['@kind'] === 'RegroupingFrame') {
    if (top.step !== 'DESTROY_BASES_AND_TRANSPORTS' || !top.pendingStrategyChoices.includes(view.player)) {
      return null
    }
    return matchUseIndustrialStrategy(legal).candidates.length > 0 ? 'STRATEGY' : null
  }
  return null
}

/** @deprecated Byte-identical alias for `overlayPageForFrame`, kept only so
 *  `buildStepFlow.test.ts`'s pre-existing, pinned cases (Iteration 6 doc 05 §1's "existing cases
 *  untouched") keep calling a function named `buildPageForStep` without modification. New call
 *  sites must use `overlayPageForFrame` — see this module's header. */
export const buildPageForStep = overlayPageForFrame

/**
 * Whether the currently open `BuildFrame` (the viewer's OWN, same ownership guard as
 * `overlayPageForFrame`) is a SPECIAL Build order, and whether its one-resource `SPO-BG-060`
 * discount has already been claimed this order — sc-boardgame/ui-browser#9: nothing in the Build
 * overlay told the player a special order was even in play, let alone whether the discount was
 * still available. Both fields (`order.special`, `specialDiscountUsed`) are already on the wire
 * `BuildFrame` (M10.4) — this is purely a read, no client-side rule.
 *
 * **Contract, made explicit (Iteration 6 doc `.../iteration6/10-technology-purchase.md` §2.2.1):
 * non-null ONLY for a `BuildFrame`; `null` on every other page, including `TECHNOLOGY`.** Before
 * `overlayPageForFrame` widened to also derive a page from a `ResearchFrame`, this function's `null`
 * conditions were identical to the page function's — a caller could gate on `page !== null` and
 * this together and the two could never disagree. That is NO LONGER true: on a `ResearchFrame` the
 * page is `'TECHNOLOGY'` (non-null) while this function is still `null` (there is no special-order
 * concept on a Research order). **A caller must gate this function's own rendering on
 * `buildSpecialOrderInfo(...) !== null`, never on `page !== null`** — see `BuildingModal.tsx`'s
 * consumer, which already does (`specialOrderInfo?.special`, not `page !== null && ...`).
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

/** What the §2.1 step-change effect needs to invoke — supplied by the caller so this module stays
 *  free of any `hud/**`/`state/**` store import (see the module header).
 *
 *  [maintainer: *"the staging area should no longer automatically be cleared eg. when advancing the
 *  build step"*] This used to be three clears — the cart, the pending placement and the staged
 *  payment workers. Now the cart survives every step change, and the staged workers survive
 *  every step change too (closing the overlay still returns them to the pool, as it always did);
 *  the player decides when to empty the staging, with its own Clear button. Advancing with
 *  something still staged for the CURRENT step asks first instead (`hud/build/buildStepItems.ts`
 *  and the Next-step button in `hud/build/BuildingModal.tsx`). Only an in-flight map
 *  placement is still dropped — it belongs to the step that just ended and has nowhere to land. */
export interface BuildStepClearActions {
  clearPending: () => void
}

/**
 * Runs the §2.1 step-change reaction (drop any pending map placement) exactly when the derived
 * page actually CHANGED, and reports whether it fired so the caller can layer its own "no frame
 * came back ⇒ close the overlay" decision on top (§1) without duplicating the comparison.
 * `prevPage === nextPage` (including `null === null`, the "never had a page, still don't" case) is
 * a no-op.
 */
export function handleBuildStepChange(
  prevPage: OverlayPage | null,
  nextPage: OverlayPage | null,
  actions: BuildStepClearActions,
): boolean {
  if (prevPage === nextPage) return false
  actions.clearPending()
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
