/**
 * CombatSkirmishClickTargets — the resolve gesture (doc 09 §3.5, doc 10 §2.1's F.5; live-wired by
 * Iteration 9's **B.8**, `docs/agents/tasks/iteration9/02-milestones.md`). The fourth child of
 * `<CombatSkirmishRows>` (W2.0's composition point; this file never edits that one).
 *
 * One invisible ground-plane hit mesh per row, spanning the row's OWN footprint — the bounding box
 * of every slot `table.slots` reports for that row (front line, every support column, both card
 * columns, both sides), never a literal — rendered **only** when
 * `step === 'RESOLVE_SKIRMISHES' && canAct(state, actingSide(state))`. Clicking a target either
 * mutates the mock store directly (F.2) or submits `ResolveSkirmish` to the server (B.8) — see
 * "The live/mock split" below for which, and why the two must disagree about what "clickable" means.
 *
 * ## The §3.5 boundary — read doc 09 §3.5 before touching this file
 *
 * "Resolve" here means exactly one thing: the attacker clicks an unresolved row and the row is
 * marked resolved — locally in mock mode (`resolveSkirmish(row)`, F.2: appends to `resolvedRows`,
 * flips `faceUp` on both card placements), or on the server in live mode (`ResolveSkirmish`,
 * B.8 — the reseed is what actually marks it resolved; see the live section below). **This file does
 * NOT**, and must never grow to: roll dice, compare card values, decide a winner, destroy a unit,
 * animate a reveal, show a splash/outcome banner, trigger a retreat, or construct a command. If a
 * future change to this file adds any of the above, it has left F.5/B.8's scope — doc 09 §3.5 and
 * doc 10 §2.1 both say so, twice, on purpose.
 *
 * ## The live/mock split (Iteration 9, **B.8**, doc 01 §C.5, doc 02 §4.1)
 *
 * Mock mode is byte-identical to before this milestone: a row is clickable iff it is not yet in
 * `combat.resolvedRows`, and a click calls `resolveSkirmish(row)` — the local store IS the truth.
 *
 * Live mode calls **no `combatStore` action** and mutates nothing (README E2, doc 02 §4.4 rule 1):
 * a click submits `live/liveGestures.ts`'s `submitCombatResolveSkirmish(row)`, and whether a row is
 * clickable at all comes from that same file's `combatAcceptsResolveSkirmish(row)` — a plain
 * presence check over the server-offered `legal` array (`commandBridge.ts`'s `matchResolveSkirmish`)
 * — **never** from this component's own `combat.resolvedRows` reasoning. The server decides both
 * "is this row resolved" and "is a resolution currently allowed", and this file asks it both
 * questions through the one function rather than answering either itself.
 *
 * **Two engine facts this split rests on, both re-verified directly against `rulesEngine` HEAD
 * while writing this section (not assumed from the plan doc):**
 *
 * 1. **A pending resolution decision blocks EVERY row, not just the one being resolved.**
 *    `LegalCommandGenerator.legalResolveSkirmishes` (`LegalCommandGenerator.java:1470-1486`) returns
 *    `List.of()` outright — before even iterating `BattleQuery.unresolvedSkirmishIndices` — whenever
 *    `frame.resolvingSkirmish().isPresent()`. So while a decision is pending (a Cancel-replacement
 *    or a target choice), `legal` carries **no** `ResolveSkirmish` at all, for any row, and every
 *    target in this file's list disappears at once — not silently: `CombatCommands.tsx` (B.7)
 *    renders `pendingDecision`'s console-fallback message at the same moment, so the empty target
 *    list reads as "a decision is pending", not as "nothing happened" or "you can't play". This
 *    file's own job is only to make sure it does not ALSO leave a stale, unresponsive mesh behind —
 *    which the presence check already guarantees, since an absent candidate never gets a target.
 *    `BattleDecider.decideResolveSkirmish` (`:1188-1190`) enforces the identical rule on the decide
 *    side (`Rejection.SkirmishResolutionPending`), so a target that slipped through some race would
 *    be refused there too, never silently accepted.
 * 2. **An already-resolved row is excluded the same way, structurally, not by a special case.**
 *    `legalResolveSkirmishes` only ever builds a candidate for `index in
 *    BattleQuery.unresolvedSkirmishIndices(frame)` — a resolved row's index is never offered, so
 *    `combatAcceptsResolveSkirmish` returns `false` for it with no separate `resolvedRows` check
 *    needed. This is *why* the live branch does not consult `combat.resolvedRows` at all: the
 *    server's own `legal` array already encodes both "resolved" and "pending" as absence, and
 *    re-deriving either client-side would be a second copy of a fact `legal` already states.
 *
 * **Row indices agree with the server's, unpadded, for every real row.** `projectBattle.ts`'s own
 * header states `skirmishes` is padded only by APPENDING empty rows past `frame.skirmishes.length`
 * ("real rows are never truncated"), so for every row this component can actually resolve (one that
 * still has a target), the viewport row index IS the wire `skirmishIndex` `matchResolveSkirmish`
 * filters on — no translation, and no `combatFrontLineRowOf`-style lookup is needed here the way
 * `CombatDragContext.tsx`'s `UnpairSkirmish` release needs one for a front-line drag (that command
 * has no natural row source of its own; `ResolveSkirmish`'s click always does).
 *
 * ⚠⚠ **A terminal-latch risk this file cannot fix, observed while wiring it (for iteration 10):**
 * `Decider.runAutoTransitions` folds `fireAutoTransition` to a fixed point INSIDE one command's
 * response (`Decider.java:116-130`) — `RESOLVE_SKIRMISHES` → `RESOLVE_SPLASH_DAMAGE` (once every row
 * is resolved, `BattleDecider.java:507`) → `RESOLVE_RETREATS` (once splash resolves, `:510`) → battle
 * concluded (once no retreat is pending, `:513`, `decideRetreat`'s own tail calls `concludeBattle`
 * directly, `:2430`) can all fire in the SAME response that resolves the last skirmish, with no view
 * emitted in between. A click on the last unresolved row can therefore make the very next reseed
 * carry a view with **no open `BattleFrame` at all** — `useCombatLifecycle` (`liveReact.ts`) closes
 * the viewport on exactly that signal — so the player who clicked can see the viewport vanish
 * without ever having been shown step 8's splash damage or step 9's retreat outcome, regardless of
 * whether either one actually happened. This file cannot fix it: there is nothing wrong with the
 * click, the submit, or the gate above, and no data this component has access to would tell it a
 * multi-step cascade is about to collapse three views into zero. It needs a resolution-display
 * surface that can hold the LAST meaningful frame on screen across a same-response cascade — flagged
 * here, verbatim, for the milestone that owns that (iteration 10).
 *
 * ## Whose turn — never read `awaiting` directly
 *
 * `actingSide`/`canAct` (`state/combatModel.ts`, F.1) are the ONLY gate this file consults.
 * `actingBattleSide` returns `'ATTACKER'` unconditionally for `RESOLVE_SKIRMISHES`
 * (`BattleDecider.java:1186` — the engine's own `decideResolveSkirmish` compares against
 * `frame.attacker()` directly, never `frame.awaiting()`), which is exactly why this file must not
 * take a shortcut and read `state.awaiting` itself: doc 09 §1.2's measurement is that `awaiting` is
 * STALE throughout this step (left over from step 6's last confirm) and names the wrong player more
 * often than not. `CombatSkirmishClickTargets.test.tsx`'s "stale awaiting" case sets `awaiting` to the
 * side that is NOT acting and asserts the target still renders for the attacker — the milestone's own
 * live negative control for this trap.
 *
 * ## Materials, opacity, and doc 08 §5.3's check
 *
 * One `meshBasicMaterial` per target: `transparent: true`, `opacity: 0`, **no `alphaTest`**. Doc 08
 * §5.3's measured trap is `transparent` combined with a HARD `alphaTest` — that combination discards
 * every fragment once the (opacity-multiplied) alpha drops below the threshold, which is what made a
 * marker fully invisible in Iteration 7 rather than merely faint. This file avoids the trap by never
 * setting `alphaTest` at all: `Mesh.raycast()` (the method R3F's own event system calls) does not
 * consult `opacity`/`transparent`/`alphaTest` in the first place — it hit-tests the GEOMETRY against
 * the ray, gated only by `object.visible` (left at its default `true` here) and `material.side`. So
 * an `opacity: 0` plane is exactly as pickable as an opaque one; nothing here is a placeholder for a
 * missing hover affordance — the row deliberately renders NO visible cue for its own click target
 * (doc 10 §2.1 never asks for one, and doc 09 §3.5's "the row dims" cue belongs to the CARD placements
 * `resolveSkirmish` already flips `faceUp` on, not to a highlight this file would own). Had a visible
 * affordance been wanted, this feature's established provisional-cue band is `0.55`
 * (`PENDING_OPACITY`/`CARRIED_PLANET_OPACITY`/`EMPTY_CARD_OUTLINE_OPACITY`/`CANDIDATE_OUTLINE_OPACITY`
 * all agree) — noted here so a future visual pass reaches for that number rather than inventing one.
 *
 * ## No `@react-three/fiber` hook of its own
 *
 * Like `CombatCardSlots.tsx`/`CombatSlotHighlights.tsx`/`CombatBackdrop.tsx`, this file calls no R3F
 * hook — only plain React/zustand hooks (`useCombatStore`, and, since B.8, `useIsLiveMode`/
 * `useLiveLegalSeq`) — so it mounts identically under a real `<Canvas>` or under plain `react-dom`
 * (`CombatSkirmishClickTargets.test.tsx` uses the latter, the same `createRoot`/`dispatchEvent`
 * idiom `CombatCardSlots.test.tsx` already established for `onClick`).
 */
import type { ThreeEvent } from '@react-three/fiber'
import { useCombatStore } from '../../state/combatStore'
import { actingSide, canAct } from '../../state/combatModel'
// [Iteration 9, B.8] `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`).
// `useIsLiveMode`/`useLiveLegalSeq` are reactive subscriptions (`liveReact.ts`); `liveGestures.ts`'s
// two functions are plain, synchronous `getState()` reads/submits — see this file's header for the
// full split.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatAcceptsResolveSkirmish, submitCombatResolveSkirmish } from '../../live/liveGestures'
import type { CombatSlotTable } from './combatTypes'

export interface CombatSkirmishClickTargetsProps {
  table: CombatSlotTable
}

/** One row's clickable footprint — the bounding box of every slot `table.slots` reports for that
 *  row, on the ground plane. */
interface RowTarget {
  row: number
  position: [number, number, number]
  half: [number, number]
}

/**
 * The bounding box of every slot in `table.slots` whose `row === row` — front line, every support
 * column, both card columns, both sides — expanded by each slot's own `half`. `null` for a row with
 * no slots (never reachable for `row < table.rowCount`, `combatSlots()`'s own contract, but this
 * stays total rather than assuming it).
 *
 * Never a literal: the footprint is exactly what the real slot table reports, so a geometry retune
 * anywhere in `combatSceneLayout.ts` (frozen this wave, H7, but read freely) resizes the row's click
 * target automatically and a click target can never sit where a row isn't.
 */
function rowFootprint(table: CombatSlotTable, row: number): RowTarget | null {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let found = false
  for (const slot of table.slots) {
    if (slot.row !== row) continue
    found = true
    const [x, , z] = slot.position
    const [hx, hz] = slot.half
    minX = Math.min(minX, x - hx)
    maxX = Math.max(maxX, x + hx)
    minZ = Math.min(minZ, z - hz)
    maxZ = Math.max(maxZ, z + hz)
  }
  if (!found) return null
  return {
    row,
    position: [(minX + maxX) / 2, 0, (minZ + maxZ) / 2],
    half: [(maxX - minX) / 2, (maxZ - minZ) / 2],
  }
}

export function CombatSkirmishClickTargets({ table }: CombatSkirmishClickTargetsProps) {
  // Whole-store subscription — same H3 reasoning `CombatUnitSlots`/`CombatCardSlots` already state:
  // this component reacts to ANY battle change (a resolve, a phase confirm) and `resolvedRows`/`step`
  // are plain field reads, never a per-`getSnapshot` allocation.
  const combat = useCombatStore()
  const resolveSkirmish = useCombatStore((s) => s.resolveSkirmish)

  // [Iteration 9, B.8] `live` picks the branch. `useLiveLegalSeq()` (subscribed, not memoized away)
  // is the re-render trigger for `combatAcceptsResolveSkirmish`'s answer below, read fresh off
  // `useLiveStore.getState()` on every render — `liveWiring.ts`'s `setLegal` runs on its own
  // refetch, independent of the `wireView`/`openCombat` reseed `combat` reacts to (same reasoning
  // `useOrderStackClickable`/`useBuildableNow` already state for their own `useLiveLegalSeq()` read).
  // Deliberately NOT threaded through a `useMemo` dependency array: this component's own row loop is
  // cheap (bounded by `table.rowCount`, each `rowFootprint` a linear scan of `table.slots`), so it is
  // computed plainly below, once per render, rather than adding a second re-render-trigger mechanism
  // on top of the subscription that already causes the render.
  const live = useIsLiveMode()
  useLiveLegalSeq()

  // The ONE gate this file consults — never `state.awaiting` directly (see this file's header).
  const acting = actingSide(combat)
  const showTargets =
    combat.step === 'RESOLVE_SKIRMISHES' && acting !== null && canAct(combat, acting)

  const targets: RowTarget[] = []
  if (showTargets) {
    for (let row = 0; row < table.rowCount; row++) {
      // [Iteration 9, B.8] Live: the SERVER decides — a presence check over `legal`, which already
      // excludes a resolved row (never in `unresolvedSkirmishIndices`) and every row while a
      // decision is pending (`resolvingSkirmish().isPresent()` blocks the whole set) — see this
      // file's header for both engine citations. `combat.resolvedRows` is deliberately NOT consulted
      // here even though it exists on the projected state; asking `legal` is the whole point.
      // Mock: byte-identical to before this milestone — the local `resolvedRows` gate, F.5's own.
      const clickable = live ? combatAcceptsResolveSkirmish(row) : !combat.resolvedRows.includes(row)
      if (!clickable) continue
      const fp = rowFootprint(table, row)
      if (fp) targets.push(fp)
    }
  }

  if (!showTargets) return null

  return (
    <>
      {targets.map(({ row, position, half }) => (
        <mesh
          key={row}
          position={position}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation()
            // [Iteration 9, B.8] Live: submit only — no `combatStore` action runs, no optimistic
            // write, nothing to roll back (README E2, doc 02 §4.4 rule 1). The reseed marks the row
            // resolved, if the server agrees. Mock: unchanged, the local mutation.
            if (live) {
              submitCombatResolveSkirmish(row)
            } else {
              resolveSkirmish(row)
            }
          }}
        >
          <planeGeometry args={[half[0] * 2, half[1] * 2]} />
          {/* Invisible but pickable — see this file's header for why `opacity: 0` with no
              `alphaTest` stays raycast-hittable (doc 08 §5.3's check). */}
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}
