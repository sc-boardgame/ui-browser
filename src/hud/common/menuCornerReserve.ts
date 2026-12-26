/**
 * menuCornerReserve — the TypeScript half of "a panel's `×` is never underneath the menu
 * button".
 *
 * Read either of those first — this file is only the small piece neither of them can do.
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

/** PURE. */
export function isUsableInset(value: string | undefined): value is string {
  if (value === undefined) return false
  const v = value.trim()
  if (v === '') return false
  if (v.includes('%')) return false
  // Sizes that only the browser knows, and that `calc()` rejects.
  if (/^(fit|min|max)-content$/.test(v)) return false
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

/** PURE. The panel's inset from the screen's RIGHT edge, as a CSS length string. */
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
