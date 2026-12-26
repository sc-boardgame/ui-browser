/**
 * CombatDragProvider — the combat viewport's one drag controller (doc 04 §3; doc 09 §3.3; doc 10
 * K.1).
 *
 * Milestone **D.1** filled this in from the Wave-0 skeleton. Milestone **K.1** (wave 4) is this
 * file's second author: it teaches the controller `combatDrop.ts`'s (F.4) second payload `kind` and
 * F.4's widened, 7-member `CombatRelease`. Owns this file, `combatDragApi.ts`, `combatDragStore.ts`
 * and `combatDragPointer.ts`.
 *
 * ## What K.1 changed
 *
 * `candidateSlotsFor`/`resolveCombatRelease` (`combatDrop.ts`, F.4) both gained a third parameter,
 * `state: CombatState` — F.4's own header names this file as one of its three call sites. All three
 * call sites here (`resolveReleaseAt`'s two, `onCancel`'s one) now pass `useCombatStore.getState()`
 * straight through: the window listeners run outside React, so there is no memoized prop to read the
 * state from, and reading fresh off `getState()` at the moment of resolution is exactly what
 * `resolveReleaseAt` already did for `combatLayoutInput` before this milestone (see below).
 *
 * `CombatRelease` grew from 3 kinds to 7 (`combatDrop.ts` header): `assign`/`unassign` (unchanged),
 * plus `pair`/`unpair` (`ESTABLISH_SKIRMISHES`'s front-line half) and `placeCard`/`returnCard`
 * (`PLACE_COMBAT_CARDS`'s card half), plus `none`. `applyRelease` below is now a `switch` over all
 * seven, each routed to its own `combatStore` action — F.2's own naming convention ("named after the
 * engine command it will eventually submit") is why the routing table reads as a straight lookup:
 *
 * | `CombatRelease.kind` | `combatStore` action |
 * |---|---|
 * | `pair` | `pairSkirmish(unitId, row)` |
 * | `unpair` | `unpairSkirmish(unitId)` |
 * | `assign` | `assignSupport(unitId, row)` |
 * | `unassign` | `unassignSupport(unitId)` |
 * | `placeCard` | `placeCombatCard(cardId, row, slot)` |
 * | `returnCard` | `unplaceCombatCard(row, slot)` |
 * | `none` | nothing — the store was never touched mid-drag, so there is nothing to undo |
 *
 * `returnCard` routes to `unplaceCombatCard`, not a hand-rolled hand mutation: `combatStore.ts`'s own
 * doc comment on `unplaceCombatCard` already resolves which hand the card returns to (`hands.viewer`
 * when the acting battle side is the viewer's own, `hands.opponent` — DEVIATION 5, K.2's landed
 * `combatTypes.ts` change — otherwise, degrading to "cleared but not returned" if that array is
 * absent). This file does not need to know which hand; `unplaceCombatCard` already does.
 *
 * `CombatDragPayload` is a union (`combatUnit` | `combatCard`, W2.0). This file never reads
 * `payload.unitId`/`payload.cardId` directly — every field it needs comes back pre-resolved on the
 * `CombatRelease` object F.4 already narrowed by `payload.kind`, so there is nothing here to widen
 * with `any`.
 *
 * ## The gesture, end to end
 *
 * ```
 * pointerdown on a drag source (a staging tile, a placed unit/support, or — wave 2 — a hand card or
 * placed card, K.2/G.2)
 *   └─ startDrag(payload, clientX, clientY)         payload: CombatUnitDragPayload | CombatCardDragPayload
 *        └─ combatDragStore.begin(payload)        ← discrete: one React state flip
 *        └─ window pointermove/pointerup/pointercancel listeners attached
 *
 * pointermove (every event, NO React state, NO store write)
 *   └─ setCombatPointer(clientX, clientY)         ← module-level ref only
 *        (K.3's <CombatDragGhost> reads this in useFrame to move the model AND to drive the hover
 *         highlight via its own nearestSlot/setHoveredSlotId call — see the note below on why that
 *         is NOT done here)
 *
 * pointerup
 *   └─ resolveReleaseAt(payload, clientX, clientY):
 *        state = useCombatStore.getState()
 *        table = combatSlots(combatLayoutInput(state)) → distance/aspect/panX → combatGroundPoint → ground
 *        candidates = candidateSlotsFor(payload, table, state)   (combatDrop.ts, F.4)
 *        slot = nearestSlot(ground, candidates, COMBAT_SNAP_RADIUS)
 *        release = resolveCombatRelease(payload, slot, state)     (combatDrop.ts, F.4)
 *   └─ applyRelease(release) — the 7-way switch above
 *
 * pointercancel — "treated as a miss" (doc 04 §6), resolved with slot=null DIRECTLY (no ground
 * computation, no candidate search): a cancel fires exactly when the pointer's coordinates have
 * stopped being meaningful, so there is nothing worth hit-testing. `resolveCombatRelease(payload,
 * null, useCombatStore.getState())` is still called with a FRESH state read at cancel time, because
 * F.4 made a miss's meaning phase-dependent (a `combatUnit` miss during `ESTABLISH_SKIRMISHES` is
 * `unpair`, unconditionally; elsewhere it is `unassign`-if-support-origin or `none` — `combatDrop.ts`
 * header's "front-line drag-origin type gap" section). A cancel gets the same phase-correct answer a
 * normal miss would, without paying for the ground query it doesn't need.
 * ```
 *
 * > **CORRECTION (Iteration 8, live-defect pass).** Doc 04 §2 states *"there is no floating DOM
 * > ghost"* and, until this pass, that was also literally true of this file (it rendered no JSX
 * > beyond `{children}`). A live run found the gap that claim missed: `CombatChrome`'s band 2
 * > (`.hud-combat-staging`, `CombatStagingArea.css`) is **opaque DOM painted above the canvas**
 * > (chrome z-index 1, canvas z-index 0), while `<CombatDragGhost>`'s model lives *inside* the
 * > canvas. The instant a drag carries the pointer up under a staging panel — which is exactly
 * > where a "drag a placed unit back into staging" release ends — the panel painted over the model
 * > and the dragged unit vanished outright, on top of `CombatUnitSlots`/`CombatStagingArea` already
 * > hiding the SOURCE tile for the gesture's duration. **This file now runs a second, DOM-space
 * > ghost alongside the 3D one**, exactly the shape `BuildDragContext.tsx`'s own header argues for
 * > ("the drag sources are heterogeneous... a single provider owns the one floating DOM ghost") —
 * > except the switch is keyed to *screen occlusion*, not `payload.target`, because the SAME
 * > combatUnit payload legitimately visits both a battlefield slot (3D-ghost territory, where the
 * > snapped-position feedback the 3D model gives has no DOM equivalent) and a staging panel
 * > (opaque-DOM territory) within one gesture — there is no drag-start moment that decides which
 * > representation is correct for the whole gesture, unlike Build's `toStaging`/`toMap` split. See
 * > `overStagingPanel`/`positionDomGhost` below and `CombatDragContext.css`'s own header for the
 * > mechanism; `<CombatDragGhost>` itself is unchanged — it keeps rendering the whole time, and is
 * > simply painted over (harmlessly) whenever the DOM ghost is the one currently visible.
 * >
 * > `<CombatDragGhost>` (K.3) is still the PRIMARY layer, and still what the render note above this
 * > CORRECTION means by "the real model in the scene is the ghost" everywhere the canvas is not
 * > occluded — that convention was not wrong, only incomplete for the one region opaque chrome
 * > covers.
 *
 * ## Why `pointermove` here does ONLY `setCombatPointer` — not `nearestSlot`/`setHoveredSlotId` too
 *
 * Doc 04 §2 shows both happening "on pointermove", but computing the hover requires
 * `combatGroundPoint(x, y, aspect, panX, distance)` — and `<CombatDragGhost>` (K.3) already computes
 * exactly that, every frame, inside `useFrame`, to position the ghost model. Doing it a SECOND time
 * here, from a plain `window` listener with no access to R3F's live `size`/camera context, would be
 * redundant work and a second, independently-drifting source of truth for "where is the hover". So
 * this file's `onMove` is deliberately minimal — the one continuous write doc 04 §3's own table
 * assigns it (`hookup guide §1.8`) — and the hover computation is K.3's, piggybacked on the ground
 * point it already derives. `pointerup`/`pointercancel`, by contrast, MUST resolve independently here
 * (see below), so they duplicate a *release-time* geometry query, not a *per-frame* one.
 *
 * ## Why `pointerup` recomputes the hit test instead of trusting `hoveredSlotId`
 *
 * Doc 04 §2's `resolve:` step is written as its own, self-contained computation from the release
 * coordinates — not "read `combatDragStore.hoveredSlotId`". That is deliberate: `hoveredSlotId` is a
 * rendering convenience (K.3's highlight), not the source of truth, so a release resolves correctly
 * even on a very fast flick that never gave the highlight a chance to update, and even if K.3 hasn't
 * landed at all yet.
 *
 * ## Continuous vs. discrete state (hookup guide §1.8), and where each lives
 *
 * | Value | Frequency | Where it lives | Why |
 * |---|---|---|---|
 * | pointer client x/y | every `pointermove` | module ref — `combatDragPointer.ts` | continuous |
 * | the ghost's world position | every frame | derived in `useFrame` (K.3), never stored | continuous, derived |
 * | `dragging`, active payload | once per gesture | `combatDragStore` (zustand) | discrete |
 * | `hoveredSlotId` | only when the slot changes | `combatDragStore`, no-op-when-unchanged setter | discrete, but written at pointer frequency by its CALLER (K.3) |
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
 * leak the old set. K.1 changed none of this teardown machinery — only what happens between resolve
 * and `applyRelease`.
 *
 * The DOM ghost node (this pass's own CORRECTION, above) needs no teardown of its own on any of the
 * three exit paths: it is mounted by ordinary React conditional rendering off `dragging`/`payload`
 * (both read from `combatDragStore`, both already reset to `false`/`null` by `finish()`/the unmount
 * effect's `endDrag()` call on every one of the three paths), so React unmounts it as part of the
 * SAME re-render that already tears down the store state — one less imperative cleanup to get wrong,
 * not a second one to add. There is nothing to `removeEventListener` for it either: it attaches no
 * listeners of its own, only reading the pointer position `onMove` already computes.
 *

 * ## ⚠⚠ README D2 — no camera registry, no `uiStore.dropTargets`
 *
 * Nothing here calls `live/cameraRegistry.ts` or writes `state/uiStore.ts`'s `dropTargets`, and this
 * file imports nothing from `scene/dnd/registry.ts` or `live/sceneDrop.ts`. The hit test above reads
 * a COMPUTED slot table (`combatSlots`, A.3) via `combatDrop.ts`'s `candidateSlotsFor` — it needs no
 * registration at all (`combatDragApi.ts`'s header argues this at length). K.1 added a second gesture
 * kind to the SAME controller rather than a second one, so this still holds without change.
 *
 * ## Iteration 9, milestone **B.2** — the live release branch (doc 01 §B/§C, doc 02 §4.4)
 *
 * `resolveReleaseAt`'s `candidateSlotsFor` call now threads a **gate** that depends on mode
 * (`combatDrop.ts`, B.1): mock mode keeps the pre-B.1 `(u, s) => canDropUnitOn(state, u, s)` closure
 * byte-identical; live mode passes `live/liveGestures.ts`'s `combatAcceptsUnitDrop` directly — a
 * `CombatSlotRef`-typed function accepted wherever a `CombatSlot`-typed one is expected by ordinary
 * parameter contravariance (that file's own header explains why no cast is needed). Both branch on
 * `liveModeActive()`, read once per release, never cached across the gesture.
 *
 * **⚠⚠ The store is READ-ONLY in live mode.** `applyRelease` below branches on `liveModeActive()`
 * FIRST, before the mock switch: live routes every `CombatRelease` to one of `liveGestures.ts`'s
 * `submitCombat*` functions (or, for `'pair'`, to the local pair draft — see below) and calls **no**
 * `combatStore` action — none of `pairSkirmish`/`unpairSkirmish`/`assignSupport`/`unassignSupport`/
 * `placeCombatCard`/`unplaceCombatCard` (the six this file's mock switch owns) or `confirmPhase`/
 * `resolveSkirmish` (B.7/B.8's, never called from here in either mode). There is no optimistic write
 * and no rollback, because there is nothing to roll back (README E2; doc 02 §4.4 rules 1–2): the §E
 * reseed (`useCombatLifecycle`, `live/liveReact.ts`) is the only writer of `combatStore` in live mode.
 *
 * **The pair draft (doc 01 §B.3).** `PairSkirmish` is atomic — it names both front-line halves in
 * one command — but the gesture that fills each half is two separate drags. A `'pair'` release in
 * live mode never calls `submitCombatPairSkirmish` directly: it first records the half in
 * `combatPairDraftStore` (this milestone, `combatPairDraftStore.ts`), keyed by `release.row` — the
 * SAME padded row index `combatDrop.ts` already resolved the release against, so the two halves of
 * one gesture-pair land in the same draft row without this file re-deriving anything. Only once BOTH
 * halves of that row are non-null does it call `submitCombatPairSkirmish(attackerUnit,
 * defenderUnit)` — the row index itself is never sent (doc 01 §A.4: a padded row is meaningless to
 * the server). An `'unpair'` release checks the draft FIRST (a unit whose pairing never left this
 * client has nothing to unpair on the server) and only falls through to
 * `submitCombatUnpairSkirmish(combatFrontLineRowOf(unitId))` for a unit the server actually has
 * paired.
 *
 * **The reseed clears the draft — unconditionally, on every accepted frame.** `live/liveGestures.ts`
 * cannot call `combatPairDraftStore.clear()` itself (`live/**` may not import `hud/**`), so it
 * exposes a reseed EPOCH instead (`noteCombatReseed`/`combatReseedEpoch`/`subscribeCombatReseed`,
 * bumped by `useCombatLifecycle` immediately before every `openCombat`). This file subscribes via
 * `live/liveReact.ts`'s `useCombatReseedEpoch()` and clears the draft in the effect that watches it —
 * not on a diff, not on a guess about which pairing landed (doc 01 §B.3's "load-bearing" line; doc 02
 * §4.4 rule 3). That is also what keeps a **contradicting** frame (the server paired a row
 * differently than the local aim, or destroyed a unit the player was mid-drag on) from leaving any
 * residue anywhere: `CombatState` is never written from here in the first place, and the draft that
 * named the old aim is gone by the time the next frame renders, regardless of whether the two agree.
 *
 * > **CORRECTION (issue #104) — the reseed now RECONCILES the draft while the battle is still in
 * > `ESTABLISH_SKIRMISHES`.** Wiping it on every frame meant the frame confirming the first pair
 * > also threw away every other drafted half, so the attacker could never place all of their own
 * > front-line units first and the defender's after. The reseed now drops only the halves that frame
 * > settled (a now-confirmed or vanished unit) and moves a half the server overwrote to a free row
 * > (`reconcileDraftRows`); any other frame still clears it whole. And because `PairSkirmish`
 * > appends, a completed row is first moved to the next confirmed row (`moveRow`) before it is
 * > submitted, so the draft and the confirmed rows never disagree on where a pair sits.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { canDropUnitOn, combatLayoutInput, viewerBattleSide } from '../../state/combatModel'
import { combatAcceptsCard } from '../../live/combatBoard'
import { useCombatDragStore } from './combatDragStore'
import { setCombatPointer } from './combatDragPointer'
import { combatGroundAt, combatSnapRadius, currentCombatField } from './combatFocus'
import { useCombatFocusStore } from './combatFocusStore'
import { combatSlots, nearestSlot } from './combatSceneLayout'
import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import type { CombatDropGate, CombatRelease } from './combatDrop'
import { CombatDragContext } from './combatDragApi'
import { SELECT_PRESS_MS } from '../common/useLongPressHover'
import type { CombatDragPayload, CombatSlot, CombatState } from './combatTypes'
// [Iteration 9, B.2] The live release branch — see this file's header. `hud/** → live/**` is the
// allowed import edge (`live/importBoundary.test.ts`); `liveGestures.ts`'s functions are all
// synchronous and all internally gated on `liveModeActive()`, so nothing here needs its own guard
// around a call INTO them — only around whether to call them at all vs. the mock switch.
import {
  combatAcceptsUnitDrop,
  combatFrontLineRowOf,
  liveModeActive,
  submitCombatAssignSupport,
  submitCombatPairSkirmish,
  submitCombatPlaceCard,
  submitCombatUnassignSupport,
  submitCombatUnpairSkirmish,
  submitCombatUnplaceCard,
} from '../../live/liveGestures'
import { useCombatReseedEpoch } from '../../live/liveReact'
import { confirmedRowCount, useCombatPairDraftStore } from './combatPairDraftStore'
import { ADOPT_FIRST_POINTER_ID, beginPointerSession } from '../common/dnd/pointerSession'
import './CombatDragContext.css'

export interface CombatDragProviderProps {
  children: ReactNode
}

/** Band 2's two opaque staging panels — `CombatStagingArea.tsx`'s own `hud-combat-staging` class
 *  (`CombatStagingArea.css`), read live rather than registered through a ref, because (unlike
 *  `hud/build/stagingDropTarget.ts`'s cross-PORTAL problem) the panels and this provider are already
 *  in the same mounted tree — `<CombatDragProvider>` wraps both `<CombatScene/>` and `<CombatChrome/>`
 *  in `CombatViewport.tsx`. Queried fresh on every call (never cached) so it stays correct as the
 *  panels lay out / the window resizes, the same live-rect discipline `getStagingDropRect` documents.
 *  Deliberately the two PANEL elements, not `.hud-combat__band--staging` (the containing band, which
 *  spans the full width INCLUDING the gap between them): `CombatStagingArea.css`'s own header notes
 *  "the background shows through AROUND and BETWEEN the panels" — that gap is canvas, not opaque
 *  chrome, so a point there must NOT trigger the DOM ghost. Empty array (never `null`) when no
 *  staging panel is mounted — a test harness that renders only `<CombatDragProvider>` in isolation,
 *  say — so `overStagingPanel` below degrades to "never occluded" rather than throwing. */
function stagingPanelRects(): DOMRect[] {
  if (typeof document === 'undefined') return []
  return Array.from(document.querySelectorAll<HTMLElement>('.hud-combat-staging')).map((el) =>
    el.getBoundingClientRect(),
  )
}

function pointInRect(rect: DOMRect, clientX: number, clientY: number): boolean {
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
}

/** Whether `(clientX, clientY)` currently lands on one of band 2's opaque staging panels — the exact
 *  condition under which `<CombatDragGhost>`'s 3D model, painted BELOW the DOM chrome, is invisible
 *  (this file's header CORRECTION). */
function overStagingPanel(clientX: number, clientY: number): boolean {
  return stagingPanelRects().some((rect) => pointInRect(rect, clientX, clientY))
}

/** Move the DOM ghost to the pointer, imperatively (`style.transform`, never React state) — the same
 *  `translate(...) translate(-50%, -50%)` idiom `BuildDragContext.tsx`'s own `moveGhostTo` uses, so
 *  the node is a real reference to move only when it exists; a `null` ref (the first call inside
 *  `startDrag`, before React has mounted the ghost for this gesture — Build's own file has the
 *  identical one-frame gap) is a harmless no-op. */
function positionDomGhost(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
}

/** Show/hide the DOM ghost by `visibility`, never `display` (no reflow on a per-move write) and
 *  never React state (this component's own render-frequency rule — see the header's continuous vs.
 *  discrete table). A `null` ref is a no-op, matching `positionDomGhost` above. */
function setDomGhostOccluded(el: HTMLDivElement | null, occluded: boolean): void {
  if (!el) return
  el.style.visibility = occluded ? 'visible' : 'hidden'
}

/** The viewport's own aspect, read off `window` — valid because the combat canvas is full-bleed
 *  (`inset: 0`) inside a full-viewport modal (`COMBAT_PLACEMENT`), so the canvas's aspect and the
 *  window's are the same number by construction — the same reasoning `CombatViewport.tsx`'s own
 *  `useViewportAspect` states, applied here outside React for the same reason `resolveReleaseAt`
 *  below reads `combatLayoutInput` off `getState()` rather than a memoized prop. */
function viewportAspect(): number {
  if (typeof window === 'undefined') return 1
  return window.innerWidth / Math.max(1, window.innerHeight)
}

/** The pointerup hit test — doc 04 §2's `resolve:` step. See this file's header for why it is
 *  recomputed here rather than trusting `hoveredSlotId`. `startDrag`'s window listeners run outside
 *  React — there is no memoized prop to read the table from here — so both `combatLayoutInput` and
 *  the `state` argument F.4 added to `candidateSlotsFor`/`resolveCombatRelease` are built fresh off
 *  ONE `useCombatStore.getState()` read, which is always current regardless of the last render. */
function resolveReleaseAt(
  payload: CombatDragPayload,
  clientX: number,
  clientY: number,
): CombatRelease {
  const state = useCombatStore.getState()
  const listed = listedRowAt(clientX, clientY)
  if (listed !== null) return resolveCombatRelease(payload, slotInRow(payload, listed, state), state)
  const table = currentCombatField(state, viewportAspect())
  const ground = combatGroundAt(table, clientX, clientY, window.innerWidth, window.innerHeight)
  const candidates = candidateSlotsFor(payload, table, state, unitGate(state))
  const slot = nearestSlot({ x: ground[0], z: ground[2] }, candidates, combatSnapRadius(table))
  return resolveCombatRelease(payload, slot, state)
}

/** Which battle side `unitId` belongs to, or `null` for an unknown/dangling id — a plain data
 *  comparison against `CombatState.attacker`/`defender` (no rule content, doc 01 §C.1 item 2's
 *  "pure axis translation" class), used only to file a `'pair'` release's unit into the right half
 *  of {@link useCombatPairDraftStore}'s row. Degrades to `null` rather than throwing — the same
 *  "an incomplete precondition means found nothing" discipline `combatFrontLineRowOf`
 *  (`live/liveGestures.ts`) documents for the same reason: a reseed landing mid-drag (doc 02 §E.4)
 *  can make `release.unitId` absent from `state.units` between `resolveReleaseAt` and here. */
function unitBattleSide(state: CombatState, unitId: string): 'ATTACKER' | 'DEFENDER' | null {
  const unit = state.units[unitId]
  if (!unit) return null
  if (unit.owner === state.attacker) return 'ATTACKER'
  if (unit.owner === state.defender) return 'DEFENDER'
  return null
}

/**
 * [Iteration 9, **B.2**] The live release branch — see this file's header for the full argument.
 * Never calls a `combatStore` action; only reads it (`useCombatStore.getState()`, for the unit-owner
 * lookup a `'pair'` release needs) and writes only the LOCAL {@link useCombatPairDraftStore}. Every
 * other kind routes straight through one of `live/liveGestures.ts`'s `submitCombat*` functions, which
 * are themselves the only thing that ever reaches the wire.
 */
function applyLiveRelease(release: CombatRelease): void {
  switch (release.kind) {
    case 'pair': {
      const side = unitBattleSide(useCombatStore.getState(), release.unitId)
      if (!side) break // dangling/unknown id — degrade, never throw (doc 01 §A.6)
      const draft = useCombatPairDraftStore.getState()
      draft.place(release.row, release.unitId, side)
      // Re-read AFTER place() — `rows` was just replaced (H3), so a stale local binding of `draft`
      // would still be correct here since `place` returns void and we re-derive from `getState()`.
      const row = useCombatPairDraftStore.getState().rows[release.row]
      if (row?.attackerUnit && row?.defenderUnit) {
        // `PairSkirmish` appends, so the pair will land at the next confirmed row — move the draft
        // there first, so the other rows' drafted halves stay where the player put them (#104).
        draft.moveRow(release.row, confirmedRowCount(useCombatStore.getState().skirmishes))
        submitCombatPairSkirmish(row.attackerUnit, row.defenderUnit)
      }
      break
    }
    case 'unpair': {
      const draft = useCombatPairDraftStore.getState()
      const draftedRow = draft.rows.findIndex(
        (r) => r.attackerUnit === release.unitId || r.defenderUnit === release.unitId,
      )
      if (draftedRow !== -1) {
        // A pairing that never left this client — nothing to unpair on the server, so nothing is
        // submitted; only the local aim is withdrawn.
        draft.remove(release.unitId)
        break
      }
      const serverRow = combatFrontLineRowOf(release.unitId)
      if (serverRow !== null) submitCombatUnpairSkirmish(serverRow)
      break
    }
    case 'assign':
      submitCombatAssignSupport(release.unitId, release.row)
      break
    case 'unassign':
      submitCombatUnassignSupport(release.unitId)
      break
    case 'placeCard':
      submitCombatPlaceCard(release.row, release.cardId, release.slot)
      break
    case 'returnCard':
      submitCombatUnplaceCard(release.row, release.slot)
      break
    case 'none':
      break
  }
}

const unitGate = (state: CombatState): CombatDropGate =>
  liveModeActive() ? combatAcceptsUnitDrop : (u, s) => canDropUnitOn(state, u, s)

/** Everywhere the piece may go, whichever skirmish is on show. */
function slotsAnywhere(payload: CombatDragPayload, state: CombatState): CombatSlot[] {
  const table = combatSlots(combatLayoutInput(state), viewportAspect())
  return candidateSlotsFor(payload, table, state, unitGate(state))
}

/** The skirmish whose entry in the list lies under the pointer. */
function listedRowAt(clientX: number, clientY: number): number | null {
  const entry = document.elementFromPoint?.(clientX, clientY)?.closest('[data-skirmish]')
  return entry ? Number(entry.getAttribute('data-skirmish')) : null
}

/** The place a piece takes when it is dropped on a skirmish as a whole. */
function slotInRow(payload: CombatDragPayload, row: number, state: CombatState): CombatSlot | null {
  const slots = slotsAnywhere(payload, state).filter((s) => s.row === row)
  if (payload.kind === 'combatUnit') return slots[0] ?? null
  const free = slots.find(({ kind }) => {
    const slot = kind === 'standardCard' ? 'standard' : 'reinforcement'
    if (liveModeActive()) return combatAcceptsCard(row, payload.cardId, slot)
    const { attackerCards, defenderCards } = state.skirmishes[row]!
    return (viewerBattleSide(state) === 'DEFENDER' ? defenderCards : attackerCards)[slot] === null
  })
  return free ?? null
}

/** A press that travels no further than this is a tap. Fingers wobble more than a mouse. */
const TAP_TRAVEL_PX = 8

/** Whether a tap may pick this piece: it can go somewhere right now, and it is not a card already
 *  lying on the field (tapping that one shows it large). */
function canPick(payload: CombatDragPayload): boolean {
  if (payload.kind === 'combatCard' && payload.from.kind !== 'hand') return false
  const state = useCombatStore.getState()
  if (payload.kind === 'combatCard' && !state.hands.viewer.includes(payload.cardId)) return false
  if (payload.kind === 'combatUnit' && !state.units[payload.unitId]) return false
  return slotsAnywhere(payload, state).length > 0
}

export function CombatDragProvider({ children }: CombatDragProviderProps) {
  const begin = useCombatDragStore((s) => s.begin)
  const endDrag = useCombatDragStore((s) => s.end)
  const pairSkirmish = useCombatStore((s) => s.pairSkirmish)
  const unpairSkirmish = useCombatStore((s) => s.unpairSkirmish)
  const assignSupport = useCombatStore((s) => s.assignSupport)
  const unassignSupport = useCombatStore((s) => s.unassignSupport)
  const placeCombatCard = useCombatStore((s) => s.placeCombatCard)
  const unplaceCombatCard = useCombatStore((s) => s.unplaceCombatCard)
  // Discrete reads (once per gesture — `begin`/`end` are the only writers), exactly the same shape
  // `<CombatDragGhost>` already reads this store with for ITS OWN render decision. Drives only
  // whether the DOM ghost node exists at all; its per-move position/visibility are imperative writes
  // below, never React state (this file's header CORRECTION).
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)

  const payloadRef = useRef<CombatDragPayload | null>(null)
  // The floating DOM ghost's own node — imperatively positioned/shown by `onMove`/`startDrag` below,
  // never through React state (this file's header CORRECTION; `CombatDragContext.css`'s header on
  // why `visibility`, not `display`).
  const domGhostRef = useRef<HTMLDivElement | null>(null)
  // The current gesture's own teardown, so an unmount mid-drag (see this file's header) can remove
  // the window listeners without waiting for a pointer event that may never come once the tree is
  // gone. `null` whenever no gesture is in flight.
  const teardownRef = useRef<(() => void) | null>(null)
  const picked = useCombatDragStore((s) => s.picked)
  const pick = useCombatDragStore((s) => s.pick)
  const clearPick = useCombatDragStore((s) => s.clearPick)

  // [Wave 2, K.1] The 7-way routing table from this file's header, one case per `CombatRelease.kind`
  // (`combatDrop.ts`, F.4). `'none'` is silent (doc 04 §6): the dragged unit/card's disappearance
  // from its source is a render-time filter, not a state mutation (`StagingCanvas.ParkedItem`'s
  // pattern, and `CombatHands.tsx`'s equivalent for cards), so a plain miss has nothing in the store
  // to undo.
  //
  // [Iteration 9, B.2] `liveModeActive()` is checked FIRST, before any `combatStore` action is even
  // referenced below — this file's header's "the store is READ-ONLY in live mode" section. Mock mode
  // is byte-identical to before B.2 (same switch, same six actions), which is why the whole existing
  // mock-mode suite passes unmodified.
  //
  // [Iteration 8, live-defect pass] Left deliberately unchanged here, including the 'pair' case —
  // `combatStore.pairSkirmish(unitId, row)` still fires on EVERY drop, not just the second. This is
  // not the same shortcut live mode had to close: mock mode has no wire command to keep atomic (there
  // is no `PairSkirmish` object here, just two direct field writes to `state.skirmishes[row]`), and
  // `pairSkirmish` itself only ever touches the dragged unit's OWN owner field (`state/combatStore.ts`
  // — `field = unit.owner === state.attacker ? 'attackerUnit' : 'defenderUnit'`), leaving the other
  // half exactly as it was. The first drop therefore ALREADY renders provisionally through the
  // ordinary confirmed-state path (`placedUnits` below, via doc 09 §3.2's null-skip), and the row
  // only reads as "paired" once both halves are non-null — the identical two-drop FEEL the pair draft
  // exists to give live mode, achieved here for free by mock mode's own pre-existing one-field-at-a-
  // time write. Routing mock through `combatPairDraftStore` too would only add a second source of
  // truth for something `combatStore` already represents correctly.
  const applyRelease = useCallback(
    (release: CombatRelease) => {
      clearPick()
      if ('row' in release) useCombatFocusStore.getState().show(release.row)
      if (liveModeActive()) {
        applyLiveRelease(release)
        return
      }
      switch (release.kind) {
        case 'pair':
          pairSkirmish(release.unitId, release.row)
          break
        case 'unpair':
          unpairSkirmish(release.unitId)
          break
        case 'assign':
          assignSupport(release.unitId, release.row)
          break
        case 'unassign':
          unassignSupport(release.unitId)
          break
        case 'placeCard':
          placeCombatCard(release.cardId, release.row, release.slot)
          break
        case 'returnCard':
          unplaceCombatCard(release.row, release.slot)
          break
        case 'none':
          break
      }
    },
    [
      clearPick,
      pairSkirmish,
      unpairSkirmish,
      assignSupport,
      unassignSupport,
      placeCombatCard,
      unplaceCombatCard,
    ],
  )

  // [Iteration 9, B.2] The pair draft's ONLY clear trigger — this file's header. `useCombatReseedEpoch`
  // (`live/liveReact.ts`) is a `useSyncExternalStore` read of `liveGestures.ts`'s module-scope reseed
  // counter, bumped once per ACCEPTED frame by `useCombatLifecycle`, immediately before `openCombat`.
  // Unconditional: this effect does not compare the epoch to anything about the draft's own contents,
  // it just clears on every change — including the very first render, which clears an already-empty
  // draft harmlessly. In mock mode the epoch never changes (`noteCombatReseed` is only ever called
  // from the live observer), so this fires once on mount and never again.
  //
  // [Issue #104] A frame still in `ESTABLISH_SKIRMISHES` RECONCILES the draft instead of wiping it:
  // only the halves that frame settled (now-confirmed or vanished units) go, so the attacker can
  // draft every one of their own front-line units first and then the defender's, one pair landing
  // per completed row. Any other frame — a later step, a closed battle — still clears it whole.
  const reseedEpoch = useCombatReseedEpoch()
  useEffect(() => {
    const combat = useCombatStore.getState()
    const draft = useCombatPairDraftStore.getState()
    if (!combat.open || combat.step !== 'ESTABLISH_SKIRMISHES') {
      draft.clear()
      return
    }
    draft.reconcile(combat.skirmishes, new Set(Object.keys(combat.units)))
  }, [reseedEpoch])

  const startDrag = useCallback(
    (payload: CombatDragPayload, clientX: number, clientY: number) => {
      // Defensive: tear down a STALE previous gesture's listeners first, so a re-entrant startDrag
      // (should not happen with one pointer, but a misbehaving caller could) cannot leak them.
      teardownRef.current?.()

      const startedAt = performance.now()
      payloadRef.current = payload
      begin(payload)
      setCombatPointer(clientX, clientY)
      // Best-effort: `domGhostRef.current` is still `null` here on the very first gesture (React has
      // not yet committed the `dragging`-gated mount from `begin()` above) — a harmless no-op, the
      // same one-frame gap `BuildDragContext.tsx`'s own `startDrag` accepts for its `moveGhostTo`
      // call. It self-heals on the first real `pointermove`, below.
      positionDomGhost(domGhostRef.current, clientX, clientY)
      setDomGhostOccluded(domGhostRef.current, overStagingPanel(clientX, clientY))

      const onMove = (ev: PointerEvent) => {
        // Continuous value only — no React state, no store write (hookup guide §1.8). See this
        // file's header for why the hover computation is NOT done here.
        setCombatPointer(ev.clientX, ev.clientY)
        // Also continuous, also imperative (this file's header CORRECTION): the DOM ghost tracks the
        // pointer directly and shows itself only while occluding opaque staging chrome, so the two
        // ghosts read as one continuous object as the pointer crosses the band boundary — whichever
        // one is currently hidden costs nothing extra to keep updating underneath.
        positionDomGhost(domGhostRef.current, ev.clientX, ev.clientY)
        const listed = listedRowAt(ev.clientX, ev.clientY)
        setDomGhostOccluded(
          domGhostRef.current,
          listed !== null || overStagingPanel(ev.clientX, ev.clientY),
        )
        if (listed !== null) useCombatFocusStore.getState().show(listed)
      }

      const finish = (release: CombatRelease) => {
        teardownRef.current = null
        payloadRef.current = null
        endDrag()
        applyRelease(release)
      }

      const onUp = (ev: PointerEvent) => {
        const active = payloadRef.current
        if (active && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) <= TAP_TRAVEL_PX) {
          teardownRef.current = null
          payloadRef.current = null
          endDrag()
          // A long press reads the card; only a short one picks it.
          if (performance.now() - startedAt < SELECT_PRESS_MS && canPick(active)) pick(active)
          return
        }
        finish(active ? resolveReleaseAt(active, ev.clientX, ev.clientY) : { kind: 'none' })
      }

      const onCancel = () => {
        const active = payloadRef.current
        // "Treated as a miss" (doc 04 §6) — resolved with slot=null directly, bypassing the ground
        // computation entirely (see this file's header). A FRESH `getState()` read, same as
        // `resolveReleaseAt`, because F.4 made a miss's meaning phase-dependent.
        finish(active ? resolveCombatRelease(active, null, useCombatStore.getState()) : { kind: 'none' })
      }

      // Follows one pointer, so a second finger lifting cannot end this drag.
      teardownRef.current = beginPointerSession(document.body, ADOPT_FIRST_POINTER_ID, { onMove, onUp, onCancel })
    },
    [begin, endDrag, applyRelease, pick],
  )

  // The second tap of a tap-tap placement may land on the battlefield itself, not only on the board.
  useEffect(() => {
    if (!picked) return
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      const onField = e.target instanceof Element && e.target.closest('.hud-combat canvas') !== null
      const inPanel = e.target instanceof Element && e.target.closest('.hud-combat__chrome') !== null
      down = onField && !inPanel ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const start = down
      down = null
      if (!start || payloadRef.current) return
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_TRAVEL_PX) return
      const release = resolveReleaseAt(picked, e.clientX, e.clientY)
      if (release.kind === 'pair' || release.kind === 'assign' || release.kind === 'placeCard') {
        applyRelease(release)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      clearPick()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp)
    // Capture on window: ahead of the battle window's own Escape, which would close it.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [picked, applyRelease, clearPick])

  // A picked piece stays picked only while it can still go somewhere.
  const step = useCombatStore((s) => s.step)
  useEffect(() => {
    if (picked && !canPick(picked)) clearPick()
  }, [picked, reseedEpoch, step, clearPick])

  // Unmount mid-drag (this file's header): remove any still-attached listeners and reset the
  // discrete drag state, but resolve NOTHING — `assignSupport`/`unassignSupport` are never called
  // here, because `combatStore` was never touched mid-gesture in the first place.
  useEffect(() => {
    return () => {
      teardownRef.current?.()
      payloadRef.current = null
      endDrag()
      clearPick()
    }
  }, [endDrag, clearPick])

  return (
    <CombatDragContext.Provider value={{ startDrag, release: applyRelease }}>
      {children}
      {/* The DOM ghost (this file's header CORRECTION) — mounted whenever a gesture is live,
          regardless of payload kind; `positionDomGhost`/`setDomGhostOccluded` above are what decide
          whether it is actually VISIBLE at any given pointer position. `aria-hidden`: purely a visual
          stand-in for the 3D ghost, which already carries the drag's real semantics. */}
      {dragging && payload && (
        <div ref={domGhostRef} className="hud-combat-drag-ghost" aria-hidden="true">
          {payload.kind === 'combatUnit' ? (
            <span
              className="hud-combat-drag-ghost__unit"
              style={{ background: payload.color }}
            />
          ) : (
            <span
              className="hud-combat-drag-ghost__card"
              style={
                payload.art
                  ? { backgroundImage: `url(${payload.art})` }
                  : { background: payload.color }
              }
            />
          )}
        </div>
      )}
    </CombatDragContext.Provider>
  )
}
