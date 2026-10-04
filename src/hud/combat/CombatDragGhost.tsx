/**
 * CombatDragGhost — the in-flight dragged unit OR card, as a real 3D model in the scene (doc 04 §2,
 * §4; doc 09 §3.3; doc 10 K.3).
 *
 * Milestone **D.3** (part one, unit-only). Milestone **K.3** (wave 2, doc 10 §2.10) is this file's
 * second author: it teaches the ghost `combatDrop.ts`'s (F.4) second payload `kind`. Milestone
 * **B.3** (iteration 9, doc 01 §C.3) is this file's third author: it teaches the per-frame hit test
 * B.1's `gate` parameter, and is the reason `useFrame` below now imports `src/live/liveGestures.ts`.
 * Owns this file and `CombatSlotHighlights.tsx`.
 *
 * ## What K.3 changed
 *
 * `CombatDragPayload` is a discriminated union (`combatUnit` | `combatCard`, W2.0). `candidateSlotsFor`
 * (F.4) gained a third `state: CombatState` parameter. This file's ONE call site
 * (inside `useFrame`, below) now passes it — read FRESH off `useCombatStore.getState()` every frame,
 * never off the render-scoped `combat` closure. That is the same discipline `CombatDragContext.tsx`'s
 * (K.1) `resolveReleaseAt` uses and its own header explains at length: `useFrame` runs on R3F's clock,
 * not React's, so a value captured at the last render could be one or more store updates stale by the
 * time a given frame's callback runs. `combat` (the whole-store hook subscription) is still read at
 * the top of the component — for the `table` memo and, for a UNIT payload, the race lookup — because
 * those are ordinary render-time reads, not per-frame ones; only the THIRD argument to
 * `candidateSlotsFor` needs the fresh read.
 *
 * A card ghost renders `<CardMarker>` — the same H8/`cardSpin` shape G.2's `CombatCardSlots.tsx`
 * established for a PLACED card — wrapped in an outer `<group rotation={[0, cardSpin(side), 0]}>`,
 * never `CardMarker`'s own `rotationY` (H8: that prop spins the quad while still STANDING, before the
 * flatten, and mirrors rather than rotates in-plane). `cardSpin` is imported from
 * `combatCardGeometry.ts` — this file does not re-derive the formula. `side` is `actingSide(combat)`
 * (only the acting side may ever start a card drag, `CombatHands.tsx`'s own gate), falling back to
 * `'viewer'` for the same total-on-bad-input reason `FALLBACK_RACE` exists below — unreachable in
 * practice, but a guessed default beats a thrown error mid-drag.
 *
 * **This is the ghost. There is no floating DOM chip.** The repo's convention for a drag heading
 * into a 3D scene is that the real model in the scene IS the ghost — `buildDragApi.ts`'s
 * `target: 'toMap'` branch states it, and Iteration 7's `SetupCarriedPiece.tsx` deleted a
 * hand-copied DOM chip for exactly this reason. Because `CombatUnitSlots` (B.5) and, this wave,
 * `CombatStagingArea`/`CombatHands`/`CombatCardSlots` all hide the dragged thing from its normal slot
 * for the duration of the drag, THIS component is the dragged thing's only on-screen representation
 * mid-drag — if it fails to render, the unit OR card vanishes outright. `if (!dragging || !payload)
 * return null` is therefore the only early-out; every other path renders something.
 *
 * ## Milestone B.3 — the live gate, and the highlight invariant (doc 01 §C.3, hookup guide §5.2)
 *
 * B.1 (`combatDrop.ts`) turned `candidateSlotsFor`'s hard-wired `canDropUnitOn` call into a fourth
 * parameter, `gate: CombatDropGate`. This file's ONE call site (inside `useFrame`, below) now
 * branches on `liveModeActive()`: mock mode keeps B.1's byte-identical closure,
 * `(u, s) => canDropUnitOn(state, u, s)`; live mode passes `src/live/liveGestures.ts`'s
 * `combatAcceptsUnitDrop` **directly, by reference — never re-wrapped in a new arrow function**.
 *
 * That "by reference" phrasing is load-bearing, not stylistic. `combatAcceptsUnitDrop` is one
 * module-level export; every file that `import`s it gets the exact same function object (ES module
 * bindings are singletons). `CombatSlotHighlights.tsx` (this file's sibling, same milestone) does
 * the identical `liveModeActive() ? combatAcceptsUnitDrop : (u, s) => canDropUnitOn(combat, u, s)`
 * branch for its own `candidateSlotsFor` call, and `CombatDragContext.tsx`'s `resolveReleaseAt`
 * (B.2) is documented — in `combatAcceptsUnitDrop`'s own doc comment, `liveGestures.ts` — to do the
 * same. Three independent call sites, one shared singleton: **a highlight can never promise a
 * destination the drop then refuses**, because "the drop" and "the highlight" run the identical
 * predicate, not merely an equivalent one. Had any of the three instead written
 * `(u, s) => combatAcceptsUnitDrop(u, s)`, that would be a NEW function object at each call site —
 * behaviorally identical today, but no longer the SAME instance, and a future edit to one wrapper
 * could silently diverge from the other two without any type error catching it. This file's own
 * test (`CombatDragGhost.test.tsx`) asserts the literal-reference shape structurally (a source
 * check) and confirms `combatAcceptsUnitDrop` is the function actually invoked as `gate` at
 * runtime (a wrapped spy on the `liveGestures` export, delegating to the real implementation) —
 * not merely that live and mock modes happen to agree on one fixture.
 *
 * ## The per-frame hit test is THIS file's job (D.1's header, verbatim)
 *
 * `CombatDragProvider` (D.1/K.1) writes ONLY `combatPointer`'s module ref on `pointermove` — it
 * deliberately does not hit-test, because doing so would need `combatGroundPoint`'s
 * `aspect`/`panX`/`distance`, which this component already computes every frame to move the model.
 * So `useFrame` below does three things every tick: (1) normalize the pointer against the live
 * canvas rect, (2) feed it through `combatGroundPoint` to move the model, (3) run `nearestSlot`
 * against this drag's own `candidateSlotsFor` result and call `setHoveredSlotId` — the SAME no-op-
 * when-unchanged setter `CombatSlotHighlights` (this file's sibling) reads to draw the hover ring.
 * Nothing here re-implements `pointerup`'s resolution (`CombatDragContext.tsx` does that
 * independently, on purpose — see its own header); this is rendering plus the live highlight only.
 *
 * ## No `setState` in `useFrame` (hookup guide §1.8, the repo's standing rule)
 *
 * The model's position is written straight onto a real `THREE.Group` (`ghostGroup`, held in a
 * `useRef` and constructed once via `useRef(new Group())`-style lazy init — see below), never
 * through React state. `setHoveredSlotId` IS called every frame, but `combatDragStore.ts`'s own
 * setter is a no-op when the id hasn't changed (compares via `get()` before calling `set()`), which
 * is the documented exception: it becomes a real `set()` only on the rare frame the hovered slot
 * actually changes, exactly as `CombatCameraRig.test.tsx` proves for its own imperative writes.
 * `useCombatStore.getState()` (the fresh read this milestone added) is likewise not a subscription —
 * it reads the store's current snapshot once, synchronously, and triggers no re-render of its own.
 *
 * ## Why a `<primitive object={ghostGroup}>`, not a `ref` on a rendered `<group>`
 *
 * `DragLayer.tsx`/`SetupCarriedPiece.tsx` both move a group via `ref={someRef}` on a JSX `<group>`
 * — fine under a real `<Canvas>`, but that ref only resolves to a genuine `THREE.Object3D` once
 * R3F's own reconciler has mounted it; this repo's combat tests mount through plain `react-dom`
 * (C.2's note on `CombatCardSlots.tsx`, and D.1's own header), under which an unrecognized lowercase
 * JSX tag becomes a plain DOM custom element with no `.position.set()`. `ghostGroup` here is
 * constructed directly (`new Group()`), independent of whichever renderer mounts it, so
 * `ghostGroup.position.set(...)` is always a real THREE call, in production AND in a
 * `react-dom`-only test — `<primitive object={ghostGroup}>` then hands that same object to R3F to
 * parent normally under a real `<Canvas>`.
 *
 * ## Materials — doc 08 §5.3's check
 *
 * This component sets NO material of its own for either kind: it renders the ordinary `<UnitModel>`
 * (H4 reuse) with no `opacity` prop (fully opaque, `UnitModel`'s own default) for a unit payload, and
 * the ordinary `<CardMarker>` (H4 reuse, no opacity prop even exists on it) for a card payload. Both
 * are deliberately opaque, not translucent — `CombatDragGhost` is the dragged thing's REAL
 * representation mid-drag (doc 04 §2's "the real model in the scene is the ghost"), not a preview, so
 * it reads exactly as solid as the unit/card did before it was picked up (mirroring
 * `SetupCarriedPiece.tsx`'s `CarriedUnit`, which is likewise rendered at full opacity — only its
 * carried PLANET is translucent, and only because the candidate ghosts under it need to stay
 * legible). The **preview** doc 08 §5.3 calls "the hover ghost" — translucent, at the SLOT position
 * rather than the pointer — is `CombatSlotHighlights.tsx`'s job; see that file's header for the
 * actual low-opacity material, why it stays clear of the `transparent` + `alphaTest` trap, and why it
 * exists only for the UNIT case this wave (`CardMarker` has no `opacity` prop to reuse, and this file
 * may not add one — it is shared with the build overlay, not owned by K.3).
 *
 * ## The card ghost's ground lift (item 6, `CARD_PLANE_LIFT`)
 *
 * `CombatBackdrop`'s ground sits at exactly `y = 0`. A unit ghost sits AT `y = 0` too (unchanged —
 * `UnitModel` is a standing model, not a flat quad, so it never z-fights the ground). A CARD ghost,
 * however, is `CardMarker`'s flat, ground-lying quad — exactly the shape item 6 (doc 10 §2.6) already
 * fixed for a PLACED card, by lifting `+CARD_PLANE_LIFT` off `y = 0`. Reusing that same constant here
 * (imported from `combatCardGeometry.ts`, never re-declared) keeps the dragged card and a placed card
 * lifted by the identical amount, so the card never visibly changes height across pickup → drag →
 * drop.
 */
import { useMemo, useRef } from 'react'
import { Group } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { CardMarker } from '../common/CardMarker'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { makeHeroTokenArtOf } from '../../state/factions'
import { actingSide, canDropUnitOn, combatLayoutInput } from '../../state/combatModel'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { getCombatPanX } from './combatPan'
import {
  CARD_W,
  combatGroundPoint,
  combatSlots,
  COMBAT_SNAP_RADIUS,
  COMBAT_UNIT_SCALE,
  nearestSlot,
} from './combatSceneLayout'
import { CARD_PLANE_LIFT, cardSpin } from './combatCardGeometry'
import { candidateSlotsFor } from './combatDrop'
import type { CombatDropGate } from './combatDrop'
import { combatAcceptsUnitDrop, liveModeActive } from '../../live/liveGestures'

export interface CombatDragGhostProps {
  /** `combatCameraDistance(rowCount)` — the inverse projection's second camera parameter. */
  distance: number
}

/** Defensive fallback for `unitModelFor`'s required `race` parameter, exercised only if the
 *  dragged unit's id has gone dangling mid-drag — the store never deletes a `units` entry over a
 *  reassignment, so this should be unreachable in practice, but `unitModelFor` needs SOME race and
 *  a guessed literal beats a thrown error (doc 03 §3.4's TOTAL philosophy, applied to store data). */
const FALLBACK_RACE = 'terran'

export function CombatDragGhost({ distance }: CombatDragGhostProps) {
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)
  const setHoveredSlotId = useCombatDragStore((s) => s.setHoveredSlotId)
  // Whole-store subscription, exactly like `CombatUnitSlots`/`CombatViewport`: this component must
  // react to any battle change (a row's supporter count moving `candidateSlotsFor`'s targets) and
  // there is no narrower snapshot to select that wouldn't just be this same allocation one level up
  // (H3 is about a SELECTOR allocating per `getSnapshot`, not about reading the whole store). Used
  // here only for RENDER-time reads (the table memo, the unit race lookup, the card's acting side) —
  // the per-frame hit test below reads `useCombatStore.getState()` fresh instead (see this file's
  // header).
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)

  // Constructed once, independent of whichever renderer mounts it — see this file's header for why
  // this replaces the usual `ref` on a rendered `<group>`.
  const groupRef = useRef<Group | null>(null)
  if (groupRef.current === null) groupRef.current = new Group()
  const ghostGroup = groupRef.current

  const table = useMemo(() => combatSlots(combatLayoutInput(combat)), [combat])

  useFrame(() => {
    if (!payload) return
    const rect = gl.domElement.getBoundingClientRect()
    const pointer = getCombatPointer()
    const x = (pointer.clientX - rect.left) / Math.max(1, rect.width)
    const y = (pointer.clientY - rect.top) / Math.max(1, rect.height)
    const aspect = size.width / Math.max(1, size.height)
    const ground = combatGroundPoint(x, y, aspect, getCombatPanX(), distance)
    // A card ghost is a flat, ground-lying quad (see this file's header) — lift it off y=0 the same
    // way a PLACED card already is (item 6), so it never z-fights `CombatBackdrop`'s ground mesh. A
    // unit ghost is a standing model and stays at y=0, unchanged from part one.
    const groundY = payload.kind === 'combatCard' ? CARD_PLANE_LIFT : 0
    ghostGroup.position.set(ground[0], groundY, ground[2])

    // The per-frame hit test — this file's job, not the controller's (see this file's header). The
    // THIRD argument F.4 (`combatDrop.ts`) added to `candidateSlotsFor` is read FRESH off
    // `getState()` here, every frame — never the render-scoped `combat` closure above (K.1's own
    // discipline, `CombatDragContext.tsx`'s header). `setHoveredSlotId` is a no-op when unchanged
    // (`combatDragStore.ts`), so calling it every frame is safe and never becomes a per-frame
    // `setState`.
    const state = useCombatStore.getState()
    // [Iteration 9, B.3 — doc 01 §C.3, hookup guide §5.2's invariant] `combatAcceptsUnitDrop` is
    // passed BY REFERENCE, never wrapped in a new closure — see this file's header, "The highlight
    // invariant". Mock mode keeps B.1's byte-identical closure.
    const gate: CombatDropGate = liveModeActive()
      ? combatAcceptsUnitDrop
      : (u, s) => canDropUnitOn(state, u, s)
    const candidates = candidateSlotsFor(payload, table, state, gate)
    const hit = nearestSlot({ x: ground[0], z: ground[2] }, candidates, COMBAT_SNAP_RADIUS)
    setHoveredSlotId(hit ? hit.id : null)
  })

  if (!dragging || !payload) return null

  if (payload.kind === 'combatCard') {
    // Only the acting side may ever start a card drag (`CombatHands.tsx`'s own gate, `canAct`), so
    // `actingSide` is what decides which way the card spins — never re-derived, never a second
    // formula. Falls back to 'viewer' for the same total-on-bad-input reason `FALLBACK_RACE` exists
    // below: unreachable in practice, but a guessed default beats a thrown error mid-drag.
    const side = actingSide(combat) ?? 'viewer'
    return (
      <primitive object={ghostGroup}>
        {/* H8: the in-plane spin is the OUTER group's job, reusing G.2's exported `cardSpin` —
            `CardMarker` itself receives neither `position` nor `rotationY`. */}
        <group rotation={[0, cardSpin(side), 0]}>
          <CardMarker textureUrl={payload.art} fallbackColor={payload.color} width={CARD_W} />
        </group>
      </primitive>
    )
  }

  // payload.kind === 'combatUnit'
  const draggedUnit = combat.units[payload.unitId]
  const race = draggedUnit?.race ?? FALLBACK_RACE
  const { url, scale } = unitModelFor(payload.unitDefId, race)
  // A hero keeps its token under it while in flight (ui-browser#101).
  const heroTokenArt = draggedUnit?.hero
    ? makeHeroTokenArtOf(players)(draggedUnit.owner)
    : undefined

  return (
    <primitive object={ghostGroup}>
      {/* Presentational fields (`unitDefId`, `color`) come straight off the payload — captured at
          drag start so this frame loop never re-resolves them (doc 04 §3). Full opacity — see this
          file's header on why the in-flight ghost is NOT one of the low-opacity materials. */}
      <UnitModel
        modelUrl={url}
        color={payload.color}
        scale={scale * COMBAT_UNIT_SCALE}
        heroTokenArt={heroTokenArt}
      />
    </primitive>
  )
}
