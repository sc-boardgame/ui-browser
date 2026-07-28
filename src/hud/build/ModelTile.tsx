/**
 * One draggable source tile in the building modal: a mini `<Canvas>` framing a single 3D model
 * (worker, transport, or a track unit) plus its name label. The WHOLE tile is the drag source —
 * pointer-down anywhere on it starts a free-placement drag via `BuildDragContext` (a DOM drag, the
 * `useUnitBuildDrag` idiom), so the tile drops a matching model into the staging.
 *
 * Dragging is handled at the DOM tile level rather than via R3F mesh `onPointerDown`: the tile is a
 * plain DOM element, so a single consistent per-tile canvas frames every model identically and the
 * drag needs no scene-space raycast — the release is hit-tested against the parking rect in screen
 * space (`BuildDragContext`). No server calls.
 *
 * **Iteration 6, Stream J3 (doc `.../iteration6/12-inventory-overlay.md` §3.3)**: the tile gained a
 * `locked` state, additive and defaulting to `false` — every pre-existing call site renders
 * byte-identically. A locked tile is the Inventory's STRUCTURAL "you have not built the building
 * this unit hangs off" state: greyed, not a drag source, and carrying a `hint` that is printed
 * CATALOG information ("Requires Barracks 2"), never a legality verdict. It is emphatically NOT
 * "you can't build this right now" — `legal` is never consulted here or by the caller's
 * draggability decision (`buildAvailability.inventoryUnitDraggability`); an unlocked tile is a drag
 * source unconditionally, even with an empty `legal`, so the Inventory works as a between-turns
 * planning surface (doc 12 §1.1.1). The submit boundary is unchanged and still resolves against
 * `legal` at drag-OUT time.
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
  locked = false,
  hint,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  label: string
  race: Race
  color: string
  leaderSlug: LeaderSlug
  /** [J3, doc 12 §3.3] Structurally locked — greyed and not a drag source. Defaults to `false`,
   *  so every pre-J3 call site is unchanged. */
  locked?: boolean
  /** [J3, doc 12 §3.3] The printed-catalog reason a LOCKED tile is locked ("Requires Barracks 2").
   *  Ignored when `locked` is false — an unlocked tile never explains itself, because the only
   *  thing left to say would be a rule the server declined to explain. */
  hint?: string
}) {
  const { startDrag } = useBuildDrag()

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    // `target: 'toStaging'` — the original gesture (DOM ghost + parking-rect release). Iteration 4
    // added the discriminator; this call site's behaviour is unchanged.
    startDrag({ kind, unitDefId, label, color, target: 'toStaging' }, e.clientX, e.clientY)
  }

  return (
    <div
      className={`build-model-tile${locked ? ' build-model-tile--locked' : ''}`}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked || undefined}
      aria-label={locked ? `${label} — locked. ${hint ?? ''}`.trim() : `Drag ${label} into the staging`}
      title={locked ? (hint ? `${label} — ${hint}` : label) : label}
      // No handler at all when locked — not a disabled one. There is no drag to start, so there is
      // nothing for a pointer-down to swallow either (the Inventory has no click-to-do-anything
      // binding on a tile).
      onPointerDown={locked ? undefined : onPointerDown}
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
      {/* [fix(hud): "requires X" text is hover-only] Stays in the DOM with the same text (a
          pre-existing test pins it verbatim) — only its VISUAL presentation moved to a
          hover-revealed tooltip (`BuildOverlay.css`). `aria-hidden` keeps this decorative copy out
          of the accessibility tree; the always-on `aria-label`/`title` above already carry the
          same words for keyboard/assistive users, so nothing about this tile's information is
          hover-only for THEM. */}
      {locked && hint && (
        <span className="build-model-tile__hint" aria-hidden="true">
          {hint}
        </span>
      )}
    </div>
  )
}
