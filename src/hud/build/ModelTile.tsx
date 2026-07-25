/**
 * One draggable source tile in the building modal: a mini `<Canvas>` framing a single 3D model
 * (worker, transport, or a track unit) plus its name label. The WHOLE tile is the drag source —
 * pointer-down anywhere on it starts a free-placement drag via `BuildDragContext` (a DOM drag, the
 * `useUnitBuildDrag` idiom), so the tile drops a matching model into the parking space.
 *
 * Dragging is handled at the DOM tile level rather than via R3F mesh `onPointerDown`: the tile is a
 * plain DOM element, so a single consistent per-tile canvas frames every model identically and the
 * drag needs no scene-space raycast — the release is hit-tested against the parking rect in screen
 * space (`BuildDragContext`). No server calls.
 */
import { Canvas } from '@react-three/fiber'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { BuildLights, ModelView } from './buildModels'
import { useBuildDrag } from './buildDragApi'
import type { PlacedItemKind } from './buildComposition'

export function ModelTile({
  kind,
  unitDefId,
  label,
  race,
  color,
  leaderSlug,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  label: string
  race: Race
  color: string
  leaderSlug: LeaderSlug
}) {
  const { startDrag } = useBuildDrag()

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    // `target: 'toParking'` — the original gesture (DOM ghost + parking-rect release). Iteration 4
    // added the discriminator; this call site's behaviour is unchanged.
    startDrag({ kind, unitDefId, label, color, target: 'toParking' }, e.clientX, e.clientY)
  }

  return (
    <div
      className="build-model-tile"
      role="button"
      tabIndex={0}
      aria-label={`Drag ${label} into the parking space`}
      title={label}
      onPointerDown={onPointerDown}
    >
      <div className="build-model-tile__canvas">
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 0.45, 1.05], fov: 40, near: 0.01, far: 100 }}
          onCreated={({ camera }) => camera.lookAt(0, 0.18, 0)}
        >
          <BuildLights />
          <ModelView kind={kind} unitDefId={unitDefId} race={race} color={color} leaderSlug={leaderSlug} />
        </Canvas>
      </div>
      <span className="build-model-tile__label">{label}</span>
    </div>
  )
}
