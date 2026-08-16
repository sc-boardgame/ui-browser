/**
 * One draggable source tile in the building modal: a single 3D model (worker, transport, or a track
 * unit) framed in its own mini `<Canvas>`, plus its name label. The WHOLE tile is the drag source —
 * pointer-down anywhere on it starts a free-placement drag via `BuildDragContext` (a DOM drag, the
 * `useUnitBuildDrag` idiom), so the tile drops a matching model into the staging.
 *
 * Dragging is handled at the DOM tile level rather than via R3F mesh `onPointerDown`: the tile is a
 * plain DOM element, so a single consistent per-tile canvas frames every model identically and the
 * drag needs no scene-space raycast — the release is hit-tested against the parking rect in screen
 * space (`BuildDragContext`). No server calls.
 *
 * **Iteration 7 (Setup staging rework)**: the tile box, its mini canvas + camera + light rig, the
 * label and the press→drag-start plumbing now come from `hud/common/staging/StagingTile.tsx` — the
 * shared component the Setup staging area renders its own tiles through, extracted so that surface
 * reuses this idiom instead of re-implementing it as text labels (which is what shipped, and what
 * the live report rejected). Nothing about THIS tile changed in the move: the same DOM element
 * shape, the same `.build-model-tile*` classes (this file's CSS still owns how a build tile looks),
 * the same `role`/`tabIndex`/`aria-*`/`title` values, the same camera (`MODEL_TILE_CAMERA` is that
 * geometry, verbatim), and the same `startDrag` call. Its tests pass unmodified, which is the
 * proof.
 *
 * **Iteration 13, M11 (doc `.../iteration13/04-milestones.md` §2 "M11", hazard H9)**: this tile's
 * `<Canvas>` — like every `StagingTile`'s — now mounts only while the tile is on screen (or near
 * it), via `StagingTile.tsx`'s own `useCanvasMountGate`. Nothing changed here: the gate lives
 * entirely inside `StagingTile`, so this file passes `model` exactly as before and a locked/unlocked
 * tile's drag affordance is unaffected either way (a tile with no canvas mounted yet is still the
 * same DOM drag source). See `hud/common/staging/canvasBudget.ts` for why this was necessary — the
 * measured worst case (the Terran Units page, 9 `ModelTile`s at once) and `ImageTile.tsx`'s header
 * for the full count including the map's and the parking canvas's own contexts.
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
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { StagingTile } from '../common/staging/StagingTile'
import { ModelView } from './buildModels'
import { useBuildDrag } from './buildDragApi'
import type { BuildDragPayload } from './buildDragApi'
import type { PlacedItemKind } from './buildComposition'
import { useHoldToDragPress } from '../common/dnd/useHoldToDragPress'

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

  // [live device defect — "in the inventory … if the swipe starts on a card, drag and drop is
  // automatically activated which prevents scrolling"] The drag no longer begins on contact for a
  // finger; it begins after a hold, so a swipe that starts on this tile scrolls the Inventory
  // instead. A MOUSE press is unchanged — `useHoldToDragPress` calls straight through — so this is
  // the same synchronous `startDrag` it always was on the desktop. See that hook's header.
  const payload: BuildDragPayload = { kind, unitDefId, label, color, target: 'toStaging' }
  const beginDrag = useHoldToDragPress((at) => startDrag(payload, at.clientX, at.clientY))

  const onPress = (_payload: BuildDragPayload, e: ReactPointerEvent) => {
    e.preventDefault()
    beginDrag(e)
  }

  return (
    <StagingTile
      className={`build-model-tile${locked ? ' build-model-tile--locked' : ''}`}
      canvasClassName="build-model-tile__canvas"
      labelClassName="build-model-tile__label"
      label={label}
      ariaLabel={locked ? `${label} — locked. ${hint ?? ''}`.trim() : `Drag ${label} into the staging`}
      title={locked ? (hint ? `${label} — ${hint}` : label) : label}
      disabled={locked}
      // `target: 'toStaging'` — the original gesture (DOM ghost + parking-rect release). Iteration 4
      // added the discriminator; this call site's behaviour is unchanged.
      payload={payload}
      onPress={onPress}
      model={<ModelView kind={kind} unitDefId={unitDefId} race={race} color={color} leaderSlug={leaderSlug} />}
    >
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
    </StagingTile>
  )
}
