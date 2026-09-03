/**
 * Reusable modal (Iteration 3, 03 §4.1). A GENERIC overlay panel — it contains ZERO
 * feature-specific code (no resources, no workers), so any caller can host its own content
 * (a card-detail modal, a planet-detail modal, …) by rendering `<Modal open onClose>…</Modal>`.
 * The resource modal (ResourceModal) is just the first consumer; keep this file feature-free.
 *
 * Behavior:
 *  - Portals into the shared `usePopLayer()` node (the same z-hud-pop layer `<Card>`'s
 *    enlarge overlay uses), so it floats above the HUD without reflowing it. Returns null
 *    until that node commits (first render) or while closed.
 *  - Default placement is the resource one: ~80vh tall × 25vw wide, anchored far-left /
 *    far-top via the `--modal-*` CSS custom properties (index.css). Pass `placement` to
 *    reposition/resize for another caller — all four insets + width/height are overridable.
 *  - Dismissal: by default, a pointerdown outside the panel (click-away), the Escape key, or the
 *    explicit `×` close button — each calls `onClose`. The click-away guards against clicks
 *    inside the panel and inside any nested `.hud-modal` subtree. Control these via
 *    `dismissOnClickAway` and `dismissOnEscape` props (both default `true`); the `×` button
 *    always closes regardless, and `showClose={false}` omits it entirely for a caller whose own
 *    content already carries an exit (see that prop's own doc comment).
 *  - The `×` automatically keeps clear of the top-bar menu button, which is `position: fixed` in
 *    the viewport's top-right corner and paints above every panel. Nothing is measured and no
 *    caller opts in: the `placement` insets are re-published as custom properties and
 *    `Modal.css`'s `--hud-modal-close-shift` does the rest. See `menuCornerReserve.ts`.
 *  - Focus: moves focus into the panel on open and restores it to the opener on close (basic
 *    a11y; a single focus() is enough for the prototype).
 */
import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePopLayer } from './popLayerContext'
import { shouldDismissOnClickAway, shouldDismissOnEscape } from './modalDismissPolicy'
import { menuCornerReserveVars } from './menuCornerReserve'
import './Modal.css'

/** Optional placement/size overrides (CSS length strings). Any omitted field falls back to
 *  the default resource placement in Modal.css (`--modal-inset` / `--modal-w` / `--modal-h`). */
export interface ModalPlacement {
  top?: string
  left?: string
  right?: string
  bottom?: string
  width?: string
  height?: string
  /** Additive, same contract as `transform` below: every existing caller omits it and is
   *  unaffected. Exists so a panel can be `width: fit-content` — sized to what it actually holds —
   *  while still being capped, which one `width` value cannot express. `SetupStaging`'s own
   *  placement is the first consumer (maintainer: *"the staging area appears wider than it has to
   *  be"*). */
  maxWidth?: string
  /** [Iteration 6, doc 09 §4] Additive — needed for TRUE centring (`top: 50%; left: 50%;
   *  transform: translate(-50%, -50%)`), which `top/left/right/bottom` alone can't express.
   *  `ConfirmModal.tsx`'s `CONFIRM_PLACEMENT` is the first (and, at time of writing, only)
   *  consumer. */
  transform?: string
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  /** Accessible label for the dialog; falls back to a generic one. */
  ariaLabel?: string
  /** Position/size overrides; default = the far-left/far-top resource placement. */
  placement?: ModalPlacement
  /** Whether to dismiss on click outside the panel; defaults to `true`. */
  dismissOnClickAway?: boolean
  /** Whether to dismiss on Escape key; defaults to `true`. */
  dismissOnEscape?: boolean
  /**
   * Whether to render the built-in top-right `×`; defaults to `true`, so every pre-existing caller
   * is byte-identical. This file stays feature-free: it does not decide when a modal has another
   * exit, the CALLER does — the same contract `dismissOnClickAway`/`dismissOnEscape`/`className`
   * already follow.
   *
   * The one consumer that passes `false` is `<CombatViewport>`: it is a FULL-SCREEN panel whose own
   * content already carries a permanent, labelled exit (`CombatHeader`'s "Back to map" button, band
   * 1, documented as *always present*, calling the same `combatStore.close()`), so the generic `×`
   * in the opposite corner is a second control for one action. Maintainer: *"there is an unnecessary
   * close button in the top right corner in the combat ui."* Escape is unaffected — it is a keyboard
   * affordance, not a duplicate button.
   */
  showClose?: boolean
  /** ADDITIVE extra class(es) on the panel, appended after `hud-modal`. This file stays
   *  feature-free: it never decides when a modifier applies — the CALLER does. Iteration 4's first
   *  consumer is `hud-modal--placement-drag` (fade the panel back while a parked unit is being
   *  dragged onto the map, doc .../iteration4/04 §4.2). */
  className?: string
}

export function Modal({
  open,
  onClose,
  children,
  ariaLabel = 'Dialog',
  placement,
  dismissOnClickAway,
  dismissOnEscape,
  className,
  showClose = true,
}: ModalProps) {
  const popLayer = usePopLayer()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const openerRef = useRef<Element | null>(null)

  // Focus in on open, restore to the opener on close/unmount.
  useEffect(() => {
    if (!open) return
    openerRef.current = document.activeElement
    panelRef.current?.focus()
    return () => {
      const opener = openerRef.current
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [open])

  // Escape to close.
  useEffect(() => {
    if (!open || !shouldDismissOnEscape(dismissOnEscape)) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, dismissOnEscape])

  // Click-away: a pointerdown outside the panel (and outside any nested modal) closes it.
  useEffect(() => {
    if (!open || !shouldDismissOnClickAway(dismissOnClickAway)) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (panelRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('.hud-modal')) return
      onClose()
    }
    // Defer one frame so the opening click (which happens on this same tick) doesn't
    // immediately re-close the modal.
    const id = window.setTimeout(() => document.addEventListener('pointerdown', onPointerDown), 0)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, onClose, dismissOnClickAway])

  if (!open || !popLayer) return null

  const style: CSSProperties = {
    top: placement?.top,
    left: placement?.left,
    right: placement?.right,
    bottom: placement?.bottom,
    width: placement?.width,
    maxWidth: placement?.maxWidth,
    height: placement?.height,
    transform: placement?.transform,
    // Re-publishes the SAME placement insets as custom properties, so `Modal.css` can keep the `×`
    // out of the menu button's corner (`--hud-modal-close-shift`). Nothing here decides anything:
    // the spread is unconditional and identical for every caller, so this file stays feature-free.
    // `menuCornerReserve.ts` documents the whole rule, including which values it refuses and why.
    ...menuCornerReserveVars(placement),
  }

  return createPortal(
    <div
      ref={panelRef}
      className={className ? `hud-modal ${className}` : 'hud-modal'}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      tabIndex={-1}
      style={style}
    >
      {showClose && (
        <button type="button" className="hud-modal__close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      )}
      <div className="hud-modal__content">{children}</div>
    </div>,
    popLayer,
  )
}
