/**
 * ConfirmModal — the reusable, centred, red/dotted "are you sure?" overlay (Iteration 6, Stream G,
 * docs .../iteration6/09-confirm-modal.md). A thin wrapper over `hud/common/Modal.tsx` — the SAME
 * relationship `ResourceModal` has to `Modal` (hookup guide §1.6) — so it stays generic/
 * feature-free: it renders whatever `confirmStore`'s pending `ConfirmRequest` carries (a title, an
 * optional detail line, and Confirm/Deny labels) and nothing else. No command types, no entity
 * ids, nothing destroy-specific live here — that knowledge stays with the caller.
 *
 * First consumer: doc 08's entity-click destroy flow, which `await`s `requestConfirm()`
 * (`state/confirmStore.ts`) from `src/live/**`. See that store's header for why the REQUEST lives
 * in `state/` while the RENDERING lives here in `hud/` (the `state/placementStore.ts` boundary
 * precedent).
 *
 * Mounts ONCE, unconditionally, in `HudOverlay.tsx` beside the other pop-layer consumers (doc 09
 * §2), and renders nothing (`Modal`'s own `open=false` early return) whenever nothing is pending.
 *
 * Two `Modal` behaviours configured here, not inherited blindly (doc 09 §1):
 *  - `dismissOnClickAway={false}` — a destructive confirmation must not be dismissable by a stray
 *    click on the map.
 *  - `Modal`'s `x` close button (rendered unconditionally) is treated as DENY: `onClose` is wired
 *    straight to `deny()`, the same action Escape uses (`dismissOnEscape` stays the default
 *    `true`). Chosen over CSS-hiding the button — it needs no extra CSS, and gives `x` the same
 *    safe-default meaning as every other non-Confirm exit instead of leaving a third, undefined
 *    one (doc 09 §1's "pick one and say which").
 *
 * Centred via `CONFIRM_PLACEMENT`, using the additive `transform` field `Modal.tsx`'s
 * `ModalPlacement` gained for exactly this. `height: 'auto'` is required so the dialog doesn't
 * inherit `--modal-h`'s 80vh default (doc 09 §4's trap).
 *
 * Focuses the DENY button on open, not Confirm (doc 09 §5) — a stray Enter must not destroy a
 * unit. `Modal` itself focuses the PANEL on open (its own a11y contract, `Modal.tsx`'s effect);
 * this additionally moves focus one step further once the panel — and therefore the button — has
 * mounted.
 *
 * Confirm double-submit is guarded by `confirmStore` itself (`confirm()`/`deny()` are no-ops once
 * `pending` is already `null`), not by anything here — see that store's header.
 */
import { useEffect, useRef } from 'react'
import { Modal } from './Modal'
import type { ModalPlacement } from './Modal'
import { useConfirmStore } from '../../state/confirmStore'
import './ConfirmModal.css'

// Iteration 13, M10 (docs/agents/tasks/iteration13/03-scaling-and-fit.md §6.1): `min(440px, 34vw)`
// is the same desktop-cap-as-floor-less-shrink bug `--console-panel-w` had — 34vw is 133px at a
// 393px phone. The desktop cap (440px) is unchanged, so this is byte-identical at every desktop
// viewport (440px @1920, 435px @1280, hazard H8); `max(300px, 34vw)` gives the phone a real
// content floor and the trailing `92vw` bounds the whole thing to the viewport. Pinned by
// `src/hud/common/modalWidths.test.ts`.
//
// ⚠️ The `300px` floor is BARE px on purpose — do NOT "fix" it into
// `calc(300px * var(--ui-scale))` for symmetry with `--modal-w`'s scaled floor. Reviewed
// explicitly during the live-device fix pass (maintainer ruling) and left alone: 300px resolves to
// 76% of a 393px phone and FITS, and this dialog's content is a title, a message and two buttons —
// text that reflows into whatever width it is given. `--console-panel-w` is the surface that got
// this same question and the same answer, for a stronger reason (its chrome is fixed-px and clips
// rather than reflows — see that token's comment in index.css); `--modal-w` is the one that scales,
// because the resource modal's contents scale with `--ui-scale` too. Three floors, three different
// correct answers: the deciding question is "do this surface's contents scale or reflow?", never
// "does it look like the token next to it?".
const CONFIRM_PLACEMENT: ModalPlacement = {
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: 'min(440px, max(300px, 34vw), 92vw)',
  height: 'auto',
}

export function ConfirmModal() {
  const pending = useConfirmStore((s) => s.pending)
  const confirm = useConfirmStore((s) => s.confirm)
  const deny = useConfirmStore((s) => s.deny)
  const denyRef = useRef<HTMLButtonElement>(null)

  // Doc 09 §5: focus DENY, not Confirm, whenever a request opens.
  useEffect(() => {
    if (pending) denyRef.current?.focus()
  }, [pending])

  return (
    <Modal
      open={pending !== null}
      onClose={deny}
      ariaLabel={pending?.request.title ?? 'Confirm'}
      placement={CONFIRM_PLACEMENT}
      dismissOnClickAway={false}
      className="hud-modal--confirm"
    >
      {pending && (
        <div className="confirm-modal">
          <p className="confirm-modal__title">{pending.request.title}</p>
          {pending.request.detail !== undefined && (
            <p className="confirm-modal__detail">{pending.request.detail}</p>
          )}
          <div className="confirm-modal__actions">
            <button type="button" className="confirm-modal__deny" ref={denyRef} onClick={deny}>
              {pending.request.denyLabel ?? 'Deny'}
            </button>
            <button type="button" className="confirm-modal__confirm" onClick={confirm}>
              {pending.request.confirmLabel ?? 'Confirm'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
