/**
 * buildStepFlow — the Build overlay's step-driven page derivation. Pure, no React/store access,
 * so it is colocated-tested against hand-built `WirePlayerView` fixtures exactly like
 * `commandBridge.ts`'s matchers.
 */
import { topFrame } from 'sc-console/core'
import type { CatalogIndex, Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { matchUseIndustrialStrategy } from './commandBridge'
import { openOrderSpecialSource, type SpecialOrderSource } from './projection/specialOrder'

/**
 * The overlay's page. No fifth "no page" member: absence of a page is represented by
 * `overlayPageForFrame` returning `null`, never a member of this union — so a component reading
 * `OverlayPage` can never treat "no frame" as if it were a real page.
 */
export type OverlayPage = 'UNITS' | 'UPGRADES' | 'BASE' | 'TECHNOLOGY' | 'STRATEGY'

/**
 * @deprecated Byte-identical alias for `OverlayPage`, kept only so `buildStepFlow.test.ts`'s
 * pre-existing cases compile unmodified. New code should reference `OverlayPage` directly.
 */
export type BuildPage = OverlayPage

/**
 * The overlay's current page, derived from the live wire view — `null` when there is no open
 * `BuildFrame`/`ResearchFrame` awaiting this player's next command right now.
 * 1. **The `order.owner === view.player` guard applies to `BuildFrame`/`ResearchFrame`.**
 * 2. **`topFrame`, not `findFrame`** — see above.
 * 3. **`COMBAT_CARDS` and `SPECIAL_CAPABILITY` return `null`.**
 * 4. **`RegroupingFrame` uses a ROSTER MEMBERSHIP guard, not `order.owner`, PLUS a
 *   presence-check over `legal`.**
 * @param legal The viewer's current legal commands.
 */
export function overlayPageForFrame(
  view: WirePlayerView,
  legal: readonly Command[] = [],
): OverlayPage | null {
  const top = topFrame(view)
  if (!top) return null
  // Only ever derive a page for YOUR OWN.
  if (top['@kind'] === 'BuildFrame' && top.order.owner === view.player) return top.step
  if (top['@kind'] === 'ResearchFrame' && top.order.owner === view.player) {
    return top.step === 'TECHNOLOGY' ? 'TECHNOLOGY' : null
  }
  // RegroupingFrame carries no `order` — the guard is roster membership
  // (`pendingStrategyChoices`, computed once at Regrouping-Phase-open) rather than ownership,
  // AND — since that roster is shared by all three Strategy-choice commands — a presence-check
  // over `legal` for `UseIndustrialStrategy` specifically, so this page never auto-opens empty
  // for a player whose only pending card is Specialized/Progressive.
  if (top['@kind'] === 'RegroupingFrame') {
    if (
      top.step !== 'DESTROY_BASES_AND_TRANSPORTS' ||
      !top.pendingStrategyChoices.includes(view.player)
    ) {
      return null
    }
    return matchUseIndustrialStrategy(legal).candidates.length > 0 ? 'STRATEGY' : null
  }
  return null
}

/**
 * @deprecated Byte-identical alias for `overlayPageForFrame`, kept only so
 * `buildStepFlow.test.ts`'s pre-existing, pinned cases keep calling a function named
 * `buildPageForStep` without modification. New call sites must use `overlayPageForFrame`.
 */
export const buildPageForStep = overlayPageForFrame

/**
 * Whether the currently open `BuildFrame` (the viewer's OWN, same ownership guard as
 * `overlayPageForFrame`) is a SPECIAL Build order, and whether its one-resource `SPO-BG-060`
 * discount has already been claimed this order — sc-boardgame/ui-browser#9: nothing in the Build
 * overlay told the player a special order was even in play, let alone whether the discount was
 * still available.
 */
export interface BuildSpecialOrderInfo {
  /** What makes the order special, or null for an ordinary one. */
  special: SpecialOrderSource | null
  discountUsed: boolean
}

export function buildSpecialOrderInfo(
  view: WirePlayerView,
  catalog: CatalogIndex | undefined,
): BuildSpecialOrderInfo | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'BuildFrame') return null
  if (top.order.owner !== view.player) return null
  return { special: openOrderSpecialSource(view, catalog), discountUsed: top.specialDiscountUsed }
}

/**
 * What the §2.1 step-change effect needs to invoke — supplied by the caller so this module stays
 * free of any `hud/**`/`state/**` store import.
 */
export interface BuildStepClearActions {
  clearPending: () => void
}

/**
 * Runs the §2.1 step-change reaction (drop any pending map placement) exactly when the derived
 * page actually CHANGED, and reports whether it fired so the caller can layer its own "no frame
 * came back ⇒ close the overlay" decision on top without duplicating the comparison.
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
 * The Build overlay's open/close reaction to a step transition — a pure function of the
 * previous/next derived page plus whether `handleBuildStepChange` reports a REAL transition
 * (`changed`), so `hud/build/BuildOverlay.tsx` can derive both halves of the lifecycle from the
 * exact same two observations without a second, differently-shaped condition.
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
