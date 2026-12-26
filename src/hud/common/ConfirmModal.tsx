/**
 * ConfirmModal — the reusable, centred, red/dotted "are you sure?" overlay. A thin wrapper over
 * `hud/common/Modal.tsx` — the SAME relationship `ResourceModal` has to `Modal` — so it stays
 * generic/ feature-free: it renders whatever `confirmStore`'s pending `ConfirmRequest` carries
 * (a title, an optional detail line, and Confirm/Deny labels) and nothing else.
 * - `dismissOnClickAway={false}` — a destructive confirmation must not be dismissable by a stray
 *   click on the map.
 * - `Modal`'s `x` close button (rendered unconditionally) is treated as DENY: `onClose` is wired
 *   straight to `deny`, the same action Escape uses (`dismissOnEscape` stays the default
 *   `true`).
 *
 * Focuses the DENY button on open, not Confirm — a stray Enter must not destroy a unit.
 */
import { useEffect, useRef } from 'react'
import { Modal } from './Modal'
import type { ModalPlacement } from './Modal'
import { useConfirmStore } from '../../state/confirmStore'
import './ConfirmModal.css'

// `min(440px, 34vw)` is the same desktop-cap-as-floor-less-shrink bug `--console-panel-w` had —
// 34vw is 133px at a 393px phone. Pinned by `src/hud/common/modalWidths.test.ts`.
//
// ⚠️ The `300px` floor is BARE px on purpose — do NOT "fix" it into `calc(300px *
// var(--ui-scale))` for symmetry with `--modal-w`'s scaled floor.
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
