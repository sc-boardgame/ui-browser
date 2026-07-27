/**
 * One draggable source tile in the building modal, for a "thing" that is real ART rather than a
 * real 3D MODEL — today, the worker and transport flat purchases (`kind: 'worker' | 'transport'`).
 * Same drag-source contract as `ModelTile` (pointer-down anywhere on the tile starts a free-
 * placement drag via `BuildDragContext`, same `build-model-tile` classes + label), but the visual
 * is a plain `<img>` of the offline-PROCESSED marker icon (`buildAssets.ts`'s
 * `factionWorkerIconArt`/`transportIconArt`, produced by `scripts/buildArtCrop.mjs` +
 * `scripts/prep-assets.mjs`) instead of a mini `<Canvas>`.
 *
 * Why an image here rather than `ModelTile` (see docs/agents/tasks/iteration4/
 * 02-marker-art-processing.md §3.3):
 *  - The brief names the *image assets* for these two purchases — a flat, processed icon is what
 *    those files are, not a placeholder for a missing model.
 *  - Each `ModelTile` mounts its own `<Canvas>` (a WebGL context + a 300px intrinsic min-width the
 *    CSS already fights around, `BuildOverlay.css`). Two fewer contexts in a modal that also
 *    hosts the parking `<Canvas>` and sits over the map `<Canvas>`.
 *  - The unit tiles below (in `BuildingModal.tsx`) keep `ModelTile` — units genuinely have
 *    models; worker/transport markers genuinely have flat art.
 *
 * `kind: 'unit'` is intentionally NOT supported here (no `unitDefId` prop) — units always render
 * via `ModelTile`; this component covers `'worker'`/`'transport'` and (Iteration 5, Stream 8 part
 * C, doc 09 §3.5/§11.1) `'building'`/`'module'`/`'base'` — the Buildings/Modules/Base pages' own
 * purchasable tiles, sourced from `legal` (never the catalog) and dragged into the parking space
 * through this SAME `target: 'toParking'` path, no new drag controller.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Race } from '../../engine/types'
import { useBuildDrag } from './buildDragApi'
import type { PlacedItemKind } from './buildComposition'
import type { ModuleType } from './moduleMarkerIcons'

export function ImageTile({
  kind,
  label,
  color,
  src,
  buildingDefId,
  moduleDefId,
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
}) {
  const { startDrag } = useBuildDrag()

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    // `target: 'toParking'` — the only gesture THIS TILE supports: it only ever drags a fresh
    // worker/transport/building/module/base from the building modal INTO the parking space,
    // matching `ModelTile`'s own drag-start call. (An item ALREADY IN the parking space is a
    // different drag source entirely — `ParkingCanvas.tsx`'s parked models, via
    // `hud/build/placementDrag.ts`'s `useParkingItemPress` — and, as of the Iteration 4 follow-up
    // (doc 04 §8) / this stream (doc 09 §3.5), every kind IS map-draggable; this tile itself never
    // becomes that source.)
    startDrag({ kind, buildingDefId, moduleDefId, label, color, target: 'toParking' }, e.clientX, e.clientY)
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
        <img className="build-model-tile__image" src={src} alt="" draggable={false} />
      </div>
      <span className="build-model-tile__label">{label}</span>
    </div>
  )
}
