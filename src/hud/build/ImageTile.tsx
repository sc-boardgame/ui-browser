/**
 * One draggable source tile in the building modal, for a "thing" that is real ART rather than a
 * real 3D MODEL — today, the worker and transport flat purchases (`kind: 'worker' |
 * 'transport'`).
 * - The brief names the *image assets* for these two purchases — a flat, processed icon is what
 *   those files are, not a placeholder for a missing model.
 * - Each `ModelTile` mounts its own `<Canvas>` (a WebGL context + a 300px intrinsic min-width
 *   the CSS already fights around, `BuildOverlay.css`).
 *
 * Mirrors `ModelTile`'s identical `locked`/`hint` pair exactly, for the SAME reason and the same
 * DOM/class vocabulary — the only consumer that ever sets it is the Buildings page's MAXED tile
 * (`BuildingModal.tsx`'s `PurchaseTile`, `maxed` prop): greyed, not a drag source, `hint`
 * reading `'Max Level'` instead of a printed catalog rule.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Race } from '../../engine/types'
import { useBuildDrag } from './buildDragApi'
import { LockHint } from './LockHint'
import { onEnter } from '../common/pressable'
import type { PlacedItemKind } from './buildComposition'
import type { ModuleType } from './moduleMarkerIcons'
import { useHoldToDragPress } from '../common/dnd/useHoldToDragPress'
import type { PressPoint } from '../common/dnd/useHoldToDragPress'

/**
 * The kinds whose tiles live on the Inventory's **Buildings / Modules / Base** page, and the ONE
 * thing that decides — for this component — whether a finger drags on contact or has to hold
 * first.
 */
const HOLD_TO_DRAG_KINDS: ReadonlySet<PlacedItemKind> = new Set<PlacedItemKind>([
  'building',
  'module',
  'base',
])

export function ImageTile({
  kind,
  label,
  color,
  src,
  buildingDefId,
  moduleDefId,
  locked = false,
  hint,
}: {
  kind: Exclude<PlacedItemKind, 'unit'>
  label: string
  color: string
  src: string
  /** `kind: 'building'` only — the `BuildingDefId` the offering `legal` `PurchaseBuildingOrModule`
   *  names, carried through the drag so `BuildDragContext`'s release can compose the right cart
   *  item (`buildStore.addItem`'s trailing param). */
  buildingDefId?: string
  /** `kind: 'module'` only — the composite `ModuleDefId` (`{race, type}`, never stringified — see
   *  `buildComposition.ts`'s header on this point). */
  moduleDefId?: { race: Race; type: ModuleType }
  /**
   * Structurally locked — greyed and not a drag source. Defaults to `false`, so every pre-J5
   * call site is unchanged.
   */
  locked?: boolean
  /**
   * The printed reason a locked tile is locked (`'Max Level'` for a maxed building). Ignored
   * when `locked` is false.
   */
  hint?: string
}) {
  const { startDrag, addToStaging } = useBuildDrag()
  const payload = { kind, buildingDefId, moduleDefId, label, color, target: 'toStaging' } as const

  // `target: 'toStaging'` — the only gesture THIS TILE supports: it only ever drags a fresh
  // worker/transport/building/module/base from the building modal INTO the staging, matching
  // `ModelTile`'s own drag-start call.
  const begin = (at: PressPoint) => startDrag(payload, at.clientX, at.clientY)

  // Called unconditionally (it is a hook); WHETHER its handler is the one bound below is the
  // `HOLD_TO_DRAG_KINDS` decision.
  const holdThenMove = useHoldToDragPress(begin, () => addToStaging?.(payload))
  const holdsToDrag = HOLD_TO_DRAG_KINDS.has(kind)

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    if (holdsToDrag) holdThenMove(e)
    else begin(e)
  }

  // `kind === 'building'` only — see `BuildOverlay.css`'s `.build-model-tile--building` for what
  // this unlocks.
  const sizeClass = kind === 'building' ? ' build-model-tile--building' : ''
  // The other half of the hold gate, and it must move with it: the tile has to let the browser pan
  // again, or the hold would have bought a gesture the page is still forbidden to scroll with.
  // `.build-model-tile.build-model-tile--purchase` in `BuildOverlay.css` is that relaxation.
  const gestureClass = holdsToDrag ? ' build-model-tile--purchase' : ''

  return (
    <div
      className={`build-model-tile${sizeClass}${gestureClass}${locked ? ' build-model-tile--locked' : ''}`}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked || undefined}
      aria-label={
        locked ? `${label} — locked. ${hint ?? ''}`.trim() : `Add ${label} to the staging`
      }
      title={locked ? (hint ? `${label} — ${hint}` : label) : label}
      // No handler at all when locked — not a disabled one, mirroring `ModelTile`'s identical rule.
      onPointerDown={locked ? undefined : onPointerDown}
      onKeyDown={locked ? undefined : onEnter(() => addToStaging?.(payload))}
    >
      <div className="build-model-tile__canvas">
        <img className="build-model-tile__image" src={src} alt="" draggable={false} />
      </div>
      <span className="build-model-tile__label">{label}</span>
      {/*
       * Stays in the DOM with the same text (a pre-existing test pins it verbatim) — only its
       * VISUAL presentation moved to a hover-revealed tooltip (`BuildOverlay.css`).
       */}
      {locked && hint && <LockHint hint={hint} />}
    </div>
  )
}
