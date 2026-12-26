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
 *
 *    **[Iteration 13, M11 — doc `.../iteration13/04-milestones.md` §2 "M11", hazard H9] Measured,
 *    not just asserted, and it's worse than "two fewer":** the build Inventory's Units page mounts
 *    one `ModelTile` per unit in the FULL per-race roster at once (no track selector any more, see
 *    `BuildingModal.tsx`'s `UnitsPage`) — **9** for Terran, the largest race
 *    (`engine/fixtures/catalog.ts`'s `buildTracks`), on top of the always-mounted map `<Canvas>`
 *    (`App.tsx`) and the Build overlay's own single parking `StagingCanvas`: **11 simultaneous
 *    contexts** for that one page alone. This is a STATIC count over the code and its own real
 *    data, not a device measurement (none was taken — no hardware was available this run; that
 *    remains M12's job). It is well past the plan's "~8 simultaneous contexts" bound, which is why
 *    `hud/common/staging/StagingTile.tsx` — the shared component both `ModelTile` and every other
 *    per-tile staging surface render their canvas through — now gates each tile's `<Canvas>` behind
 *    `canvasBudget.ts`'s `useCanvasMountGate`: only tiles on screen (or near it) mount a live
 *    context, so a long Inventory page no longer holds all of them at once. `ModelTile` itself
 *    needed no change for this — the gate lives entirely inside `StagingTile`.
 *  - The unit tiles below (in `BuildingModal.tsx`) keep `ModelTile` — units genuinely have
 *    models; worker/transport markers genuinely have flat art.
 *
 * `kind: 'unit'` is intentionally NOT supported here (no `unitDefId` prop) — units always render
 * via `ModelTile`; this component covers `'worker'`/`'transport'` and (Iteration 5, Stream 8 part
 * C, doc 09 §3.5/§11.1) `'building'`/`'module'`/`'base'` — the Buildings/Modules/Base pages' own
 * purchasable tiles, dragged into the staging through this SAME `target: 'toStaging'` path, no new
 * drag controller. (Iteration 6, Stream J5 — doc `.../iteration6/12-inventory-overlay.md` §4: the
 * roster these tiles come from is now the catalog, not `legal` — see `BuildingModal.tsx`'s
 * `BuildingsModulesPage`.)
 *
 * **[live device defect — the drag/scroll arbitration on the Buildings / Modules / Base page]** The
 * three purchase kinds (`'building' | 'module' | 'base'`) no longer start their drag on contact
 * under a finger: they press through `hud/common/dnd/useHoldToDragPress` and carry
 * `.build-model-tile--purchase`, which relaxes their `touch-action`. `'worker'`/`'transport'` — the
 * Units page's two flat tiles — are unchanged, and so is every mouse gesture on every kind. See
 * `HOLD_TO_DRAG_KINDS` below for the report and the measurement, and `useHoldToDragPress`'s header
 * for why the hook and the CSS are only ever correct together.
 *
 * **Iteration 6, Stream J5 (doc 12 §4)**: gained a `locked` state, additive and defaulting to
 * `false` — every pre-J5 call site (worker, transport, and every unmaxed building/module/base)
 * renders byte-identically. Mirrors `ModelTile`'s identical `locked`/`hint` pair (doc 12 §3.3)
 * exactly, for the SAME reason and the same DOM/class vocabulary — the only consumer that ever sets
 * it is the Buildings page's MAXED tile (`BuildingModal.tsx`'s `PurchaseTile`, `maxed` prop):
 * greyed, not a drag source, `hint` reading `'Max Level'` instead of a printed catalog rule. It is a
 * STRUCTURAL fact ("there is no next level to buy"), never a `legal` read — see
 * `buildingsModulesRoster.inventoryBuildingDraggability`'s own doc comment.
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
 * thing that decides — for this component — whether a finger drags on contact or has to hold first.
 *
 * [live device defect] *"in the inventory the drag and drop vs scroll behavior is buggy on the
 * build page with buildings modules and base. For some reason, sometimes drag and drop just isn't
 * enabled and it always falls back to scroll."* On that page the answer to "drag or scroll?" was
 * decided by which pixel the finger landed on — the `touch-action: none` tile box dragged on
 * contact, everything around it (the in-play line above, the cost line below, the section headings,
 * the dividers, the empty grid tracks beside a two-tile section) scrolled — and nothing says which
 * you are on until the finger has already moved. The gesture decides now, exactly as it already did
 * on the Technology page: a swipe scrolls wherever it starts, a hold-then-move drags.
 *
 * `'worker'`/`'transport'` are deliberately NOT in this set: they are the Units page's two flat
 * tiles, that page was not reported, and its `.build-model-tile` keeps `touch-action: none`. See
 * `useHoldToDragPress`'s header — the hook and the CSS relaxation are only ever correct together.
 */
const HOLD_TO_DRAG_KINDS: ReadonlySet<PlacedItemKind> = new Set<PlacedItemKind>(['building', 'module', 'base'])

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
  /** [J5, doc 12 §4] Structurally locked — greyed and not a drag source. Defaults to `false`, so
   *  every pre-J5 call site is unchanged. */
  locked?: boolean
  /** [J5, doc 12 §4] The printed reason a locked tile is locked (`'Max Level'` for a maxed
   *  building). Ignored when `locked` is false. */
  hint?: string
}) {
  const { startDrag, addToStaging } = useBuildDrag()
  const payload = { kind, buildingDefId, moduleDefId, label, color, target: 'toStaging' } as const

  // `target: 'toStaging'` — the only gesture THIS TILE supports: it only ever drags a fresh
  // worker/transport/building/module/base from the building modal INTO the staging,
  // matching `ModelTile`'s own drag-start call. (An item ALREADY IN the staging is a
  // different drag source entirely — `StagingCanvas.tsx`'s parked models, via
  // `hud/build/placementDrag.ts`'s `useStagingItemPress` — and, as of the Iteration 4 follow-up
  // (doc 04 §8) / this stream (doc 09 §3.5), every kind IS map-draggable; this tile itself never
  // becomes that source.)
  const begin = (at: PressPoint) =>
    startDrag(payload, at.clientX, at.clientY)

  // Called unconditionally (it is a hook); WHETHER its handler is the one bound below is the
  // `HOLD_TO_DRAG_KINDS` decision. A mouse is byte-identical either way — the hook passes every
  // non-`'touch'`/`'pen'` pointer straight through to `begin` in the same synchronous call the
  // untouched branch makes — so this only ever moves the FINGER gesture, and only on the three
  // kinds that were reported.
  const holdThenMove = useHoldToDragPress(begin, () => addToStaging?.(payload))
  const holdsToDrag = HOLD_TO_DRAG_KINDS.has(kind)

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    if (holdsToDrag) holdThenMove(e)
    else begin(e)
  }

  // [fix(hud): make building tiles larger] `kind === 'building'` only — see `BuildOverlay.css`'s
  // `.build-model-tile--building` for what this unlocks. Modules/base/worker/transport are
  // unaffected, keeping the shipped sizing the maintainer's report didn't ask to change.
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
      aria-label={locked ? `${label} — locked. ${hint ?? ''}`.trim() : `Add ${label} to the staging`}
      title={locked ? (hint ? `${label} — ${hint}` : label) : label}
      // No handler at all when locked — not a disabled one, mirroring `ModelTile`'s identical rule.
      onPointerDown={locked ? undefined : onPointerDown}
      onKeyDown={locked ? undefined : onEnter(() => addToStaging?.(payload))}
    >
      <div className="build-model-tile__canvas">
        <img className="build-model-tile__image" src={src} alt="" draggable={false} />
      </div>
      <span className="build-model-tile__label">{label}</span>
      {/* [fix(hud): "requires X" text is hover-only] Stays in the DOM with the same text (a
          pre-existing test pins it verbatim) — only its VISUAL presentation moved to a
          hover-revealed tooltip (`BuildOverlay.css`). `aria-hidden` keeps this decorative copy out
          of the accessibility tree; the always-on `aria-label`/`title` above already carry the
          same words for keyboard/assistive users, so nothing about this tile's information is
          hover-only for THEM. */}
      {locked && hint && <LockHint hint={hint} />}
    </div>
  )
}
