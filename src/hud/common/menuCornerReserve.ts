/**
 * menuCornerReserve — the TypeScript half of "a panel's `×` is never underneath the menu button".
 *
 * Maintainer: *"The menu button and the 'cross' button (to close eg. inventory or console)
 * sometimes overlap (different scenarios, depending on device, mobile desktop etc). Make this more
 * resilient so these buttons never overlap."*
 *
 * The rule itself is CSS and lives in `Modal.css` (`--hud-modal-close-shift`); `index.css` owns the
 * corner the menu button reserves (`--menu-reserve-w` / `--menu-reserve-bottom`). Read either of
 * those first — this file is only the small piece neither of them can do.
 *
 * ## What this file is for
 *
 * The CSS rule needs two numbers it cannot obtain on its own: how far the panel's own box sits in
 * from the screen's TOP and RIGHT edges. There is no CSS query for "where am I"; but `<Modal>`
 * already knows, because `ModalPlacement.top`/`.right` ARE those insets — it writes them straight
 * onto the element as `top`/`right`. So `Modal.tsx` re-publishes the same two strings as custom
 * properties and the CSS does the arithmetic. Nothing is measured, and nothing observes layout:
 * this follows `hud/bottom/centreClusterInsets.ts`'s standing decision for the centre cluster
 * ("this file adds no measurement and no `ResizeObserver`"), for the same reason — a value derived
 * from the same tokens the stylesheet uses cannot drift out of sync with it, and a measured one can.
 *
 * ## Why a placement value is sometimes REFUSED
 *
 * A placement field is a free-form CSS length string, and three shapes cannot be forwarded:
 *
 *  - **`undefined`** — the caller took `Modal.css`'s default for that edge. That is a known value,
 *    so it is substituted verbatim (`var(--modal-inset)` for `top`); it is not a refusal.
 *  - **`auto`** — the edge is positioned by its OPPOSITE inset plus a size (`INVENTORY_PLACEMENT`
 *    does exactly this: `width: 'auto'`, driven by `left` + `right`). The inset genuinely is not
 *    known here.
 *  - **⚠ anything containing `%`** — this is the subtle one, and the reason the check is not just
 *    "is it a length". Both published values are consumed inside a `right:` calculation, and a
 *    percentage in a `right` resolves against the containing block's **width**. Forwarding
 *    `top: '50%'` (`ConfirmModal`'s `CONFIRM_PLACEMENT`) would therefore silently compare half the
 *    screen's WIDTH against a vertical reserve — arithmetic that compiles, reads fine, and is
 *    nonsense. Refused outright rather than special-cased per axis.
 *
 * A refusal is not a failure: it resolves to a fallback chosen so the CSS rule stays correct.
 * `RIGHT_UNKNOWN` (`100vw`) is the no-op sentinel — it drives the horizontal term to zero, i.e. no
 * adjustment at all, which is the right answer for every panel that is centred or left-anchored,
 * and every one of the refused cases above is such a panel. `TOP_UNKNOWN` (`0px`) goes the other
 * way and assumes the panel touches the top edge, because `top` only gates the adjustment — being
 * conservative there costs nothing when the horizontal term is already zero.
 *
 * ## Known limit, stated rather than papered over
 *
 * The `%` check is textual, so it cannot see through a `var()` whose token happens to resolve to a
 * percentage. No placement does that today (`INVENTORY_PLACEMENT`'s `var(--build-inventory-top,
 * 2.5vh)` is the only `var()` in the set, and both that fallback and the phone override it reads
 * are absolute). A placement that wants one should pass the `%` in the field directly, where this
 * refuses it.
 */
import type { ModalPlacement } from './Modal'

/** The custom property carrying the panel's inset from the screen's top edge. */
export const PANEL_TOP_VAR = '--hud-modal-panel-top'
/** The custom property carrying the panel's inset from the screen's right edge. */
export const PANEL_RIGHT_VAR = '--hud-modal-panel-right'

/** Substituted for an omitted `placement.top` — `Modal.css`'s own default for that edge. */
export const TOP_DEFAULT = 'var(--modal-inset)'
/** "This panel's top edge is not knowable" — assume the worst (flush with the screen's top). */
export const TOP_UNKNOWN = '0px'
/** "This panel's right edge is not knowable, or it is not right-anchored" — the no-op sentinel:
 *  wider than any viewport, so the horizontal term floors at zero and nothing moves. */
export const RIGHT_UNKNOWN = '100vw'

/**
 * PURE. Whether a placement field can be forwarded into the reserve arithmetic — see this file's
 * header for the three shapes that cannot, and why `%` in particular is refused on both axes.
 */
export function isUsableInset(value: string | undefined): value is string {
  if (value === undefined) return false
  const v = value.trim()
  if (v === '') return false
  if (v.includes('%')) return false
  return v !== 'auto' && v !== 'inherit' && v !== 'initial' && v !== 'unset' && v !== 'revert'
}

/** PURE. The panel's inset from the screen's TOP edge, as a CSS length string. */
export function panelTopInset(placement: ModalPlacement | undefined): string {
  if (placement === undefined) return TOP_DEFAULT
  if (isUsableInset(placement.top)) return placement.top
  // Omitted entirely = `Modal.css`'s default is in force, which is a value we know exactly.
  // Present but unusable (`auto`, a percentage) = genuinely unknown, so assume the top edge.
  return placement.top === undefined ? TOP_DEFAULT : TOP_UNKNOWN
}

/**
 * PURE. The panel's inset from the screen's RIGHT edge, as a CSS length string.
 *
 * Second branch: a panel anchored by `left` + `width` instead of `right` still HAS a right inset,
 * `100vw - left - width`, and the panel is `position: fixed` so `100vw` is the correct reference.
 * Deriving it costs one `calc()` and extends the guarantee to a shape no current caller uses but a
 * future one might. It is skipped whenever either half is unusable — notably `width: 'fit-content'`
 * (`SetupStaging`) and `left: '50%'` (every centred panel), both of which fall through to the
 * no-op sentinel, which is what those panels want anyway.
 */
export function panelRightInset(placement: ModalPlacement | undefined): string {
  if (placement === undefined) return RIGHT_UNKNOWN
  if (isUsableInset(placement.right)) return placement.right
  if (isUsableInset(placement.left) && isUsableInset(placement.width)) {
    return `calc(100vw - (${placement.left}) - (${placement.width}))`
  }
  return RIGHT_UNKNOWN
}

/**
 * PURE. The two custom properties `Modal.tsx` spreads onto the panel's `style`, feeding
 * `Modal.css`'s `--hud-modal-close-shift`. Always both, never one: the CSS reads them as a pair and
 * a half-published pair would silently mix a real inset with a stale default.
 */
export function menuCornerReserveVars(
  placement: ModalPlacement | undefined,
): Record<string, string> {
  return {
    [PANEL_TOP_VAR]: panelTopInset(placement),
    [PANEL_RIGHT_VAR]: panelRightInset(placement),
  }
}
