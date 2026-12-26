/**
 * One draggable source tile in the building modal: a single 3D model (worker, transport, or a
 * track unit) framed in its own mini `<Canvas>`, plus its name label. The WHOLE tile is the drag
 * source — pointer-down anywhere on it starts a free-placement drag via `BuildDragContext` (a
 * DOM drag, the `useUnitBuildDrag` idiom), so the tile drops a matching model into the staging.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { StagingTile } from '../common/staging/StagingTile'
import { ModelView } from './buildModels'
import { useBuildDrag } from './buildDragApi'
import type { BuildDragPayload } from './buildDragApi'
import { LockHint } from './LockHint'
import type { PlacedItemKind } from './buildComposition'

export function ModelTile({
  kind,
  unitDefId,
  label,
  race,
  color,
  leaderSlug,
  locked = false,
  hint,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  label: string
  race: Race
  color: string
  leaderSlug: LeaderSlug
  /**
   * Structurally locked — greyed and not a drag source. Defaults to `false`, so every pre-J3
   * call site is unchanged.
   */
  locked?: boolean
  /**
   * The printed-catalog reason a LOCKED tile is locked ("Requires Barracks 2"). Ignored when
   * `locked` is false — an unlocked tile never explains itself, because the only thing left to
   * say would be a rule the server declined to explain.
   */
  hint?: string
}) {
  const { startDrag, addToStaging } = useBuildDrag()

  const onPress = (payload: BuildDragPayload, e: ReactPointerEvent) => {
    e.preventDefault()
    startDrag(payload, e.clientX, e.clientY)
  }

  return (
    <StagingTile
      className={`build-model-tile${locked ? ' build-model-tile--locked' : ''}`}
      canvasClassName="build-model-tile__canvas"
      labelClassName="build-model-tile__label"
      label={label}
      ariaLabel={locked ? `${label} — locked. ${hint ?? ''}`.trim() : `Add ${label} to the staging`}
      title={locked ? (hint ? `${label} — ${hint}` : label) : label}
      disabled={locked}
      // `target: 'toStaging'` — the original gesture (DOM ghost + parking-rect release).
      payload={{ kind, unitDefId, label, color, target: 'toStaging' }}
      onPress={onPress}
      onActivate={addToStaging}
      model={
        <ModelView
          kind={kind}
          unitDefId={unitDefId}
          race={race}
          color={color}
          leaderSlug={leaderSlug}
        />
      }
    >
      {/*
       * Stays in the DOM with the same text (a pre-existing test pins it verbatim) — only its
       * VISUAL presentation moved to a hover-revealed tooltip (`BuildOverlay.css`).
       */}
      {locked && hint && <LockHint hint={hint} />}
    </StagingTile>
  )
}
