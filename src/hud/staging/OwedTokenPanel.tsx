/**
 * OwedTokenPanel — the one staging panel shape for a board token the viewer OWES the board: a
 * Brood War installation token (`hud/installation/InstallationStaging.tsx`, #100) and Tactical
 * Mastery's special conquest-point tokens (`ConquestPointTokenStaging.tsx`). Extracted from
 * `InstallationStaging` when the second arrived, so both look and behave as one family: a `<Modal>` at the top centre with a title, one sentence,
 * one draggable tile per owed piece (`StagingTile` with the real 3D piece — Tactical Mastery's two
 * tokens are two tiles, since each goes to its own area), and
 * — only for a placement the rules make optional — a decline button (no current caller needs one;
 * it is the slot the next optional placement fills).
 *
 * Presentational: the caller decides whether it renders (a presence check over `legal`), what the
 * piece is, and what the press does (`owedTokenDrag.ts`'s `beginOwedTokenDrag`).
 *
 * No `×`: closing would strand a mandatory placement with no way back (the reason `SetupStaging`'s
 * close is inert too). An optional one carries its own explicit decline button instead.
 */
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Modal } from '../common/Modal'
import type { ModalPlacement } from '../common/Modal'
import { StagingTile } from '../common/staging/StagingTile'
import type { StagingTileCamera } from '../common/staging/stagingTileCamera'
import './OwedTokenStaging.css'

/** Centre-top on `--hud-safe-top`, shrink-to-fit — `EventCardStaging`'s own placement, for the same
 *  reasons its header gives (clear of the TopBar, no wider than the one tile needs). */
const OWED_TOKEN_STAGING_PLACEMENT: ModalPlacement = {
  top: 'var(--hud-safe-top)',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'fit-content',
  maxWidth: 'min(760px, 82vw)',
  height: 'auto',
}

export interface OwedTokenPanelProps {
  /** The Modal's accessible name (`Installation — staging`, …). */
  ariaLabel: string
  hint: string
  label: string
  tileAriaLabel: string
  camera: StagingTileCamera
  model: ReactNode
  /** `null` for a tile that cannot be dragged (a respawn with no legal area — decline only). */
  onPress: ((e: ReactPointerEvent<HTMLDivElement>) => void) | null
  /** How many of this piece are still owed — one tile each (default 1). Every tile drags the same
   *  interchangeable piece; the engine stops offering the command once the last one lands. */
  count?: number | null
  /** A decline button's label and action — omitted for a mandatory placement. */
  decline?: { label: string; onDecline: () => void }
}

export function OwedTokenPanel({
  ariaLabel,
  hint,
  label,
  tileAriaLabel,
  camera,
  model,
  onPress,
  count,
  decline,
}: OwedTokenPanelProps) {
  return (
    <Modal
      open
      onClose={() => {
        // Never reachable (`showClose={false}`, no click-away, no Escape) — the placement is owed.
      }}
      ariaLabel={ariaLabel}
      placement={OWED_TOKEN_STAGING_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <div className="owed-token-staging">
        <h2 className="owed-token-staging__title">Staging</h2>
        <p className="owed-token-staging__hint">{hint}</p>
        <div className="owed-token-staging__tiles">
          {Array.from({ length: Math.max(1, count ?? 1) }, (_, i) => (
            <StagingTile
              key={i}
              className="owed-token-staging__tile"
              canvasClassName="owed-token-staging__tile-canvas"
              labelClassName="owed-token-staging__tile-label"
              label={label}
              ariaLabel={tileAriaLabel}
              camera={camera}
              payload={null}
              onPress={onPress ? (_p, e) => onPress(e) : undefined}
              disabled={!onPress}
              model={model}
            />
          ))}
        </div>
        {decline && (
          <button type="button" className="owed-token-staging__decline" onClick={decline.onDecline}>
            {decline.label}
          </button>
        )}
      </div>
    </Modal>
  )
}
