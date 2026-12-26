/**
 * OwedTokenPanel — the one staging panel shape for a board token the viewer OWES the board: a
 * Brood War installation token (`hud/installation/InstallationStaging.tsx`, #100) and Tactical
 * Mastery's special conquest-point tokens (`ConquestPointTokenStaging.tsx`).
 */
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Modal } from '../common/Modal'
import { STAGING_PANEL_PLACEMENT } from '../common/staging/stagingPlacement'
import { StagingTile } from '../common/staging/StagingTile'
import type { StagingTileCamera } from '../common/staging/stagingTileCamera'
import './OwedTokenStaging.css'

export interface OwedTokenPanelProps {
  /** The Modal's accessible name (`Installation — staging`, …). */
  ariaLabel: string
  title: string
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
  title,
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
      placement={STAGING_PANEL_PLACEMENT}
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <div className="owed-token-staging">
        <h2 className="owed-token-staging__title">{title}</h2>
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
