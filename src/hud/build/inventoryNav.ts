/**
 * inventoryNav — the Inventory's own free-browsing page navigator (Iteration 6, Stream J,
 * doc `.../iteration6/12-inventory-overlay.md` §6, milestone M24/J-navigator). Pure, colocated-
 * tested logic; `BuildingModal.tsx` is the sole consumer (component-local `useState`, per doc 12
 * §1.2 — "like `CardHand`'s hover and `menuNav`'s tree — one reader, no other consumer").
 *
 * ## The reconciliation this module exists to make explicit
 *
 * Doc 12 §1.2 asks for two things that sound like opposites and are not: the overlay's page stays
 * **derived** from the engine (`overlayPageForFrame`, `buildStepFlow.ts`) whenever the engine is
 * actually driving something, AND the Inventory gets **local, free-browsing** navigation between
 * its three fixed pages. Reconciled the same way `useScreenAutoSelect` already reconciles the
 * console's Overview tabs against `defaultScreen`: the derived value **seeds** the local one, the
 * player may **deviate** from the seed by clicking an arrow, and a REAL subsequent derived change
 * **reseeds**, overriding whatever the player had browsed to. Two differences from
 * `useScreenAutoSelect`'s own console policy, both deliberate:
 *
 *  1. `useScreenAutoSelect`'s `manualRef` never resets — once the player picks a console tab, auto-
 *     selection stops for that panel's entire lifetime. The Inventory's derived page can legitimately
 *     change SEVERAL times while the modal stays open (a Build order walks `UNITS` → `UPGRADES` →
 *     `BASE` one `PassBuildStep` at a time) and doc 12 §1.2 is explicit that each of those real
 *     transitions should re-show the new step's page: *"when the order advances to `UPGRADES`, the
 *     player is shown Buildings & Modules. After that they may navigate away."* So the "stop
 *     auto-selecting" behaviour here is scoped to ONE derived value, not the panel's lifetime — the
 *     exact shape M23's interim toggle already used (`useEffect(() => setBrowse(false), [page])`),
 *     generalized from a boolean to three pages.
 *  2. Not every derived `OverlayPage` seeds a local Inventory page at all. `'TECHNOLOGY'` (a Research
 *     order's own step) and `'STRATEGY'` (Industrial Strategy) are full takeovers of the modal —
 *     `TechnologyPage`/`StrategyPage` replace the Inventory entirely while they're showing, exactly
 *     as before this milestone (`BuildingModal.tsx`'s `technologyPage`/`isStrategy` gates, untouched).
 *     A transition INTO one of those, or into "no order at all" (`null`), leaves the Inventory's own
 *     last-browsed page untouched underneath — there is nothing to reseed FROM those, and nothing
 *     useful to reseed TO, so the player's place in the Inventory is preserved for whenever they
 *     return to it.
 *
 * ## Why Base folds into the same local page as Buildings/Modules
 *
 * The engine's own `BuildFrame.step` has three real values (`UNITS`, `UPGRADES`, `BASE`) because a
 * Build order actually walks three separate sub-steps, each its own `PassBuildStep`. Doc 12 titles
 * its own page 2 **"Buildings, Modules, Base"** — one browsable page with three areas — and this
 * repo's milestone plan (`05-milestones-testing-acceptance.md` M22) names it the same way. The
 * Inventory's local navigator therefore has exactly THREE pages, matching doc 12 §6's own count
 * ("the Inventory always has three pages, whatever the game state"): `UNITS`, `UPGRADES` (rendering
 * Buildings, Modules AND Base together — `BuildingModal.tsx`'s render body, not this module), and
 * `TECHNOLOGY_INVENTORY`. The engine's `BASE` step still exists and still drives the Next-step
 * button and the special-order hint exactly as before; it simply seeds the SAME local page `UPGRADES`
 * already occupies, rather than needing a fourth local slot.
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

/** Cycle order + display label, in one place so the arrows and any future breadcrumb agree. */
export const INVENTORY_PAGES: readonly InventoryPage[] = ['UNITS', 'UPGRADES', 'TECHNOLOGY_INVENTORY']

export const INVENTORY_PAGE_LABEL: Record<InventoryPage, string> = {
  UNITS: 'Units',
  UPGRADES: 'Buildings & Modules',
  TECHNOLOGY_INVENTORY: 'Technology',
}

export function nextInventoryPage(current: InventoryPage): InventoryPage {
  const i = INVENTORY_PAGES.indexOf(current)
  return INVENTORY_PAGES[(i + 1) % INVENTORY_PAGES.length]!
}

export function previousInventoryPage(current: InventoryPage): InventoryPage {
  const i = INVENTORY_PAGES.indexOf(current)
  return INVENTORY_PAGES[(i - 1 + INVENTORY_PAGES.length) % INVENTORY_PAGES.length]!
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
