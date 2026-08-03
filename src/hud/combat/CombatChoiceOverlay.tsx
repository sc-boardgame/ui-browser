/**
 * CombatChoiceOverlay — the step-7/8 **unit** choosers, in the scene (Iteration 10, milestone
 * **C.1**, doc 01 §A.5, doc 02 §F.3's C.1/C.2/C.3 rows). The fifth child of
 * `<CombatSkirmishRows>`; that file never edits this one and this one never edits it.
 *
 * ## What it is, and why it is not a popover
 *
 * Three of the four decisions a battle stalls on at steps 7–8 ask the identical question —
 * *"pick ONE of your own units, out of a set the server has already enumerated"* — and every unit
 * in that set **is already rendered in 3D**, by `CombatUnitSlots.tsx`, at a `combatSlots()`
 * position. So the affordance is **in-scene highlight + click**, reusing the conventions
 * `CombatSlotHighlights.tsx` (the drag layer's candidate/hover cues) and
 * `CombatSkirmishClickTargets.tsx` (the invisible pickable mesh) already established.
 *
 * Doc 01 §A.5 states the negative form as a milestone-failure condition, and doc 02 §F.6's **H4**
 * and **H16** repeat it: *"a popover list of unit names where the units are already drawn in 3D is
 * a failed milestone — it is precisely Iteration 7's named defect."* There is no list, no label,
 * no text in this file at all.
 *
 * The three:
 *
 * | Decision | Rule | Command |
 * |---|---|---|
 * | *"your front line can't be hit but a supporter can — pick which of your units dies"* | `GVF-BG-040` | `ChooseSkirmishTarget` |
 * | *"the opponent's Spawn Broodling triggered — pick one of your own units"* | `BTL-BG-210` | `ChooseEndOfDestroyUnitsCasualty` |
 * | *"pick a splash casualty"* | `BTL-BG-240`/`KEY-BG-190` | `ChooseSplashCasualty` |
 *
 * **The fourth is deliberately NOT here.** `WithdrawCloakedUnit`/`DeclineCloakWithdrawal`
 * (`KEY-BG-020`) names its unit on the SERVER side (`pending.awaitingCloakWithdrawal`'s map value)
 * and asks the player for a **destination area index**, not for a unit — a different shape, whose
 * only honest surface today is the console. Doc 02 §F.6's **H16** carries that corollary verbatim:
 * *"do not over-unify — the cloak decision is a destination + decline, not a unit pick, and forcing
 * it into the unit chooser would offer the wrong gesture."* It stays in
 * `commandBridge.ts`'s `CONSOLE_ONLY_BATTLE_COMMANDS`, so `CombatCommands.tsx`'s stall banner keeps
 * naming it and pointing at the surface that can answer it.
 *
 * ## ⚠⚠ Everything comes from `legal`. Nothing here reads `pending`.
 *
 * This component imports no pending type, reads no `CombatState.pending` field, and takes no side
 * or step parameter. The candidate set is `live/liveGestures.ts`'s `combatChoiceCandidates()` — a
 * `getState()` wrapper around `commandBridge.ts`'s pure `combatChoiceCandidateIds(legal, index)` —
 * and a click submits `submitCombatChoice(unitId)`, which **selects** the matching command out of
 * that same `legal` array. Three reasons, all measured, all in `commandBridge.ts`'s own section
 * header at length:
 *
 * 1. **`pending` is not the stall signal.** Three of the five ways a battle stalls have
 *    `frame.pending === null` — notably the step-8 splash wait, where `autoTransitionSplash`
 *    returns `List.of()` and the engine simply stops (`BattleDecider.java:528-539`). A component
 *    gated on a pending flag renders nothing during exactly the stall it exists to unblock
 *    (doc 02 §F.6, **H17**).
 * 2. **`awaitingEndOfDestroyChoice` names the ability OWNER's side; the player who must choose is
 *    that side's OPPONENT** (`PendingBattleDecision.java:45-47`, and
 *    `LegalCommandGenerator.legalChooseEndOfDestroyUnitsCasualties:1337-1374` does the flip itself
 *    before it enumerates anything). A viewport that highlighted that field's side would tell the
 *    **wrong player** to act. Filtering `legal` — which the server already computed per seat —
 *    makes the trap structurally unreachable rather than merely avoided.
 * 3. **The four facets are concurrent, not alternatives** (`PendingBattleDecision.java:14-22`), so
 *    the candidate set is a UNION across command types and two different decisions can be live at
 *    once, on the same skirmish. `combatChoiceCommandsByUnit` models exactly that; a unit named by
 *    two facets opens the shared chooser rather than being guessed at.
 *
 * ## The one client-side gate, and why it is `isSpectator` and NOT `canAct`
 *
 * `canAct(state, side)` short-circuits on `actingSide(state) !== side`, and `actingBattleSide`
 * returns `'ATTACKER'` unconditionally for `RESOLVE_SKIRMISHES` (`state/combatModel.ts` — correct,
 * because `BattleDecider.decideResolveSkirmish:1186` compares against `frame.attacker()`). But a
 * `ChooseSkirmishTarget` is owed by **the side whose unit is about to die**, which is routinely the
 * DEFENDER, and a `ChooseSplashCasualty` is owed at `RESOLVE_SPLASH_DAMAGE`, for which
 * `actingBattleSide` returns `null` outright. Routing this component's gate through `canAct` would
 * therefore hide the chooser from the exact player who owes the decision — the stall, restored.
 *
 * So the only client-side gate here is **`isSpectator(combat)`**, `state/combatModel.ts`'s single
 * "is this viewer a participant" predicate (the same one `canAct` itself now consults). Everything
 * else is `legal`'s answer. A spectator's own `legal` is empty for these commands anyway —
 * `legalChooseSkirmishTargets` returns `List.of()` for a player who is neither
 * `frame.attacker()` nor `frame.defender()` (`LegalCommandGenerator.java:1503-1505`) — so this is
 * belt-and-braces over the server's own refusal, and it is the recently-fixed regression
 * (*"spectators could act"*) that makes stating it explicitly worth the line.
 *
 * ## Mock mode is a BRANCH, not a replacement
 *
 * `useIsLiveMode()` is false in mock mode and this component renders `null` — no mesh, no handler,
 * nothing added to the scene graph. The mock viewport is client-local: it has no server offers to
 * choose among, and inventing a mock chooser would mean inventing which units are eligible, which
 * is a rulebook (README R6). Every pre-existing mock-mode test therefore passes unmodified.
 *
 * ## Materials, opacity and picking — the established numbers, not new ones
 *
 * | Element | Geometry | Opacity | Where the number comes from |
 * |---|---|---|---|
 * | Candidate ring | `ringGeometry` on the ground | **0.55** | This feature's provisional band: `CANDIDATE_OUTLINE_OPACITY`, `PENDING_OPACITY`, `CARRIED_PLANET_OPACITY`, `EMPTY_CARD_OUTLINE_OPACITY` all agree (`CombatSlotHighlights.tsx`'s own table). |
 * | Hover ring | `ringGeometry` on the ground | **0.85** | `CombatSlotHighlights.tsx`'s `HOVER_RING_OPACITY`, itself the map's `DragLayer.tsx` convention ported. |
 * | Click target | `planeGeometry` at the slot's own footprint | **0** | `CombatSkirmishClickTargets.tsx`'s recipe. |
 *
 * ⚠ **The click target is `transparent: true, opacity: 0` and sets NO `alphaTest`** — the identical
 * recipe and the identical reason `CombatSkirmishClickTargets.tsx:98-113` records: `Mesh.raycast()`
 * (the method R3F's event system calls) never consults `opacity`/`transparent`/`alphaTest`; it
 * hit-tests the geometry, gated only by `object.visible`. An `opacity: 0` plane is exactly as
 * pickable as an opaque one. The doc 08 §5.3 trap is `transparent` combined with a hard
 * `alphaTest`, which discards every fragment — nothing here sets one, and a future "fix" that adds
 * one would make these meshes invisible without making them unpickable, i.e. would break the cue
 * and keep the click.
 *
 * A **ring** rather than the drag layer's dashed square outline is deliberate: a choice is not a
 * drop target, and the two cues sit on the same ground plane in the same scene, so they must not
 * read as the same affordance. Both established opacities are matched exactly; no new number is
 * introduced anywhere in this file.
 *
 * ## Hover state is per-POINTER-EVENT, never per frame
 *
 * The one `useState` here is written from `onPointerOver`/`onPointerOut` only. There is no
 * `useFrame`, no `useThree`, no R3F hook of any kind in this file — so, like
 * `CombatSkirmishClickTargets.tsx`/`CombatSlotHighlights.tsx`, it mounts identically under a real
 * `<Canvas>` or under plain `react-dom`, which is what its colocated test does. The hovered id is
 * re-validated against the live candidate set on every render rather than cleared on reseed, so a
 * candidate that disappears mid-hover simply stops drawing its ring.
 *
 * ## H-N1 — two pickable meshes on one raycast column
 *
 * `CombatSkirmishClickTargets.tsx` draws a row-wide invisible plane at `y = 0` over the same
 * footprint these targets sit in. Without `stopPropagation` on **both** `onPointerDown` and
 * `onClick`, one click could pick a casualty *and* submit a `ResolveSkirmish`. Both are stopped
 * here, and the click meshes are lifted marginally above `y = 0` so the nearer-hit ordering is not
 * left to z-fighting. (In live mode the row targets are additionally absent whenever a step-7
 * choice is open — `legalResolveSkirmishes` returns `List.of()` outright while
 * `frame.resolvingSkirmish()` is present, `LegalCommandGenerator.java:1470-1486` — and step 8 is a
 * different `step` entirely. The guard is here because *"currently unreachable"* is not a
 * property a click handler should depend on.)
 *
 * ## Positions come from the slot table, never a literal
 *
 * `unitSlotByUnitId` resolves each candidate to its `CombatSlot` by the same `(row, side, kind,
 * index)` address `CombatUnitSlots.tsx` renders it at — front lines through `sideOfUnit`, supporters
 * through `supportersBySide` in that array's own order. That resolution is duplicated here rather
 * than imported because `CombatUnitSlots.tsx` does not export it and is not this milestone's file to
 * edit (doc 02 §F.2's "not to be touched" list) — the same, already-precedented duplication
 * `CombatSlotHighlights.tsx` made of `CombatCardSlots.tsx`'s `EmptyCardOutline`. It shares the two
 * *real* primitives (`sideOfUnit`/`supportersBySide`, `state/combatModel.ts`) with the renderer, so
 * the two cannot disagree about which slot a unit occupies. A candidate with no slot in the table —
 * a `ChooseSplashCasualty` naming a **staged** unit, which is genuine (the command is battle-scoped
 * and carries no `skirmishIndex`) — draws nothing here; `commandBridge.ts` deliberately keeps that
 * command in the stall-banner table so such a choice always has a way out until milestone C.5 makes
 * the staging tiles pickable.
 */
import { useMemo, useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { useCombatStore } from '../../state/combatStore'
import { isSpectator, sideOfUnit, supportersBySide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { DROP_HIGHLIGHT_COLOR } from '../../scene/sceneConstants'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// candidate read below — exactly `CombatSkirmishClickTargets.tsx`'s own pairing.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatChoiceCandidates, submitCombatChoice } from '../../live/liveGestures'
import type { CombatSide, CombatSlot, CombatSlotTable, CombatState } from './combatTypes'

export interface CombatChoiceOverlayProps {
  table: CombatSlotTable
}

/** The provisional-cue band this feature already agrees on (see this file's header table). */
const CANDIDATE_RING_OPACITY = 0.55
/** `CombatSlotHighlights.tsx`'s `HOVER_RING_OPACITY`, matched exactly. */
const HOVER_RING_OPACITY = 0.85
/** Same cream as `CombatSlotHighlights.tsx`'s `CANDIDATE_OUTLINE_COLOR` / `CombatCardSlots.tsx`'s
 *  `EmptyCardOutline` — the scene's established "here is a candidate" colour. */
const CANDIDATE_RING_COLOR = '#f4f1ea'
/** Multiples of the slot's own `half[0]`, never an absolute size, so a `combatSceneLayout.ts`
 *  retune resizes these automatically — `CombatSlotHighlights.tsx`'s `HOVER_RING_*_FACTOR` shape. */
const RING_INNER_FACTOR = 1.3
const RING_OUTER_FACTOR = 1.7
/** Lifts, in the same sub-millimetre band the rest of the scene uses to avoid z-fighting
 *  (`CANDIDATE_OUTLINE_LIFT` 0.01, `HOVER_RING_LIFT` 0.012). The click plane sits above both so the
 *  nearest-hit ordering against `CombatSkirmishClickTargets`' `y = 0` plane is explicit, not luck. */
const CANDIDATE_RING_LIFT = 0.014
const HOVER_RING_LIFT = 0.016
const CLICK_TARGET_LIFT = 0.02

const SIDES: readonly CombatSide[] = ['viewer', 'opponent']

function slotKey(row: number, side: CombatSide, kind: string, index: number): string {
  return `${row}|${side}|${kind}|${index}`
}

/**
 * Every placed unit's `CombatSlot`, by `CombatUnit.id` — the same `(row, side, kind, index)`
 * addressing `CombatUnitSlots.tsx` renders at, sharing the same two `state/combatModel.ts`
 * primitives so the two can never disagree (see this file's header).
 *
 * Allocates and calls the allocating/throwing `supportersBySide`/`sideOfUnit`; call from a
 * `useMemo`, never from a zustand selector (**H3** — iteration 7's blank-page defect). A dangling
 * or malformed id degrades that one unit rather than blanking the overlay, exactly as
 * `placedUnits` does one file over.
 */
function unitSlotByUnitId(state: CombatState, table: CombatSlotTable): Map<string, CombatSlot> {
  const slotsByKey = new Map<string, CombatSlot>()
  for (const slot of table.slots) {
    slotsByKey.set(slotKey(slot.row, slot.side, slot.kind, slot.index), slot)
  }

  const byUnit = new Map<string, CombatSlot>()
  for (let row = 0; row < table.rowCount; row++) {
    const skirmish = state.skirmishes[row]
    if (!skirmish) continue
    for (const unitId of [skirmish.attackerUnit, skirmish.defenderUnit]) {
      if (unitId === null) continue // not yet paired on this side (doc 09 §3.2)
      if (!state.units[unitId]) continue // dangling id — skip this one unit, never crash the scene
      let side: CombatSide
      try {
        side = sideOfUnit(state, unitId)
      } catch {
        continue // owner is neither attacker nor defender — malformed store data
      }
      const slot = slotsByKey.get(slotKey(row, side, 'frontline', 0))
      if (slot) byUnit.set(unitId, slot)
    }
    let bySide: Record<CombatSide, { id: string }[]>
    try {
      bySide = supportersBySide(state, row)
    } catch {
      // `supportersBySide` THROWS on a dangling supporter id or an owner who is neither battle side
      // (`state/combatModel.ts`'s own header). Caught per ROW so one malformed row costs that row's
      // support highlights rather than blanking the whole overlay — the same degrade-don't-crash
      // philosophy `CombatUnitSlots.tsx`'s per-unit `sideOfUnit` catch applies (H12).
      continue
    }
    for (const side of SIDES) {
      bySide[side].forEach((unit, index) => {
        const slot = slotsByKey.get(slotKey(row, side, 'support', index))
        if (slot) byUnit.set(unit.id, slot)
      })
    }
  }
  return byUnit
}

/** A flat ring on the ground at a slot — the one shared primitive for both cues, differing only in
 *  colour, opacity and lift. Sized off the slot's own `half`, never a literal. */
function ChoiceRing({
  slot,
  color,
  opacity,
  lift,
}: {
  slot: CombatSlot
  color: string
  opacity: number
  lift: number
}) {
  return (
    <mesh
      position={[slot.position[0], slot.position[1] + lift, slot.position[2]]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[slot.half[0] * RING_INNER_FACTOR, slot.half[0] * RING_OUTER_FACTOR, 32]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

export function CombatChoiceOverlay({ table }: CombatChoiceOverlayProps) {
  // Whole-store subscription — the same H3 reasoning `CombatUnitSlots`/`CombatSkirmishClickTargets`
  // already state: this component must react to ANY battle change (a reseed that destroys a unit,
  // a row resolving) and every field read below is a plain read, never a per-`getSnapshot`
  // allocation. The one allocation, `unitSlotByUnitId`, sits inside a `useMemo`.
  const combat = useCombatStore()
  const players = useGameStore((s) => s.players)
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to, and it is what changes the answer below.
  useLiveLegalSeq()
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null)

  const slotByUnitId = useMemo(() => unitSlotByUnitId(combat, table), [combat, table])

  const colorIndexByPlayerId = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  // Mock mode renders nothing at all (this file's header: a branch, never a replacement), and a
  // spectator may watch but never act — `isSpectator` is `state/combatModel.ts`'s single predicate
  // for that, NOT `canAct`, which would hide the chooser from the very seat that owes it. Read
  // plainly per render, exactly as `CombatSkirmishClickTargets` reads its own gate.
  const candidateIds = live && !isSpectator(combat) ? combatChoiceCandidates() : null

  // Only the candidates this overlay can actually place. A candidate with no slot — a battle-scoped
  // `ChooseSplashCasualty` naming a STAGED unit — draws nothing here rather than at a guessed
  // position; the stall banner is that case's way out (see this file's header).
  const targets: { unitId: string; slot: CombatSlot }[] = []
  if (candidateIds) {
    for (const unitId of candidateIds) {
      const slot = slotByUnitId.get(unitId)
      if (slot) targets.push({ unitId, slot })
    }
  }

  if (targets.length === 0) return null

  const viewerColorIndex = colorIndexByPlayerId.get(combat.viewer)
  const accentColor =
    viewerColorIndex !== undefined ? playerColor(viewerColorIndex) : DROP_HIGHLIGHT_COLOR

  return (
    <>
      {targets.map(({ unitId, slot }) => (
        <group key={unitId}>
          <ChoiceRing
            slot={slot}
            color={CANDIDATE_RING_COLOR}
            opacity={CANDIDATE_RING_OPACITY}
            lift={CANDIDATE_RING_LIFT}
          />
          {hoveredUnitId === unitId && (
            <ChoiceRing
              slot={slot}
              color={accentColor}
              opacity={HOVER_RING_OPACITY}
              lift={HOVER_RING_LIFT}
            />
          )}
          <mesh
            position={[slot.position[0], slot.position[1] + CLICK_TARGET_LIFT, slot.position[2]]}
            rotation={[-Math.PI / 2, 0, 0]}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation()
              setHoveredUnitId(unitId)
            }}
            onPointerOut={() => setHoveredUnitId((current) => (current === unitId ? null : current))}
            // H-N1: stop BOTH, so one click can never also resolve the row underneath.
            onPointerDown={(e: ThreeEvent<PointerEvent>) => e.stopPropagation()}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation()
              // Submit only. No `combatStore` action runs, nothing is written optimistically, there
              // is nothing to roll back — the reseed is the only writer (README E2).
              submitCombatChoice(unitId)
            }}
          >
            <planeGeometry args={[slot.half[0] * 2, slot.half[1] * 2]} />
            {/* Invisible but pickable — `transparent`, `opacity: 0`, and NO `alphaTest`. See this
                file's header for why that stays raycast-hittable (doc 08 §5.3's check). */}
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  )
}
