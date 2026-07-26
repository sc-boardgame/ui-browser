/**
 * The parking-space → map placement gesture, hud side (Iteration 4, Stream D, docs
 * .../iteration4/04 §§3, 5.3). Three things live here, in order of increasing impurity:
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
 * OUT OF SCOPE, deliberately (doc 04 §8): only `kind: 'unit'` cart items are draggable to the map.
 * `worker` and `transport` are different commands — `BuildWorkers` has no map target at all (it's
 * a count) and `BuildTransport` targets a route, not a planet area. Dragging either onto the map
 * is a no-op snap-back this iteration; that is a scope boundary, not a bug.
 *
 * LIVE-ONLY (doc 04 §7): the gesture is gated at the entry point on `useIsLiveMode()` +
 * `useBuildableNow()` (hookup guide §3.4), never inside a store. In mock mode a parked item is not
 * draggable to the map at all and the parking modal says so — adding a second optimistic
 * `gameStore` mutation for a command that has a real path is exactly what
 * `12-live-map.md` §12.4.2's no-optimism decision exists to prevent.
 */
import { useCallback, useRef } from 'react'
import { getLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import { resolveBuildPlacementTarget } from '../../live/buildDrop'
import { submitBuildPlacement } from '../../live/liveGestures'
import { stagedToPaymentWire } from '../../live/buildPayment'
import { useLiveStore } from '../../live/liveStore'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { setPlacementGround, usePlacementStore } from '../../state/placementStore'
import type { BuildDragApi } from './buildDragApi'
import { useBuildStore } from './buildStore'
import type { PlacedItem } from './buildComposition'
import { unitCostFromTracks } from './buildCost'
import type { ResourceCost } from '../../engine/types'

/** A release within this many CSS pixels of the press reads as a click, not a drag. Matches the
 *  spirit of `sceneConstants.CLICK_TRAVEL_THRESHOLD_PX` (the planet click-vs-pan discriminator)
 *  but is deliberately its own, tighter constant: this press begins inside a small modal canvas
 *  where a 4px slip is already an intentional movement. */
export const DRAG_THRESHOLD_PX = 4

/** `unitDefId`'s printed cost, straight off the FULL catalog — every race's tracks flattened
 *  together rather than filtered to the local player's own race first. Safe because
 *  `BuildableUnitDef.unitDefId` is the wire-contract id and globally unique across races (no two
 *  races share one); this sidesteps re-deriving "which race is the local player" (`BuildOverlay.tsx`'s
 *  `RACE_BY_SLUG`/`leaderSlugFromHeroArt` dance) just to answer a lookup that doesn't need it. */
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
 *  in `useFrame`. Never touches React or zustand state — see `placementStore`'s header. */
export function trackPlacementGround(clientX: number, clientY: number): void {
  setPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)
}

/**
 * `pointerup` body — the full release sequence (doc 04 §5.3), in exactly this order:
 *
 * ```
 * endDrag(); setPlacementGround(null); buildDragStore.setActive(null)
 *  ├─ MISS → done. The item never left the cart; ParkingCanvas re-shows it. (Snap-back.)
 *  └─ HIT
 *      ├─ capture the cart item BEFORE removing it (so restoreItem gets its original id + x/y)
 *      ├─ addPending(...)              → the provisional model on the board
 *      ├─ removeItem(...)              → it leaves the parking space
 *      ├─ await submitBuildPlacement(..., cost)
 *      ├─ ok       → removePending; buildStagingStore.consume(spent) — NOT clear() (see below)
 *      └─ rejected/error → removePending; buildStore.restoreItem(captured item)
 * ```
 *
 * The pending entry is created and destroyed inside this one awaited call, which is why no
 * re-seed subscription is needed to reap it (doc 04 §6).
 *
 * **Live-defect fix (reported from real use — full story in `live/buildPayment.ts`'s header):**
 * an accepted build used to `buildStagingStore.clear()` unconditionally, wiping every staged
 * worker even when the payment only needed some of them. Now it `consume`s exactly the
 * `spent` map `stagedToPaymentWire` drew on for THIS submission — the remaining staged workers
 * (and the minerals/gas they represent) stay right where the player left them, ready for the next
 * placement in the same cart. `cost` is computed here (not in `live/**`, which may not import
 * `hud/build/buildCost.ts`) from the FULL catalog — every race's tracks flattened together, since
 * `unitDefId` strings are globally unique — so no race/leaderSlug derivation is duplicated from
 * `BuildOverlay.tsx`.
 */
export async function releasePlacementDrag(clientX: number, clientY: number): Promise<void> {
  const drag = usePlacementStore.getState().drag
  usePlacementStore.getState().endDrag()
  setPlacementGround(null)
  useBuildDragStore.getState().setActive(null)
  if (!drag) return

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
    // The staged workers are now fixed by gamestate; the next re-seed renders them as placed.
    // Live-defect fix (see this file's + `live/buildPayment.ts`'s header): remove ONLY what was
    // actually SPENT on the accepted payment — never `clear()` here, which would also wipe every
    // surplus worker the player staged but didn't need for this one unit.
    if (index) {
      const composition = stagedToPaymentWire(staged, cards, cost, index)
      if (composition.kind === 'ok') useBuildStagingStore.getState().consume(composition.spent)
    }
    return
  }
  // Rejected or errored: the toast already named the reason (`submitBuildPlacement` reports it).
  // Put the piece back exactly where it was dragged from, and LEAVE the staging alone so the
  // player can correct the payment and try again.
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
 * drag begins (placement state + the free `AreaMarkers` ring-highlight via
 * `buildDragStore.setActive` + the first ground sample) and this hook hands the pointer over to
 * `BuildDragProvider`'s listeners. A release before that threshold is the original click →
 * `onClick(item.id)` (the prototype's remove-on-click, unchanged).
 */
export function useParkingItemPress(opts: {
  item: PlacedItem
  /** Whether this item may be dragged onto the map at all (live + a legal BuildUnit exists). */
  draggable: boolean
  label: string
  color: string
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
        if (!current.draggable || current.item.kind !== 'unit' || !current.item.unitDefId) return
        if (isClickNotDrag(ev.clientX - origin.x, ev.clientY - origin.y)) return
        started = true
        detach() // BuildDragProvider owns the pointer from here
        usePlacementStore.getState().startDrag({
          placedItemId: current.item.id,
          unitDefId: current.item.unitDefId,
          label: current.label,
          origin: { x: current.item.x, y: current.item.y },
        })
        // Free reuse: this is the same store `AreaMarkers` already watches, so every legal area
        // ring-highlights for the dragged unit type with nothing new built (doc 04 §3).
        useBuildDragStore.getState().setActive(current.item.unitDefId)
        trackPlacementGround(ev.clientX, ev.clientY)
        current.startDrag(
          {
            kind: 'unit',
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
