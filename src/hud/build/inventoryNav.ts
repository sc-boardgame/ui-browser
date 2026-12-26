/**
 * Which Inventory page is open. The Build step opens its own page (Units, or Buildings, Modules and
 * Base together); the player may then browse freely until the step really changes.
 */
import type { OverlayPage } from '../../live/buildStepFlow'

/** The Inventory's three fixed, freely-browsable pages (doc 12 §6). Named `TECHNOLOGY_INVENTORY`
 *  rather than `TECHNOLOGY`, deliberately distinct from `OverlayPage`'s own `'TECHNOLOGY'` member —
 *  that one is the Research order's own engine-driven page (`TechnologyPage`, a full takeover); this
 *  one is the Inventory's browsable catalogue (`TechnologyInventoryPage`, M23/§13.24). Conflating
 *  the two names was exactly the trap M23's interim toggle had to hand-document around; a distinct
 *  name removes the need to.
 */
export type InventoryPage = 'UNITS' | 'UPGRADES' | 'TECHNOLOGY_INVENTORY'

/** In tab order. */
export const INVENTORY_PAGES: readonly InventoryPage[] = ['UNITS', 'UPGRADES', 'TECHNOLOGY_INVENTORY']

export const INVENTORY_PAGE_LABEL: Record<InventoryPage, string> = {
  UNITS: 'Units',
  UPGRADES: 'Buildings and modules',
  TECHNOLOGY_INVENTORY: 'Technology',
}

/**
 * Which local Inventory page a derived `OverlayPage` seeds, or `undefined` when that derived page
 * is not part of the Inventory's own three-page domain at all (`'TECHNOLOGY'`/`'STRATEGY'`, or no
 * page — `null` — all full takeovers or "nothing derived", handled entirely outside this module).
 * `'BASE'` folding into `'UPGRADES'` is this module's header's own §"Why Base folds in" — not a bug.
 */
export function inventorySeedForOverlayPage(page: OverlayPage | null): InventoryPage | undefined {
  if (page === 'UNITS') return 'UNITS'
  if (page === 'UPGRADES' || page === 'BASE') return 'UPGRADES'
  return undefined
}

/**
 * The whole reconciliation policy, as one pure function of an observed transition — the thing
 * `BuildingModal.tsx` calls from a `useEffect` keyed on the derived `page`, mirroring
 * `buildStepFlow.handleBuildStepChange`'s own "compare prev/next, act only on a REAL change" shape.
 *
 * - `prevOverlayPage === nextOverlayPage` (no transition, including the mount-time `null === null`
 *   case before any order has ever been open): the local page is left exactly as it is — this is
 *   the "stop auto-selecting once the user picks" half of the policy.
 * - A REAL transition (`prev !== next`) whose new value seeds a local page (`UNITS`/`UPGRADES`/
 *   `BASE`): that seed wins, unconditionally overriding whatever the player had browsed to — the
 *   "seed" half, re-armed on every subsequent real change, not just the first.
 * - A REAL transition whose new value seeds NOTHING (`'TECHNOLOGY'`, `'STRATEGY'`, or `null`): the
 *   Inventory isn't being shown at all right now (a full takeover, or no order), so there is nothing
 *   to reseed FROM/TO — the current local page is preserved untouched for whenever the player is
 *   looking at the Inventory again.
 */
export function reconcileInventoryPage(
  prevOverlayPage: OverlayPage | null,
  nextOverlayPage: OverlayPage | null,
  currentInventoryPage: InventoryPage,
): InventoryPage {
  if (prevOverlayPage === nextOverlayPage) return currentInventoryPage
  return inventorySeedForOverlayPage(nextOverlayPage) ?? currentInventoryPage
}
