/**
 * The parking-space → map placement gesture, hud side (Iteration 4, Stream D, docs
 * .../iteration4/04 §§3, 5.3 — extended by the Iteration 4 FOLLOW-UP, doc 04 §8, to cover the two
 * commands that iteration deliberately scoped out). Three things live here, in order of
 * increasing impurity:
 *
 *  1. `isClickNotDrag` — the pure click-vs-drag discriminator. A parked model's press used to be a
 *     plain `onClick` that removed the item; it now has to serve BOTH meanings, so a release
 *     within `DRAG_THRESHOLD_PX` of the press is still a click (remove), and anything further is a
 *     drag onto the map.
 *  2. `trackPlacementGround` / `releasePlacementDrag` — the drag's two window-event bodies, driven
 *     by `BuildDragContext`'s single set of listeners (§4.3: one provider, two release rules).
 *  3. `useParkingItemPress` — the per-item orchestration hook `ParkingCanvas` binds.
 *
 * WHY A `window` LISTENER CAN DRIVE A WORLD POSITION AT ALL (doc 04 §1, the insight the whole
 * stream rests on): `CameraController.groundHitFromClient(x, y)` — reached from outside the R3F
 * tree via `live/cameraRegistry` — is pure math over the camera and the ground plane. It does not
 * care which DOM element is under the pointer, whether a `position: fixed` modal is in the way, or
 * whether the map canvas ever saw the event. So the drag crosses the portal boundary, the
 * z-index and the renderer without any of them being involved.
 *
 * THREE COMMANDS, THREE RELEASE RULES (doc 04 §8, now built — originally deferred): all three
 * `PlacedItemKind`s are draggable out of the parking space in live mode, but each resolves and
 * submits differently, because each targets something different:
 *  - `kind: 'unit'` → `BuildUnit(order, unit, areaIndex, payment, destroys)` — resolved against a
 *    planet AREA (`resolveBuildPlacementTarget`, unchanged from the original Stream D).
 *  - `kind: 'worker'` → `BuildWorkers(order, count, payment)` — no map target at all (`count` is
 *    always `1` here — see `submitBuildWorkersPlacement`'s header). The release rule is instead a
 *    DOM-rect check: released ANYWHERE OUTSIDE the parking space's own drop area fires the build;
 *    released inside it (or the rect can't be read) is a no-op, so this never fires from what
 *    reads, to the player, as "still fiddling inside the modal."
 *  - `kind: 'transport'` → `BuildTransport(order, route, payment)` — resolved against a route/
 *    z-axis snappoint (`resolveTransportPlacementTarget`), mirroring the unit case but against
 *    `RouteMarkers.tsx`'s targets instead of `AreaMarkers`'.
 *
 * LIVE-ONLY (doc 04 §7): the gesture is gated at the entry point on `useIsLiveMode()` (+ the
 * relevant `useBuildableNow`/`useBuildableWorkersNow`/`useBuildableTransportNow` presence check for
 * the inert/warning tint only — never the drag itself, hookup guide §3.4), never inside a store. In
 * mock mode a parked item is not draggable to the map at all and the parking modal says so.
 */
import { useCallback, useRef } from 'react'
import { getLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import {
  resolveBuildPlacementTarget,
  resolveTransportPlacementTarget,
} from '../../live/buildDrop'
import {
  submitBuildPlacement,
  submitBuildTransportPlacement,
  submitBuildWorkersPlacement,
} from '../../live/liveGestures'
import { stagedToPaymentWire } from '../../live/buildPayment'
import { useLiveStore } from '../../live/liveStore'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { setPlacementGround, usePlacementStore } from '../../state/placementStore'
import type { PlacementDrag } from '../../state/placementStore'
import type { BuildDragApi } from './buildDragApi'
import { useBuildStore } from './buildStore'
import { dropPositionInRect } from './buildComposition'
import type { PlacedItem } from './buildComposition'
import { getParkingDropRect } from './parkingDropTarget'
import { unitCostFromTracks } from './buildCost'
import type { RaceBuildCosts, ResourceCost } from '../../engine/types'

/** A release within this many CSS pixels of the press reads as a click, not a drag. Matches the
 *  spirit of `sceneConstants.CLICK_TRAVEL_THRESHOLD_PX` (the planet click-vs-pan discriminator)
 *  but is deliberately its own, tighter constant: this press begins inside a small modal canvas
 *  where a 4px slip is already an intentional movement. */
export const DRAG_THRESHOLD_PX = 4

/** `unitDefId`'s printed cost, straight off the FULL catalog — every race's tracks flattened
 *  together rather than filtered to the local player's own race first. Safe because
 *  `BuildableUnitDef.unitDefId` is the wire-contract id and globally unique across races (no two
 *  races share one); this sidesteps re-deriving "which race is the local player" (`BuildOverlay.tsx`'s
 *  `RACE_BY_SLUG`/`leaderSlugFromHeroArt` dance) just to answer a lookup that doesn't need it.
 *
 *  `worker`/`transport` costs, by contrast, do need the local player's race (`RaceBuildCosts` is
 *  keyed `Record<Race, RaceBuildCosts>`, and worker/transport ids aren't globally unique the way a
 *  `unitDefId` is) — rather than re-derive it a second time here, that cost is captured at
 *  drag-START, in `useParkingItemPress`, from the `raceCosts` prop `ParkingSpaceModal` already
 *  resolves once (see `PlacementDrag`'s own header in `state/placementStore.ts`). */
function costOfUnit(unitDefId: string): ResourceCost {
  const { terran, protoss, zerg } = useGameStore.getState().catalog.buildTracks
  return unitCostFromTracks(unitDefId, [...terran, ...protoss, ...zerg])
}

/** True when a press→release travel of `(dx, dy)` CSS pixels should be treated as a CLICK (remove
 *  the parked item) rather than a DRAG. Pure; the boundary itself counts as a click. */
export function isClickNotDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX
}

/** `pointermove` body: refresh the module-level ground ref the scene's `BuildPlacementLayer` reads
 *  in `useFrame`. Never touches React or zustand state — see `placementStore`'s header. Written on
 *  every placement drag regardless of `kind` (harmless for `worker`, whose release rule never
 *  reads it — see this file's header). */
export function trackPlacementGround(clientX: number, clientY: number): void {
  setPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)
}

/**
 * `pointerup` body — the full release sequence (doc 04 §5.3, extended by doc 04 §8), in exactly
 * this order:
 *
 * ```
 * endDrag(); setPlacementGround(null); buildDragStore.setActive(null)
 *  └─ dispatch on drag.kind → releaseUnitPlacement / releaseWorkerPlacement /
 *     releaseTransportPlacement (below) — each resolves its own target (or DOM-rect rule for
 *     workers), submits its own command, and rolls the cart item back on rejection/miss.
 * ```
 *
 * The shared header/preamble (ending the drag, clearing the ground ref, dropping the
 * `AreaMarkers` highlight) always runs, even when no drag is in flight — mirrors the original
 * unit-only sequence exactly.
 */
export async function releasePlacementDrag(clientX: number, clientY: number): Promise<void> {
  const drag = usePlacementStore.getState().drag
  usePlacementStore.getState().endDrag()
  setPlacementGround(null)
  useBuildDragStore.getState().setActive(null)
  if (!drag) return

  if (drag.kind === 'unit') {
    await releaseUnitPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'worker') {
    await releaseWorkerPlacement(drag, clientX, clientY)
    return
  }
  await releaseTransportPlacement(drag, clientX, clientY)
}

/**
 * `kind: 'unit'` release (doc 04 §5.3, unchanged by the follow-up): resolve the area under the
 * cursor, provisionally place, submit the composed `BuildUnit`, then either `consume` the spent
 * staging (accepted) or `restoreItem` the captured cart entry (rejected/errored/miss).
 *
 * **Live-defect fix (reported from real use — full story in `live/buildPayment.ts`'s header):**
 * an accepted build used to `buildStagingStore.clear()` unconditionally, wiping every staged
 * worker even when the payment only needed some of them. Now it `consume`s exactly the `spent`
 * map `stagedToPaymentWire` drew on for THIS submission — the remaining staged workers (and the
 * minerals/gas they represent) stay right where the player left them.
 */
async function releaseUnitPlacement(
  drag: Extract<PlacementDrag, { kind: 'unit' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  const target = resolveBuildPlacementTarget(drag.unitDefId, clientX, clientY)
  if (!target) return // miss → snap-back; the item never left the cart

  // Captured BEFORE removeItem so the rollback can re-insert this exact record (id + x/y).
  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return

  const pendingId = usePlacementStore.getState().addPending({
    unitDefId: drag.unitDefId,
    uiPlanetId: target.uiPlanetId,
    areaIndex: target.areaIndex,
    world: target.ground,
  })
  useBuildStore.getState().removeItem(drag.placedItemId)

  // Captured in this same synchronous tick, before the await — guaranteed to be exactly what
  // `submitBuildPlacement` itself reads/uses for the composition, so recomputing `spent` from
  // them below (a pure, total function) is safe even if a re-seed lands mid-await.
  const staged = useBuildStagingStore.getState().staged
  const cost = costOfUnit(drag.unitDefId)
  const cards = useGameStore.getState().localPlayer.resourceCards
  const index = useLiveStore.getState().index

  const outcome = await submitBuildPlacement(drag.unitDefId, target.uiPlanetId, target.areaIndex, staged, cost)

  usePlacementStore.getState().removePending(pendingId)
  if (outcome.kind === 'ok') {
    if (index) {
      const composition = stagedToPaymentWire(staged, cards, cost, index)
      if (composition.kind === 'ok') useBuildStagingStore.getState().consume(composition.spent)
    }
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'worker'` release (Iteration 4 follow-up, doc 04 §8). `BuildWorkers` has no map target at
 * all, so there is nothing to raycast — the maintainer's rule ("dragging them anywhere outside the
 * parking space results in payment and the actual build command being fired") is a DOM-rect check
 * against the SAME parking drop area `buildComposition.dropPositionInRect`/`getParkingDropRect`
 * already hit-test the `'toParking'` gesture against, just inverted: a position that resolves
 * INSIDE the rect (or the rect can't be read at all) is the no-op; only a genuine miss — outside —
 * fires the build. This must never fire from a release that is still, functionally, "inside the
 * modal fiddling with the item," which the DOM-rect check guarantees for free.
 *
 * **Count derivation — one worker per dragged cart item.** `BuildWorkers(order, count, payment)`
 * is submitted VERBATIM as the server offers it (`matchBuildWorkers`, `commandBridge.ts`), never
 * constructed here: `legalBuildWorkers` in the engine always offers `count: 1` (see that matcher's
 * doc comment, quoting the engine's own javadoc — "count = 1 is the one representative quantity
 * offered"). One `PlacedItem` of `kind: 'worker'` therefore maps to exactly one submitted
 * `BuildWorkers`, and the natural reading — each parked worker item IS one worker — falls straight
 * out of the data: there is no other count the server would ever hand back to select.
 */
async function releaseWorkerPlacement(
  drag: Extract<PlacementDrag, { kind: 'worker' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  const rect = getParkingDropRect()
  // Inside the rect, or no rect to test against at all (defensive — the modal is mounted for the
  // whole duration of this drag), is a NO-OP: never fire a real payment+build from a release the
  // player experiences as still being over the parking space.
  if (!rect || dropPositionInRect(rect, clientX, clientY)) return

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const cards = useGameStore.getState().localPlayer.resourceCards
  const index = useLiveStore.getState().index

  const outcome = await submitBuildWorkersPlacement(staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (index) {
      const composition = stagedToPaymentWire(staged, cards, drag.cost, index)
      if (composition.kind === 'ok') useBuildStagingStore.getState().consume(composition.spent)
    }
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'transport'` release (Iteration 4 follow-up, doc 04 §8): resolve the route/z-axis
 * snappoint under the cursor (`resolveTransportPlacementTarget` — a structural search, same
 * "always allow, but show it's illegal" property `resolveBuildPlacementTarget` has for units: a
 * miss is a silent snap-back, but a resolved-yet-illegal route still reaches
 * `submitBuildTransportPlacement`, which is the one that actually toasts), then submit the
 * composed `BuildTransport`. No `PendingUnit`-equivalent provisional token is rendered on the map
 * for a pending transport placement — unlike a unit, there is no `UnitModel` this represents, and
 * the ~1-RTT re-seed lands the real route marker just as promptly either way.
 */
async function releaseTransportPlacement(
  drag: Extract<PlacementDrag, { kind: 'transport' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  const target = resolveTransportPlacementTarget(clientX, clientY)
  if (!target) return // miss → snap-back; the item never left the cart

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const cards = useGameStore.getState().localPlayer.resourceCards
  const index = useLiveStore.getState().index

  const outcome = await submitBuildTransportPlacement(target.uiRouteId, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (index) {
      const composition = stagedToPaymentWire(staged, cards, drag.cost, index)
      if (composition.kind === 'ok') useBuildStagingStore.getState().consume(composition.spent)
    }
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/** The minimum an R3F `ThreeEvent<PointerEvent>` needs to satisfy for the press handler — kept
 *  structural so this module needs no `@react-three/fiber` import and the hook is callable from a
 *  plain DOM handler too. */
export interface PressEventLike {
  button: number
  clientX: number
  clientY: number
  stopPropagation: () => void
}

/**
 * One parked item's press lifecycle. Returns the `onPointerDown` handler to bind.
 *
 * `startDrag` is passed IN rather than pulled from `useBuildDrag()` inside the caller: the parked
 * models live inside the parking `<Canvas>` (a separate R3F reconciler), so the context is read
 * once in `ParkingSpaceModal` — plain DOM, unambiguously under the provider — and threaded down as
 * a prop, exactly as `onHoverItem` already is. No reliance on context crossing the renderer.
 *
 * On press: record the origin and bind window listeners. On the first move past the threshold the
 * drag begins (placement state + the free `AreaMarkers` ring-highlight via `buildDragStore.setActive`
 * for `kind: 'unit'` only, plus the first ground sample for every kind) and this hook hands the
 * pointer over to `BuildDragProvider`'s listeners. A release before that threshold is the
 * prototype's remove-on-click, unchanged, for any kind.
 *
 * `raceCosts` (Iteration 4 follow-up, doc 04 §8): only consulted for `kind: 'worker'`/`'transport'`
 * — the printed cost is captured into the `PlacementDrag` at drag-start (see that type's own
 * header in `state/placementStore.ts` for why here rather than re-derived at release time).
 */
export function useParkingItemPress(opts: {
  item: PlacedItem
  /** Whether this item may be dragged onto the map at all (live mode — see
   *  `parkingDraggability.ts`; no longer gated on any per-item legality check). */
  draggable: boolean
  label: string
  color: string
  /** The local player's race's flat build costs — only read for `kind: 'worker'`/`'transport'`. */
  raceCosts: RaceBuildCosts
  startDrag: BuildDragApi['startDrag']
  onClick: (id: string) => void
}): (e: PressEventLike) => void {
  // Held in a ref (refreshed every render) so the window listeners bound below read the CURRENT
  // props at event time without the handler having to be re-created — the same trick
  // `BuildDragContext` uses for its in-flight payload.
  const optsRef = useRef(opts)
  optsRef.current = opts

  return useCallback(
    (e: PressEventLike) => {
      if (e.button !== 0) return
      e.stopPropagation()
      const origin = { x: e.clientX, y: e.clientY }
      let started = false

      const detach = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      const onMove = (ev: PointerEvent) => {
        if (started) return
        const current = optsRef.current
        if (!current.draggable) return
        // A 'unit' item with no unitDefId can't be placed (shouldn't happen — see
        // `PlacedItem.unitDefId`'s own doc) — every other kind has no such precondition.
        if (current.item.kind === 'unit' && !current.item.unitDefId) return
        if (isClickNotDrag(ev.clientX - origin.x, ev.clientY - origin.y)) return
        started = true
        detach() // BuildDragProvider owns the pointer from here

        if (current.item.kind === 'unit' && current.item.unitDefId) {
          usePlacementStore.getState().startDrag({
            kind: 'unit',
            placedItemId: current.item.id,
            unitDefId: current.item.unitDefId,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
          })
          // Free reuse: this is the same store `AreaMarkers` already watches, so every legal area
          // ring-highlights for the dragged unit type with nothing new built (doc 04 §3).
          useBuildDragStore.getState().setActive(current.item.unitDefId)
        } else if (current.item.kind === 'worker' || current.item.kind === 'transport') {
          usePlacementStore.getState().startDrag({
            kind: current.item.kind,
            placedItemId: current.item.id,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: current.item.kind === 'worker' ? current.raceCosts.worker : current.raceCosts.transport,
          })
        }
        trackPlacementGround(ev.clientX, ev.clientY)
        current.startDrag(
          {
            kind: current.item.kind,
            unitDefId: current.item.unitDefId,
            label: current.label,
            color: current.color,
            target: 'toMap',
          },
          ev.clientX,
          ev.clientY,
        )
      }
      const onUp = (ev: PointerEvent) => {
        detach()
        if (started) return
        const current = optsRef.current
        if (isClickNotDrag(ev.clientX - origin.x, ev.clientY - origin.y)) {
          current.onClick(current.item.id)
        }
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    // Every value the handler needs is read through `optsRef` at event time, so the handler
    // itself never goes stale and needs no deps — one stable identity per mounted item.
    [],
  )
}
