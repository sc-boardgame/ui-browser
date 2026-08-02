/**
 * CombatDragProvider — the combat viewport's one drag controller (doc 04 §3).
 *
 * Milestone **D.1** — filled in from the Wave-0 skeleton (which rendered `{children}` and provided
 * nothing, deliberately NOT `return null`, so `<CombatStagingArea>` could mount three waves earlier
 * without blanking the viewport). Owns this file, `combatDragApi.ts`, `combatDragStore.ts` and
 * `combatDragPointer.ts`.
 *
 * ## The gesture, end to end
 *
 * ```
 * pointerdown on a staging tile (DOM, band 2 right — CombatStagingArea, B.6, already wired)
 *   └─ startDrag({ kind: 'combatUnit', unitId, from, unitDefId, color }, clientX, clientY)
 *        └─ combatDragStore.begin(payload)        ← discrete: one React state flip
 *        └─ window pointermove/pointerup/pointercancel listeners attached
 *
 * pointermove (every event, NO React state, NO store write)
 *   └─ setCombatPointer(clientX, clientY)         ← module-level ref only
 *        (D.3's <CombatDragGhost> reads this in useFrame to move the model AND to drive the hover
 *         highlight via its own nearestSlot/setHoveredSlotId call — see the note below on why that
 *         is NOT done here)
 *
 * pointerup
 *   └─ resolveRelease(payload, clientX, clientY):
 *        table = combatSlots(current layout) → distance/aspect/panX → combatGroundPoint → ground
 *        candidates = candidateSlotsFor(payload, table)   (combatDrop.ts, D.2)
 *        slot = nearestSlot(ground, candidates, COMBAT_SNAP_RADIUS)
 *        release = resolveCombatRelease(payload, slot)     (combatDrop.ts, D.2)
 *   └─ 'assign'   → combatStore.assignSupport(unitId, row)
 *   └─ 'unassign' → combatStore.unassignSupport(unitId)
 *   └─ 'none'     → nothing (the store was never touched mid-drag, so there is nothing to undo)
 *
 * pointercancel — "treated as a miss" (doc 04 §6), resolved with slot=null DIRECTLY (no ground
 * computation, no candidate search): a cancel fires exactly when the pointer's coordinates have
 * stopped being meaningful, so there is nothing worth hit-testing.
 * ```
 *
 * **There is no floating DOM ghost.** This repo's convention for a drag heading into a 3D scene is
 * that *the real model in the scene is the ghost* — stated in `buildDragApi.ts`'s `target: 'toMap'`
 * branch and reaffirmed by Iteration 7's `SetupCarriedPiece.tsx`, which deleted a hand-copied DOM
 * chip for exactly this reason. `<CombatDragGhost>` (D.3) is that layer here; this file renders no
 * JSX beyond `{children}`.
 *
 * ## Why `pointermove` here does ONLY `setCombatPointer` — not `nearestSlot`/`setHoveredSlotId` too
 *
 * Doc 04 §2 shows both happening "on pointermove", but computing the hover requires
 * `combatGroundPoint(x, y, aspect, panX, distance)` — and `<CombatDragGhost>` (D.3) already computes
 * exactly that, every frame, inside `useFrame`, to position the ghost model. Doing it a SECOND time
 * here, from a plain `window` listener with no access to R3F's live `size`/camera context, would be
 * redundant work and a second, independently-drifting source of truth for "where is the hover". So
 * this file's `onMove` is deliberately minimal — the one continuous write doc 04 §3's own table
 * assigns it (`hookup guide §1.8`) — and the hover computation is D.3's, piggybacked on the ground
 * point it already derives. `pointerup`/`pointercancel`, by contrast, MUST resolve independently here
 * (see below), so they duplicate a *release-time* geometry query, not a *per-frame* one.
 *
 * ## Why `pointerup` recomputes the hit test instead of trusting `hoveredSlotId`
 *
 * Doc 04 §2's `resolve:` step is written as its own, self-contained computation from the release
 * coordinates — not "read `combatDragStore.hoveredSlotId`". That is deliberate: `hoveredSlotId` is a
 * rendering convenience (D.3's highlight), not the source of truth, so a release resolves correctly
 * even on a very fast flick that never gave the highlight a chance to update, and even if D.3 hasn't
 * landed at all yet (Wave 4 runs D.1 and D.2 in parallel, D.3 after).
 *
 * ## Continuous vs. discrete state (hookup guide §1.8), and where each lives
 *
 * | Value | Frequency | Where it lives | Why |
 * |---|---|---|---|
 * | pointer client x/y | every `pointermove` | module ref — `combatDragPointer.ts` | continuous |
 * | the ghost's world position | every frame | derived in `useFrame` (D.3), never stored | continuous, derived |
 * | `dragging`, active payload | once per gesture | `combatDragStore` (zustand) | discrete |
 * | `hoveredSlotId` | only when the slot changes | `combatDragStore`, no-op-when-unchanged setter | discrete, but written at pointer frequency by its CALLER (D.3) |
 *
 * That last row is the one that bites: a naïve `setHoveredSlotId` on every `pointermove` re-renders
 * the whole row tree at pointer frequency. `combatDragStore.ts`'s own header carries the guard.
 *
 * ## Listener teardown — every exit path, proven in `CombatDragContext.test.tsx`
 *
 * Three exit paths, each independently torn down: `pointerup` and `pointercancel` both funnel through
 * one `finish()` closure (mirroring the `onUp`-shaped teardown `BuildDragContext` uses), and a
 * `useEffect` cleanup on the PROVIDER itself removes any still-attached listeners on unmount — which
 * is reachable here in a way it barely is for `BuildDragContext`: `<CombatViewport>` returns `null`
 * the instant `combatStore.close()` flips `open` to `false` (doc 02 §5), which unmounts this provider
 * — and every window listener under it — out from under a gesture that may still be in flight. Also
 * defensive: `startDrag` tears down any STALE previous gesture's listeners before attaching its own,
 * so a re-entrant call (should not happen with one pointer, but a misbehaving caller could) cannot
 * leak the old set.
 *
 * ## ⚠⚠ README D2 — no camera registry, no `uiStore.dropTargets`
 *
 * Nothing here calls `live/cameraRegistry.ts` or writes `state/uiStore.ts`'s `dropTargets`, and this
 * file imports nothing from `scene/dnd/registry.ts` or `live/sceneDrop.ts`. The hit test above reads
 * a COMPUTED slot table (`combatSlots`, A.3) via `combatDrop.ts`'s `candidateSlotsFor` — it needs no
 * registration at all (`combatDragApi.ts`'s header argues this at length).
 */
import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { useCombatDragStore } from './combatDragStore'
import { setCombatPointer } from './combatDragPointer'
import { getCombatPanX } from './combatPan'
import {
  combatCameraDistance,
  combatGroundPoint,
  combatSlots,
  COMBAT_SNAP_RADIUS,
  nearestSlot,
} from './combatSceneLayout'
import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import type { CombatRelease } from './combatDrop'
import { CombatDragContext } from './combatDragApi'
import type { CombatDragPayload, CombatLayoutInput, CombatSide } from './combatTypes'

export interface CombatDragProviderProps {
  children: ReactNode
}

const LAYOUT_SIDES: readonly CombatSide[] = ['viewer', 'opponent']

/**
 * Rebuilds the SAME `CombatLayoutInput` `<CombatViewport>`'s own `useMemo` derives (doc 03 §3), read
 * fresh at release time. `startDrag`'s window listeners run outside React — there is no memoized prop
 * to read the table from here — so the store is queried directly (`useCombatStore.getState()`),
 * which is always current regardless of the last render.
 */
function currentLayoutInput(): CombatLayoutInput {
  const combat = useCombatStore.getState()
  const rowCount = combat.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(combat, row)
    for (const side of LAYOUT_SIDES) supportCounts[side].push(bySide[side].length)
  }
  return { rowCount, supportCounts }
}

/** The viewport's own aspect, read off `window` — valid because the combat canvas is full-bleed
 *  (`inset: 0`) inside a full-viewport modal (`COMBAT_PLACEMENT`), so the canvas's aspect and the
 *  window's are the same number by construction — the same reasoning `CombatViewport.tsx`'s own
 *  `useViewportAspect` states, applied here outside React for the same reason `currentLayoutInput`
 *  above is. */
function viewportAspect(): number {
  if (typeof window === 'undefined') return 1
  return window.innerWidth / Math.max(1, window.innerHeight)
}

/** The pointerup hit test — doc 04 §2's `resolve:` step. See this file's header for why it is
 *  recomputed here rather than trusting `hoveredSlotId`. */
function resolveReleaseAt(
  payload: CombatDragPayload,
  clientX: number,
  clientY: number,
): CombatRelease {
  const table = combatSlots(currentLayoutInput())
  const distance = combatCameraDistance(table.rowCount)
  const aspect = viewportAspect()
  const x = clientX / Math.max(1, window.innerWidth)
  const y = clientY / Math.max(1, window.innerHeight)
  const ground = combatGroundPoint(x, y, aspect, getCombatPanX(), distance)
  const candidates = candidateSlotsFor(payload, table)
  const slot = nearestSlot({ x: ground[0], z: ground[2] }, candidates, COMBAT_SNAP_RADIUS)
  return resolveCombatRelease(payload, slot)
}

export function CombatDragProvider({ children }: CombatDragProviderProps) {
  const begin = useCombatDragStore((s) => s.begin)
  const endDrag = useCombatDragStore((s) => s.end)
  const assignSupport = useCombatStore((s) => s.assignSupport)
  const unassignSupport = useCombatStore((s) => s.unassignSupport)

  const payloadRef = useRef<CombatDragPayload | null>(null)
  // The current gesture's own teardown, so an unmount mid-drag (see this file's header) can remove
  // the window listeners without waiting for a pointer event that may never come once the tree is
  // gone. `null` whenever no gesture is in flight.
  const teardownRef = useRef<(() => void) | null>(null)

  const applyRelease = useCallback(
    (release: CombatRelease) => {
      if (release.kind === 'assign') assignSupport(release.unitId, release.row)
      else if (release.kind === 'unassign') unassignSupport(release.unitId)
      // 'none' — silent (doc 04 §6): the dragged unit's disappearance from staging is a render-time
      // filter, not a state mutation (`StagingCanvas.ParkedItem`'s pattern), so a plain miss has
      // nothing in the store to undo.
    },
    [assignSupport, unassignSupport],
  )

  const startDrag = useCallback(
    (payload: CombatDragPayload, clientX: number, clientY: number) => {
      // Defensive: tear down a STALE previous gesture's listeners first, so a re-entrant startDrag
      // (should not happen with one pointer, but a misbehaving caller could) cannot leak them.
      teardownRef.current?.()

      payloadRef.current = payload
      begin(payload)
      setCombatPointer(clientX, clientY)

      const onMove = (ev: PointerEvent) => {
        // Continuous value only — no React state, no store write (hookup guide §1.8). See this
        // file's header for why the hover computation is NOT done here.
        setCombatPointer(ev.clientX, ev.clientY)
      }

      const teardown = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        teardownRef.current = null
      }

      const finish = (release: CombatRelease) => {
        teardown()
        payloadRef.current = null
        endDrag()
        applyRelease(release)
      }

      const onUp = (ev: PointerEvent) => {
        const active = payloadRef.current
        finish(active ? resolveReleaseAt(active, ev.clientX, ev.clientY) : { kind: 'none' })
      }

      const onCancel = () => {
        const active = payloadRef.current
        // "Treated as a miss" (doc 04 §6) — resolved with slot=null directly, bypassing the ground
        // computation entirely (see this file's header).
        finish(active ? resolveCombatRelease(active, null) : { kind: 'none' })
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      teardownRef.current = teardown
    },
    [begin, endDrag, applyRelease],
  )

  // Unmount mid-drag (this file's header): remove any still-attached listeners and reset the
  // discrete drag state, but resolve NOTHING — `assignSupport`/`unassignSupport` are never called
  // here, because `combatStore` was never touched mid-gesture in the first place.
  useEffect(() => {
    return () => {
      teardownRef.current?.()
      payloadRef.current = null
      endDrag()
    }
  }, [endDrag])

  return <CombatDragContext.Provider value={{ startDrag }}>{children}</CombatDragContext.Provider>
}
