/**
 * InventoryButton — the Inventory-overlay trigger (Iteration 14, M2, docs/agents/tasks/
 * iteration14/01-current-state.md §3.1, docs/agents/tasks/iteration14/06-milestones.md M2).
 *
 * Extracted out of the deleted `BuildableUnits.tsx` (its own `hud-buildable-units__open-build`
 * button, `BuildableUnits.tsx:122-143` on the pre-M2 tree). The tile grid and its per-tile drag
 * (`useUnitBuildDrag` → `handleBuildUnitDrop`) are deleted outright — the *ask* is "only keep the
 * inventory button" — and, at the time (M2), the button itself, its `title`, and the overlay it
 * opens were carried over BYTE-IDENTICAL (hazard H8, desktop identity; that milestone's done-when
 * #1).
 *
 * [Live feedback, iteration 14 follow-up] *"Make the inventory button a bit larger"* — the visual
 * size (`InventoryButton.css`'s padding/font-size) is now DELIBERATELY not byte-identical to the
 * old `BuildableUnits` button any more; see that file's own header for the before/after numbers.
 * What stays byte-identical, on the maintainer's explicit instruction, is `INVENTORY_BUTTON_LABEL`
 * below — the `title`/`aria-label` sentence — untouched by this or any later resize.
 *
 * The `<BuildOverlay />` mount moves here too: it was mounted unconditionally by `BuildableUnits`
 * (docs .../iteration6/12-inventory-overlay.md §6: "the existing bottom-bar Build button becomes
 * an Inventory button") and renders into the shared `<Modal>` portal, so its position in the DOM
 * tree is not load-bearing — it only needs a live mount point, and this is now the only place the
 * Inventory can be opened from.
 *
 * [Iteration 14, M1c, 02-architecture.md §5] The visible "Inventory" word is wrapped in its own
 * `<span className="hud-inventory-button__label">`, hidden under `InventoryButton.css`'s
 * `PHONE_MEDIA_QUERY` block on a phone-sized viewport.
 *
 * [Live feedback, iteration 14 follow-up — mobile] *"on mobile device, the inventory button is
 * very small, does not have text and is barely visible"*. §5's original reasoning ("the faction
 * badge and the button both stay — nothing becomes unreachable") was true but incomplete: a
 * reachable, borderless-looking, ~10px-tall box is not a legible control. Re-examined with the
 * width arithmetic (`InventoryButton.css`'s own header has the numbers): the label genuinely does
 * not fit at the narrowest phone reference viewport (393×852 — only ~79px of horizontal budget for
 * the button, well under the ~90-110px a rendered "Inventory" label needs), so hiding it stays
 * correct. What changes is what replaces it: a `<span className="hud-inventory-button__icon">`,
 * shown ONLY on the phone branch (a small dot-grid glyph, decorative — `aria-hidden`, since the
 * button's `title`/`aria-label` already carries the full sentence), and the phone branch now also
 * gives the button a genuine ~44×44 CSS px touch target with a stronger rest-state background —
 * "barely visible" was a contrast/affordance complaint as much as a size one, and touch has no
 * `:hover` to reveal the stronger color on tap. Desktop (hazard H8) is untouched: the icon span is
 * `display: none` off the phone branch, so nothing here changes above 767.98px/479.98px.
 */
import { useBuildStore } from '../build/buildStore'
import { BuildOverlay } from '../build/BuildOverlay'
import './InventoryButton.css'

/** Byte-identical to `BuildableUnits.tsx`'s pre-M2 button copy — do not reword (done-when #1). */
const INVENTORY_BUTTON_LABEL = 'Open the Inventory — browse Units, Buildings & Modules, and Technology'

export function InventoryButton() {
  const openBuildOverlay = useBuildStore((s) => s.openOverlay)

  return (
    <>
      <button
        type="button"
        className="hud-inventory-button"
        onClick={openBuildOverlay}
        title={INVENTORY_BUTTON_LABEL}
        aria-label={INVENTORY_BUTTON_LABEL}
      >
        <span className="hud-inventory-button__icon" aria-hidden="true" />
        <span className="hud-inventory-button__label">Inventory</span>
      </button>
      <BuildOverlay />
    </>
  )
}
