/**
 * CombatSlotHighlights — candidate outlines, hover ring and drop preview (doc 04 §5; doc 09 §3.3;
 * doc 10 K.3). One of the children of `<CombatSkirmishRows>`.
 *
 * Milestone **D.3** (part one, unit-only). Milestone **K.3** (wave 2, doc 10 §2.10) is this file's
 * second author: it teaches the highlights `combatDrop.ts`'s (F.4) second payload `kind`. Milestone
 * **B.3** (iteration 9, doc 01 §C.3) is this file's third author: it teaches the `candidates`
 * `useMemo` B.1's `gate` parameter. Owns this file and `CombatDragGhost.tsx`.
 *
 * ## What K.3 changed
 *
 * `CombatDragPayload` is a discriminated union (`combatUnit` | `combatCard`, W2.0). `candidateSlotsFor`
 * (F.4) gained a third `state: CombatState` parameter. This file's ONE call site (the `candidates`
 * `useMemo` below) now passes it. Unlike `CombatDragGhost.tsx`'s `useFrame` — which runs outside
 * React's render cycle and so must call `useCombatStore.getState()` fresh every tick — THIS
 * component's third argument is `combat`, the ordinary whole-store hook subscription already read at
 * the top of the function: a normal render body has no "stale between renders" risk the way an
 * imperative per-frame callback does, and `combat` is already in `candidates`' own dependency array,
 * so a store update this component doesn't otherwise care about (a hand change, say) still forces a
 * fresh `candidateSlotsFor` call on the next render. Same underlying rule ("never let a call site read
 * a captured, possibly-stale state" — K.1's own discipline, `CombatDragContext.tsx`'s header); two
 * different mechanisms because one call site is per-frame and the other is per-render.
 *
 * Two highlights, both driven off `combatDragStore` and both derived from the SAME
 * `candidateSlotsFor(payload, table, state)` the drop's own hit test uses (`combatDrop.ts`, F.4) — so
 * a highlight can never appear anywhere a drop wouldn't land (doc 04 §5's own guarantee), for EITHER
 * payload kind:
 *
 *  1. **Candidate outlines** — the moment a drag begins, EVERY candidate slot draws a dashed ground
 *     outline. Gated on `dragging && payload` only, never on `hoveredSlotId` — that is what makes
 *     outlines appear on **pickup**, not on hover (doc 07 §3's acceptance line, and the easy-to-get-
 *     backwards behaviour the milestone brief calls out). `CombatSlotHighlights.test.tsx` proves
 *     this directly: outlines render with `hoveredSlotId: null`. `CandidateOutline` only ever reads
 *     `position`/`half` off a `CombatSlot`, so it needs no payload-kind branch at all: during
 *     `PLACE_COMBAT_CARDS` the candidate set IS the acting side's `standardCard`/`reinforcementCard`
 *     slots (F.4's gate table), and this loop outlines exactly those, unchanged code.
 *  2. **Hover ring** — the currently-`hoveredSlotId` slot draws a solid ring in the viewer's faction
 *     accent (`playerColor(viewer's colorIndex)`, degrading to the map's generic
 *     `DROP_HIGHLIGHT_COLOR` if the viewer has no seeded `PlayerSummary`). Also generic across both
 *     payload kinds, same reason as (1).
 *
 * Plus a **ghost preview** — the real dragged UNIT's model, translucent, at the hovered slot's
 * `position` — never a second, hand-computed position. This part IS kind-specific: it exists ONLY for
 * a `combatUnit` payload. `CardMarker` (`hud/common/CardMarker.tsx`) has no `opacity` prop, and this
 * file may not add one — it is shared with the build overlay, and K.3 does not own it (only
 * `CombatDragGhost.tsx`/`CombatSlotHighlights.tsx` are this milestone's files). Forking or wrapping it
 * to fake translucency for one caller would be exactly the H4 reuse failure doc 08 names. The
 * candidate outline + hover ring already mark a card's target slot unambiguously without it — a
 * second, opaque duplicate card would risk reading as "already placed," which is actively misleading
 * mid-drag, so this is a deliberate omission, not a gap. `CombatDragGhost.tsx` is what shows the
 * dragged card at all times (doc 04 §2's "the real model in the scene is the ghost").
 *
 * ## The highlight invariant (B.3, doc 01 §C.3, hookup guide §5.2)
 *
 * B.1 (`combatDrop.ts`) turned `candidateSlotsFor`'s hard-wired `canDropUnitOn` call into a fourth
 * parameter, `gate: CombatDropGate`. The `candidates` `useMemo` below branches on
 * `liveModeActive()`: mock mode keeps B.1's byte-identical closure,
 * `(u, s) => canDropUnitOn(combat, u, s)`; live mode passes `src/live/liveGestures.ts`'s
 * `combatAcceptsUnitDrop` **directly, by reference — never re-wrapped in a new arrow function**.
 *
 * That "by reference" phrasing is load-bearing. `combatAcceptsUnitDrop` is one module-level
 * export; every importer gets the exact same function object (ES module bindings are singletons).
 * `CombatDragGhost.tsx` (this file's sibling, same milestone) does the identical
 * `liveModeActive() ? combatAcceptsUnitDrop : (u, s) => canDropUnitOn(state, u, s)` branch for its
 * own per-frame `candidateSlotsFor` call, and `CombatDragContext.tsx`'s `resolveReleaseAt` (B.2) is
 * documented — in `combatAcceptsUnitDrop`'s own doc comment, `liveGestures.ts` — to do the same.
 * Three independent call sites, one shared singleton: **a highlight can never promise a
 * destination the drop then refuses**, because "the drop" and "the highlight" run the identical
 * predicate, not merely an equivalent one. Had any of the three instead written
 * `(u, s) => combatAcceptsUnitDrop(u, s)`, that would be a NEW function object at each call site —
 * behaviorally identical today, but no longer the SAME instance. `CombatSlotHighlights.test.tsx`
 * asserts the literal-reference shape structurally (a source check) and confirms
 * `combatAcceptsUnitDrop` is the function actually invoked as `gate` at runtime (a wrapped spy on
 * the `liveGestures` export, delegating to the real implementation) — not merely that live and
 * mock modes happen to agree on one fixture.
 *
 * ⚠ **CORRECTION (B.3) to doc 01 §C.3's own wording** ("`CombatSlotHighlights.tsx` and
 * `CombatDragContext.tsx` both call `candidateSlotsFor` today; they must be passed the same
 * gate") and to `liveGestures.ts`'s `combatAcceptsUnitDrop` doc comment (which repeats the same
 * two-file list). **`combatDrop.ts`'s own B.1 header is the correct, complete count**: THREE call
 * sites share this gate, not two — `CombatDragGhost.tsx`'s per-frame hit test is what actually
 * drives `hoveredSlotId`, which THIS file reads to decide the hover ring/preview. If the ghost's
 * hit test used a different gate than this file's candidate outlines, the outline (say) could mark
 * a slot the ghost's own hit test would never report as hovered — the same class of lie the
 * invariant exists to rule out, just between two client-side renderers instead of client vs.
 * server. Both `CombatDragGhost.tsx` and this file pass the identical `combatAcceptsUnitDrop`
 * reference, so the three-way invariant holds regardless of the doc's undercount.
 *
 * ## Materials, opacity, and doc 08 §5.3's check
 *
 * Three materials here, all `transparent: true` with a plain `opacity`, and **none of them ever set
 * `alphaTest`** — the trap is `transparent` + a hard `alphaTest`, which discards every fragment past
 * the threshold (opacity is multiplied into alpha before the comparison); nothing below does that:
 *
 * | Material | Opacity | Notes |
 * |---|---|---|
 * | Candidate outline (`THREE.LineDashedMaterial`) | `0.55` | Same number and the same "transparent, never alphaTest" discipline as `CombatCardSlots.tsx`'s `EmptyCardOutline` — the sibling "here is an available slot" cue in this same scene. |
 * | Hover ring (`meshBasicMaterial`) | `0.85` | Matches `DragLayer.tsx`'s own highlight-ring opacity (`0.8`, rounded up slightly since this ring is smaller on screen) — the map's own "you are here" convention, ported. |
 * | Ghost preview (`<UnitModel opacity=…>`, UNIT payload only) | `0.55` | Matches `PendingUnitTokens.tsx`'s `PENDING_OPACITY` and `SetupCarriedPiece.tsx`'s `CARRIED_PLANET_OPACITY` — both `0.55` — which is this repo's established "provisional, not yet real" band. `UnitModel`'s own material never sets `alphaTest` (its header/props confirm), so this stays merely translucent. |
 *
 * **No animation, no pulse.** Doc 08 §5.3's second trap — "a pulsing provisional token whose floor
 * sits below the established provisional band reads as barely visible" — does not apply here at all:
 * the preview's opacity is a fixed `0.55`, matching the band exactly rather than dipping below it on
 * some animated cycle. `PendingUnitTokens.tsx` pulses its EMISSIVE intensity (not opacity) between
 * 0.15 and 0.65 for a "waiting" read; this component intentionally does none of that — a drop preview
 * is about POSITION, not urgency, so a static translucency is the more honest cue and there is no
 * `useFrame` in this file at all (candidate/hover state already changes at gesture frequency via the
 * store; nothing here needs a frame loop of its own).
 *
 * ## Why the dashed outline is hand-computed, not `computeLineDistances()` on a ref
 *
 * Copied from `CombatCardSlots.tsx`'s `EmptyCardOutline` (C.2's own note, left for D.3): dash rhythm
 * needs a per-vertex `lineDistance` attribute, normally supplied by `.computeLineDistances()` on a
 * MOUNTED `Line`/`LineSegments` ref — which only resolves under a real R3F `<Canvas>`, and this
 * repo's combat-scene tests mount through plain `react-dom`. The distances are computed by hand in a
 * `useMemo` instead, mirroring `Line.computeLineDistances()`'s own cumulative-distance algorithm.
 * Not imported from `CombatCardSlots.tsx` (not exported, and that file is C.2's/G.2's alone) —
 * duplicated locally, exactly as C.2's note anticipated.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { useCombatStore } from '../../state/combatStore'
import { canDropUnitOn } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { DROP_HIGHLIGHT_COLOR } from '../../scene/sceneConstants'
import { useCombatDragStore } from './combatDragStore'
import { candidateSlotsFor } from './combatDrop'
import type { CombatDropGate } from './combatDrop'
import { combatAcceptsUnitDrop, liveModeActive } from '../../live/liveGestures'
import { COMBAT_UNIT_SCALE } from './combatSceneLayout'
import type { CombatSlot, CombatSlotTable } from './combatTypes'

export interface CombatSlotHighlightsProps {
  table: CombatSlotTable
}

const NO_CANDIDATES: CombatSlot[] = []

/** Defensive fallback — see `CombatDragGhost.tsx`'s identical constant for why this is unreachable
 *  in practice but still needs SOME value rather than a throw. */
const FALLBACK_RACE = 'terran'

// ---------------------------------------------------------------------------------------------
// Candidate outline — copied from `CombatCardSlots.tsx`'s `EmptyCardOutline` pattern (this file's
// header explains why it can't be a ref-based `computeLineDistances()` call).
// ---------------------------------------------------------------------------------------------

const CANDIDATE_OUTLINE_COLOR = '#f4f1ea' // same cream as CombatCardSlots' EmptyCardOutline
const CANDIDATE_OUTLINE_OPACITY = 0.55
const CANDIDATE_OUTLINE_DASH = 0.08
const CANDIDATE_OUTLINE_GAP = 0.06
/** Lift above `y = 0` so the outline never z-fights with the ground plane — same technique and
 *  same reasoning as `CombatCardSlots.tsx`'s `EMPTY_CARD_OUTLINE_LIFT`/`CARD_PLANE_LIFT`. */
const CANDIDATE_OUTLINE_LIFT = 0.01

function CandidateOutline({
  position,
  half,
}: {
  position: [number, number, number]
  half: [number, number]
}) {
  const [hx, hz] = half

  const geometry = useMemo(() => {
    const corners: [number, number][] = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ]
    const points: number[] = []
    for (let i = 0; i < corners.length; i++) {
      const [x0, z0] = corners[i]
      const [x1, z1] = corners[(i + 1) % corners.length]
      points.push(x0, 0, z0, x1, 0, z1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))

    const vertexCount = points.length / 3
    const distances: number[] = [0]
    for (let i = 1; i < vertexCount; i++) {
      const dx = points[i * 3] - points[(i - 1) * 3]
      const dy = points[i * 3 + 1] - points[(i - 1) * 3 + 1]
      const dz = points[i * 3 + 2] - points[(i - 1) * 3 + 2]
      distances.push(distances[i - 1] + Math.hypot(dx, dy, dz))
    }
    geo.setAttribute('lineDistance', new THREE.Float32BufferAttribute(distances, 1))
    return geo
  }, [hx, hz])

  const material = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: CANDIDATE_OUTLINE_COLOR,
        dashSize: CANDIDATE_OUTLINE_DASH,
        gapSize: CANDIDATE_OUTLINE_GAP,
        transparent: true,
        opacity: CANDIDATE_OUTLINE_OPACITY,
      }),
    [],
  )

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  return (
    <lineSegments
      geometry={geometry}
      material={material}
      position={[position[0], position[1] + CANDIDATE_OUTLINE_LIFT, position[2]]}
    />
  )
}

// ---------------------------------------------------------------------------------------------
// Hover ring — a flat ring on the ground, same `ringGeometry` + `meshBasicMaterial` shape
// `scene/map/DragLayer.tsx`'s own highlight ring uses (H4 reuse of an established visual idiom,
// not a new one invented for combat).
// ---------------------------------------------------------------------------------------------

const HOVER_RING_OPACITY = 0.85
/** Multiples of the slot's own `half[0]` (never a hand-picked absolute size), so a retune of
 *  `UNIT_SLOT_HALF`/`CARD_W` in `combatSceneLayout.ts` resizes this ring automatically. */
const HOVER_RING_INNER_FACTOR = 1.3
const HOVER_RING_OUTER_FACTOR = 1.7
const HOVER_RING_LIFT = 0.012 // fractionally above the candidate outline, so the two never z-fight

function HoverRing({
  position,
  half,
  color,
}: {
  position: [number, number, number]
  half: [number, number]
  color: string
}) {
  const inner = half[0] * HOVER_RING_INNER_FACTOR
  const outer = half[0] * HOVER_RING_OUTER_FACTOR
  return (
    <mesh
      position={[position[0], position[1] + HOVER_RING_LIFT, position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[inner, outer, 32]} />
      <meshBasicMaterial color={color} transparent opacity={HOVER_RING_OPACITY} />
    </mesh>
  )
}

// ---------------------------------------------------------------------------------------------

export function CombatSlotHighlights({ table }: CombatSlotHighlightsProps) {
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)
  const hoveredSlotId = useCombatDragStore((s) => s.hoveredSlotId)
  // Whole-store subscription — same H3 reasoning as `CombatUnitSlots`/`CombatDragGhost`: this
  // component reacts to any battle change (the table it's handed already reflects one) and the
  // dragged unit's `race` lookup below is a plain field read, never a per-`getSnapshot` allocation.
  // Also this file's ONE fresh-read of the `state` `candidateSlotsFor` (F.4) now needs — see this
  // file's header for why a plain render-scoped hook read is the right mechanism here (unlike
  // `CombatDragGhost.tsx`'s `useFrame`, which must call `getState()` instead).
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)

  const colorIndexByPlayerId = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  // Gated on `dragging && payload` alone — NOT on `hoveredSlotId` — which is what makes candidate
  // outlines appear the instant a drag begins (doc 07 §3's acceptance line; see this file's header).
  // [Iteration 9, B.3 — doc 01 §C.3, hookup guide §5.2's invariant] `combatAcceptsUnitDrop` is
  // passed BY REFERENCE, never wrapped in a new closure — the SAME instance `CombatDragGhost.tsx`'s
  // `useFrame` and `CombatDragContext.tsx`'s `resolveReleaseAt` (B.2) pass, so a highlight can
  // never promise a destination the drop then refuses. See this file's header, "The highlight
  // invariant". Mock mode keeps B.1's byte-identical closure.
  const candidates = useMemo(() => {
    if (!dragging || !payload) return NO_CANDIDATES
    const gate: CombatDropGate = liveModeActive()
      ? combatAcceptsUnitDrop
      : (u, s) => canDropUnitOn(combat, u, s)
    return candidateSlotsFor(payload, table, combat, gate)
  }, [dragging, payload, table, combat])

  if (!dragging || !payload) return null

  const hoveredSlot = hoveredSlotId ? (candidates.find((s) => s.id === hoveredSlotId) ?? null) : null

  const viewerColorIndex = colorIndexByPlayerId.get(combat.viewer)
  const accentColor = viewerColorIndex !== undefined ? playerColor(viewerColorIndex) : DROP_HIGHLIGHT_COLOR

  // The ghost PREVIEW — UNIT payload only (see this file's header for why a card payload gets no
  // equivalent duplicate). Position read straight off the slot table (never re-derived), at the
  // established 0.55 provisional opacity (see this file's header table).
  const unitPreview =
    hoveredSlot && payload.kind === 'combatUnit'
      ? (() => {
          const race = combat.units[payload.unitId]?.race ?? FALLBACK_RACE
          const { url, scale } = unitModelFor(payload.unitDefId, race)
          return (
            <UnitModel
              modelUrl={url}
              color={payload.color}
              scale={scale * COMBAT_UNIT_SCALE}
              position={hoveredSlot.position}
              opacity={0.55}
            />
          )
        })()
      : null

  return (
    <>
      {candidates.map((slot) => (
        <CandidateOutline key={slot.id} position={slot.position} half={slot.half} />
      ))}
      {hoveredSlot && (
        <>
          <HoverRing position={hoveredSlot.position} half={hoveredSlot.half} color={accentColor} />
          {unitPreview}
        </>
      )}
    </>
  )
}
