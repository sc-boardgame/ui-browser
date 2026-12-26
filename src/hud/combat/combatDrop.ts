/**
 * combatDrop — PURE: which slots are candidates, and what a release does (doc 09 §3.3's gate table;
 * doc 10 F.4).
 *
 * Implemented by milestone **D.2** (part one) and rewritten for the phased flow by **F.4** (wave 2).
 * F.4 owns this file and `combatDrop.test.ts` beside it this wave; no other milestone edits either.
 *
 * ## What changed this wave
 *
 * Part one had exactly one gesture (drag a unit onto a prospective support slot) and no phases.
 * Wave 2's item 1 adds a phase machine (`state/combatModel.ts`, F.1) that gates *which* gesture is
 * offered at all, so both exported functions now take the `CombatState` as an extra parameter and
 * consult F.1's ported predicates rather than re-deriving anything:
 *
 *  - `candidateSlotsFor` gains a **third parameter**, `state: CombatState` (doc 10 F.4's own words).
 *    Its body is doc 09 §3.3's gate table, filtered through `canDropUnitOn`/`actingSide`/`canAct` —
 *    this file never re-derives F.1's gate table, it consumes it.
 *  - `resolveCombatRelease` also gains a `state: CombatState` parameter (not named explicitly by doc
 *    10, but required by the table below: distinguishing a `ESTABLISH_SKIRMISHES` miss from an
 *    `ASSIGN_SUPPORT` one needs the phase, and a release only ever has a `slot | null`, never the
 *    state, otherwise). K.1 (`CombatDragContext.tsx`) and K.3 (`CombatDragGhost.tsx`,
 *    `CombatSlotHighlights.tsx`) are the three call sites; both changes are additive parameters, so
 *    K.1/K.3 add one argument each rather than restructure anything.
 *
 * ⚠ **This intentionally breaks `CombatDragContext.tsx`'s, `CombatDragGhost.tsx`'s and
 * `CombatSlotHighlights.tsx`'s calls to both functions until K.1 (wave 4) and K.3 (wave 5) land** —
 * doc 10 §4.2's own cross-milestone-hazards table names exactly this for `candidateSlotsFor` ("F.4
 * lands it; K.1/K.3 consume it") and the same reasoning applies to `resolveCombatRelease`. Those
 * three files are not owned by F.4 and are not touched here; `npx tsc` will show 2-arg-call errors in
 * them until their owning milestones land. That is the documented shape of this wave's dependency
 * graph, not a defect in this commit.
 *
 * ## No legality, only layout (README D4, amended in wave 2 — doc 09 §4.2)
 *
 * Still true: no client-side rulebook decides whether a *particular* drop is allowed (a third
 * supporter in one row still works; any attacker unit may pair against any defender unit). What is
 * new is that **the phase decides which gesture is offered at all** — during `PLACE_COMBAT_CARDS`
 * there are no unit-drag candidates, because the step is not about units. That is a layout property
 * ("what the surface offers"), not a verdict on whether a particular drop is legal, and it is why
 * `candidateSlotsFor` reads `state.step` — see doc 09 §4.2 for the full argument.
 *
 * ## The front-line drag-origin type gap (doc 10 §2.1's CORRECTION, G.1) — closed WITHOUT a type
 * ## change or an edit to `CombatUnitSlots.tsx`
 *
 * `CombatUnitDragPayload.from` has no `{ kind: 'frontline' }` variant (`combatTypes.ts` is frozen
 * this wave outside a documented amendment), so `CombatUnitSlots.tsx` (G.1, not owned here) stopgaps
 * a front-line-origin drag as `{ kind: 'staging' }` — indistinguishable, at the type level, from a
 * genuine staging-origin drag. G.1's own CORRECTION says "full correctness lands with F.4."
 *
 * **Decision: no `combatTypes.ts` change, no `CombatUnitSlots.tsx` edit needed.** The fix is to branch
 * the MISS resolution on **`state.step`**, not on `payload.from.kind`. During `ESTABLISH_SKIRMISHES`,
 * a `combatUnit` miss ALWAYS resolves to `{ kind: 'unpair', unitId }`, regardless of `from`.
 * `combatStore.unpairSkirmish` is a referentially-unchanged no-op for a unit that is not currently
 * paired (`fromRow === -1`) — exactly the genuine-staging-origin case — and moves a genuinely-paired
 * front-line unit back to its own staging panel otherwise — exactly doc 09 §3.3's stated
 * `ESTABLISH_SKIRMISHES` row ("a placed front-line unit, back to its own staging panel
 * (`UnpairSkirmish`)"). The store's own idempotency absorbs the type-level ambiguity, so there is
 * nothing for a `{ kind: 'frontline' }` variant to add. If `combatTypes.ts` is ever widened for other
 * reasons, this file does not need the new arm.
 *
 * A HIT never needed the distinction either: `combatStore.pairSkirmish` re-derives the unit's current
 * position from `state` itself (staging vs. another row), so dropping a placed front-line unit onto
 * another empty front-line slot moves it correctly regardless of what `from` said.
 *
 * `nearestSlot` and `COMBAT_SNAP_RADIUS` deliberately live in `combatSceneLayout.ts` beside the
 * table they search, not here: one module owns the geometry (doc 04 §7). This file imports that
 * module's geometry constants/helpers rather than re-deriving them, for the same reason.
 *
 * ## Iteration 9, milestone **B.1** — the gate becomes a parameter (doc 01 §C.3)
 *
 * `canDropUnitOn` (`state/combatModel.ts`) was, until now, imported and called directly by
 * `candidateSlotsFor` — a client-side gate hard-wired into an otherwise pure layout function. In
 * live mode the SERVER owns legality (`legal`), so this file must not decide it. `candidateSlotsFor`
 * now takes a fourth parameter, `gate: CombatDropGate` (`(unitId, slot) => boolean`), and calls
 * `gate(...)` everywhere it used to call `canDropUnitOn(state, ...)` directly. `resolveCombatRelease`
 * is untouched — it never called `canDropUnitOn` itself.
 *
 * This is a pure extraction, not a behaviour change: the precedent is `src/live/sceneDrop.ts` being
 * pulled out of `src/live/buildDrop.ts` with `buildDrop.test.ts` passing unmodified (that file's own
 * header). Here the analogous proof is `combatDrop.test.ts` passing with every case unmodified except
 * for one added argument — `(u, s) => canDropUnitOn(state, u, s)`, mock mode's gate, byte-identical
 * to the old hard-wired call. Live mode will pass a `legal`-backed predicate instead (B.2/B.3,
 * `liveGestures.ts`'s `combatAcceptsUnitDrop`) — see `CombatDropGate`'s own doc comment below.
 *
 * The three call sites (`CombatDragContext.tsx`, `CombatDragGhost.tsx`, `CombatSlotHighlights.tsx`)
 * each gained the same one-line argument, passing mock mode's gate — B.2/B.3 replace that argument
 * with the live gate; this milestone does not restructure any of the three call sites otherwise.
 *
 * ## CORRECTION (iteration 8, the RESOLVE_SKIRMISHES card-placement stall) — the card branch was
 * ## hard-gated on `step === 'PLACE_COMBAT_CARDS'` and needed a second admitting context
 *
 * Re-verified directly against `rulesEngine` HEAD before writing anything below (the same discipline
 * `commandBridge.ts`'s battle section documents for its own matchers): `PlaceStandardCard`/
 * `PlaceReinforcementCard` are legal in **two** contexts, not one —
 * `BattleDecider.currentCardPlacementContext` (`BattleDecider.java:2661-2697`) admits the ordinary
 * `PLACE_COMBAT_CARDS`-step path (`:2669-2677`) **and** a `RESOLVE_SKIRMISHES` Cancel-replacement
 * (Hallucination) path (`:2680-2690`, entered whenever `frame.resolvingSkirmish().isPresent()` and
 * the acting side is in `pending.awaitingCancelReplacement()`). This file's card branch only ever
 * knew the first: `candidateSlotsFor` returned `[]` for a `combatCard` payload at any step but
 * `PLACE_COMBAT_CARDS`, so a Cancel-replacement never got a candidate slot — no highlight, and
 * `nearestSlot` never finding one meant `resolveCombatRelease` always resolved the drop as a miss.
 * The command was ALSO classified viewport-driven in the stall allowlist (`undrivenBattleCommands`,
 * not this file), so there was no console banner either — a genuinely silent stall.
 *
 * `commandBridge.ts`'s own header (battle section, fact 1) already recorded the same engine finding
 * and drew the right conclusion for the SUBMIT side: `matchPlaceCombatCard` is keyed only on
 * `(skirmishIndex, card)`, never on `step`, so it selects correctly in both contexts without change.
 * `resolveCombatRelease` (below) already agreed — its card branch resolves `{kind: 'placeCard', ...}`
 * off `slot` alone, never consulting `state.step`. The ONLY broken link was `candidateSlotsFor`
 * deciding, on geometry alone, that no such slot could ever exist outside `PLACE_COMBAT_CARDS`.
 *
 * **The fix is `combatCardPlacementSide` below, not "widen the gate to any step."** Widening to "any
 * step" would be this file re-deriving legality in the wrong direction — inventing an affordance in
 * a step (say, `ESTABLISH_SKIRMISHES`) the server never offers it in. The two admitted contexts are
 * exactly BattleDecider's own two, no more: `PLACE_COMBAT_CARDS` (unchanged, `actingSide`/`canAct`)
 * and `RESOLVE_SKIRMISHES` gated on `state.pending`'s `awaitingCancelReplacement` — a field
 * `live/projection/projectBattle.ts:467` copies straight off the server's own `pending`
 * (`awaitingCancelReplacement: pending.awaitingCancelReplacement`), so reading it in live mode is
 * consulting server truth, not re-deriving a rule — exactly the same relationship this file already
 * has with `state.step` itself, which is equally server-supplied in live mode. `actingSide`/
 * `actingBattleSide` are NOT reused for the second context: `actingBattleSide` hardcodes
 * `'ATTACKER'` for `RESOLVE_SKIRMISHES` (`combatModel.ts:292-293`, porting
 * `BattleDecider.java:1186` — the `ResolveSkirmish` CLICK's own gate), but a Cancel-replacement can
 * be owed by EITHER side (`awaitingCancelReplacement: CombatBattleSide[]`, `combatTypes.ts:294`), so
 * reusing `actingSide` here would silently refuse a real defender-owed replacement. See
 * `combatCardPlacementSide`'s own doc comment for the full argument, including why it is hardcoded
 * to `'viewer'` for the second context and what mock mode does (nothing new — `state.pending` is
 * never set by `combatStore.ts`, so this is dead code there, byte-identical to the old behaviour).
 *
 * This did not need a `gate`-parameter change, and the fix stays entirely inside this file:
 * `resolveCombatRelease`'s card branch and all three call sites (`CombatDragContext.tsx`,
 * `CombatDragGhost.tsx`, `CombatSlotHighlights.tsx`) already thread whatever `candidateSlotsFor`
 * returns through unmodified, and `CombatDragContext.tsx`'s live `placeCard` routing already calls
 * `submitCombatPlaceCard` → `matchPlaceCombatCard`, both already step-blind. The only other file
 * that needed the equivalent fix on the DRAG-SOURCE side is `CombatHands.tsx` (this milestone's other
 * owned file) — see its own header for the parallel correction to `viewerCanPlaceCards`.
 *
 * > **CORRECTION (this task — maintainer requirement: "return a placed combat card to hand, or to
 * > another slot, when not yet confirmed").** `CombatCardDragPayload.from`'s `{ kind: 'slot'; row;
 * > slot }` arm has existed since the skeleton; nothing constructed it before this task, and
 * > `CombatCardSlots.tsx` (this file's sibling, also owned here) is what now does — see that file's
 * > own header for the drag-source wiring and the hover/click-vs-drag separation.
 * >
 * > **1. Off-board → hand.** Already worked: a miss with `payload.from.kind === 'slot'` already
 * > resolved to `returnCard` (below), which `CombatDragContext.tsx` (unowned, unmodified) already
 * > routes to `submitCombatUnplaceCard` → `matchUnplaceCombatCard`. Nothing to change.
 * >
 * > **2. Move to another slot — one command or two?** Re-verified directly against `rulesEngine`
 * > HEAD before writing anything: a placed card is REMOVED FROM HAND the instant it is placed
 * > (`BattleApplier.applyStandardCardPlaced`/`applyReinforcementCardPlaced`,
 * > `BattleApplier.java:148-157,159-168`'s own Javadoc: *"places a standard card in a skirmish and
 * > removes it from hand"*, `withCardRemovedFromHand`), and `decidePlaceStandardCard`/
 * > `decidePlaceReinforcementCard` both refuse outright when the card is not in hand
 * > (`Rejection.CardNotInHand`, `BattleDecider.java:833-835,878-880`) — checked BEFORE the
 * > occupied-slot check (`Rejection.SkirmishAlreadyHasStandardCard`,`:840-843`), which never even
 * > matters here: a card that is currently placed can **never** be the subject of a legal
 * > `PlaceStandardCard`/`PlaceReinforcementCard`, at ANY destination slot, while it remains placed.
 * > The only command `legal` ever offers for it is `UnplaceCombatCard`
 * > (`decideUnplaceCombatCard`, `BattleDecider.java:1092-1118`). **So moving a placed card is
 * > structurally two commands, never one** — and, because the client selects from `legal` and never
 * > constructs (this task's hard rule), it is honestly **two gestures**, not one gesture submitting
 * > two commands: `submitCombatPlaceCard`'s own `matchPlaceCombatCard` (`commandBridge.ts`,
 * > unmodified) cannot find a matching `legal` entry for a still-placed card no matter what row/slot
 * > is aimed at, so a same-gesture "hit a different slot" attempt has nothing to select in live mode
 * > — the first gesture must return the card to hand (miss OR hit-a-different-slot both resolve
 * > through the SAME `placeCard`/`returnCard` machinery below, unchanged), and a second, independent
 * > hand-origin drag (`CombatHands.tsx`, already a drag source) completes the placement once `legal`
 * > genuinely offers it.
 * >
 * > **Decision: `resolveCombatRelease`'s card-HIT branch stays UNCONDITIONAL — `placeCard` for any
 * > hit slot that is not the drag's own origin (see item 3) — regardless of mode or origin.** This is
 * > deliberately NOT rerouted to `returnCard` for a "different slot" hit. Two reasons: (a) mock mode
 * > has no hand-membership rule at all — `combatStore.placeCombatCard` already special-cases a
 * > slot-origin payload (its own doc comment: *"a placed card is re-draggable — from's `{kind:'slot'}`
 * > arm"*) and moves it in ONE update, so mock mode genuinely "moves it" in one gesture, unmodified;
 * > (b) live mode's `submitCombatPlaceCard` already degrades to a silent no-op on zero candidates —
 * > the SAME "zero legal candidates → nothing happens" shape every other gesture in `liveGestures.ts`
 * > already has for a reseed landing mid-drag — so leaving it unconditional costs nothing extra and
 * > invents no new compound gesture; the card simply stays put until the player retries via the
 * > return-then-place pair. Inventing a `returnCard`-on-different-slot special case would be this
 * > file constructing a client-side belief about what live mode "should" do instead of just leaving
 * > the existing, already-correct submit machinery to answer honestly.
 * >
 * > **3. Dropping back on the drag's own origin slot is a genuine no-op** — not a same-value
 * > `placeCard` resubmit (mock's own referential no-op already catches that case, but a live
 * > `submitCombatPlaceCard` would still perform a real, pointless `matchPlaceCombatCard` lookup that,
 * > per point 2 above, can never resolve to anything for an already-placed card anyway — silently
 * > correct, but a wasted round through the submit layer for something that changed nothing). Caught
 * > explicitly below so both modes short-circuit identically, before any `CombatRelease` is even
 * > produced.
 * >
 * > **4. Candidate slots for a slot-origin card.** `candidateSlotsFor`'s card branch (unchanged,
 * > below) already returns every one of the acting side's card slots regardless of `payload.from` —
 * > it never read `from` in the first place. A card lifted from a slot therefore already lands on the
 * > acting side's OTHER card slots (including its own origin slot, which point 3 turns into a no-op
 * > at the release stage rather than being excluded from candidates geometrically). No change needed.
 * >
 * > **5. "When not yet confirmed."** The maintainer's own phrase and this task's own instruction: do
 * > not gate on `state.step` client-side. `decideUnplaceCombatCard` (`BattleDecider.java:1092-1118`)
 * > gates through `currentAwaitedStep(state, ..., PLACE_COMBAT_CARDS, ...)` — **NOT**
 * > `currentCardPlacementContext`, the two-context gate `decidePlaceStandardCard`/
 * > `decidePlaceReinforcementCard` use. So `UnplaceCombatCard` is legal ONLY during the ordinary
 * > step-6 window, NEVER during a `RESOLVE_SKIRMISHES` Cancel-replacement — a real, cited asymmetry
 * > with `combatCardPlacementSide` above (which DOES admit the Cancel-replacement window for a NEW
 * > placement). Live mode's draggability answer therefore comes straight off `legal`'s own
 * > `UnplaceCombatCard` presence — `combatCardUnplaceLegal` below, which selects via the
 * > already-exported, already-tested `matchUnplaceCombatCard` (`live/commandBridge.ts`) rather than
 * > re-implementing `decideUnplaceCombatCard`'s rule. `legal` is threaded in as a plain parameter
 * > (never read from a store here) for the same reason `candidateSlotsFor`'s `gate` parameter is —
 * > this file stays pure; `CombatCardSlots.tsx` is the one call site with a store to read `legal`
 * > from. Mock mode has no `legal` to read at all, so `combatCardUnplaceOpen` below is the
 * > state-based mock-mode answer to the SAME question — deliberately narrower than
 * > `combatCardPlacementSide` for the reason just given.
 * >
 * > **On the `live/commandBridge.ts` import below:** this file has imported nothing from `live/**`
 * > until now. `hud/** → live/**` is the allowed import-boundary edge (`live/importBoundary.test.ts`
 * > forbids only the reverse), and `combatDrop.test.ts` already imports `matchPlaceCombatCard`
 * > read-only from the same module for its own end-to-end pipeline proof — this is the same class of
 * > import (SELECTING from an already-server-verified `legal` array via an already-exported matcher,
 * > never re-deriving a rule), just promoted from a test file into this one because the render site
 * > now needs the same selection, not merely a test proving it is possible.
 */
import { focusSupportPosition } from './combatFocusLayout'
import {
  supportPosition,
  UNIT_SLOT_HALF,
  UNIT_SLOT_HALF_Z,
} from './combatSceneLayout'
import { actingSide, canAct, viewerBattleSide } from '../../state/combatModel'
import type { CombatDragPayload, CombatSide, CombatSlot, CombatSlotTable, CombatState } from './combatTypes'
import type { CardId } from '../../engine/types'
// [This task] Read-only: SELECTS from the server's own `legal` via the already-exported
// `matchUnplaceCombatCard` — never re-derives `decideUnplaceCombatCard`'s rule. See this file's
// header CORRECTION ("on the live/commandBridge.ts import below") for why this is the same class of
// import `combatDrop.test.ts` already makes, and `commandBridge.ts` is owned by a concurrent
// milestone and is never edited here.
//
// ⚠ No `sc-console/core` import here, even for the `Command` type: `live/importBoundary.test.ts`'s
// phase-wide rule forbids `hud/**`/`scene/**` from naming that package directly. `LegalCommands`
// below is DERIVED from `matchUnplaceCombatCard`'s own first parameter type instead — the same
// `readonly Command[]` type, reached without a `sc-console/core` specifier anywhere in this file.
import { matchUnplaceCombatCard } from '../../live/commandBridge'

/** `readonly Command[]` — derived, not imported, so this file never names `sc-console/core`
 *  directly (see the import comment above). */
type LegalCommands = Parameters<typeof matchUnplaceCombatCard>[0]

/**
 * [Iteration 9, milestone **B.1** — doc 01 §C.3] Whether `unitId` may be dropped on `slot` at all.
 * Mock mode passes `(u, s) => canDropUnitOn(state, u, s)` — `state/combatModel.ts`'s gate table,
 * byte-identical to this file's pre-B.1 hard-wired behaviour. Live mode passes a `legal`-backed
 * predicate instead (`src/live/liveGestures.ts`'s `combatAcceptsUnitDrop`, wave B.2/B.3): in live
 * mode the server owns legality, so this file must not import `combatModel.ts` directly — it takes
 * the verdict as a parameter and stays a pure geometry/layout function, exactly as the header above
 * already says of `candidateSlotsFor` as a whole ("no client-side rulebook … only layout").
 */
export type CombatDropGate = (unitId: string, slot: CombatSlot) => boolean

/**
 * What a release resolves to. Still not a legality check (README D4 as amended, doc 09 §4.2) — every
 * kind below is a straight port of doc 09 §3.3's gesture table, never a rules verdict.
 */
export type CombatRelease =
  /** A unit HIT during `ESTABLISH_SKIRMISHES`: pair `unitId` onto `row`'s own-owner front line
   *  (`combatStore.pairSkirmish`). Same-row no-op is `pairSkirmish`'s own job, not this file's — see
   *  the header. */
  | { kind: 'pair'; unitId: string; row: number }
  /** A unit MISS during `ESTABLISH_SKIRMISHES`, unconditionally (`combatStore.unpairSkirmish`) — see
   *  the header's "front-line drag-origin type gap" section for why this does not need `from.kind`. */
  | { kind: 'unpair'; unitId: string }
  /** A unit HIT over a candidate, in any OTHER phase that offers unit candidates (today: only
   *  `ASSIGN_SUPPORT`). If `from.kind === 'support'` the unit leaves its old row in the SAME store
   *  update — never remove-then-add as two. Kept as the pre-wave-2 name (`assign`, not `pair`) since
   *  it still maps to `combatStore.assignSupport`, a different action from `pairSkirmish`. */
  | { kind: 'assign'; unitId: string; row: number }
  /** A unit MISS outside `ESTABLISH_SKIRMISHES`, having started from a support slot → back to the
   *  staging area (`combatStore.unassignSupport`). */
  | { kind: 'unassign'; unitId: string }
  /** A card HIT during `PLACE_COMBAT_CARDS`: place `cardId` into `row`'s acting-side `slot`
   *  (`combatStore.placeCombatCard`). */
  | { kind: 'placeCard'; cardId: CardId; row: number; slot: 'standard' | 'reinforcement' }
  /** A card MISS having started from an already-placed slot → back to the acting side's hand
   *  (`combatStore.unplaceCombatCard`). A card dragged from the HAND that misses has nowhere to
   *  "return" from (it never left the hand) — that case resolves to `none` below. */
  | { kind: 'returnCard'; row: number; slot: 'standard' | 'reinforcement' }
  /** Released anywhere else. **Silent, no toast**: a miss here means "you released over empty
   *  ground", which is not information — the candidate outlines already showed where the drops were
   *  (doc 04 §6's original reasoning, unchanged). Also the result of re-dropping onto the row/slot a
   *  unit or card is already in — a **no-op**, not a remove-and-re-add (that de-duplication is each
   *  store action's own job, not this file's — see the header). */
  | { kind: 'none' }

/** One prospective `support` slot for `row`, on `side` — the position ONE PAST whatever `side`
 *  already has there, read off the real table (never re-derived from a separate count). Not part of
 *  `table.slots` itself (only OCCUPIED support positions are, doc 03 §3) — this is speculative, the
 *  same shape D.2 originally built for the viewer-only case, generalised to whichever side is
 *  currently acting. */
function prospectiveSupportSlot(table: CombatSlotTable, row: number, side: CombatSlot['side']): CombatSlot {
  const existing = table.slots.filter(
    (s) => s.row === row && s.side === side && s.kind === 'support',
  ).length
  return {
    id: `sk${row}-${side}-support-${existing}`,
    row,
    side,
    kind: 'support',
    index: existing,
    position: table.focus
      ? focusSupportPosition(side, existing + 1, existing)
      : supportPosition(table, row, side, existing, existing),
    // Anisotropic, matching `combatSlots`' own `unitHalf` exactly (`combatSceneLayout.ts`'s THIRD
    // PASS) — a prospective slot's outline must have the same shape as the real one it previews, or
    // the candidate outline and the unit that lands in it visibly disagree.
    half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z],
  }
}

/**
 * Which screen side, if any, may drop a card onto a card slot RIGHT NOW — the card payload's
 * analogue of the unit payload's `gate`, and `candidateSlotsFor`'s/`CombatHands.tsx`'s shared answer
 * to "is card placement open at all" (see this file's header CORRECTION for the full defect this
 * closes). Two contexts admit a card drop, straight off `BattleDecider.currentCardPlacementContext`
 * (`BattleDecider.java:2661-2697`):
 *
 *  - **`PLACE_COMBAT_CARDS`** (`:2669-2677`): the ordinary path, unchanged from before this
 *    CORRECTION — `actingSide`/`canAct`, exactly as every other step-scoped gate in this file already
 *    uses them.
 *  - **`RESOLVE_SKIRMISHES`** (`:2680-2690`), a Cancel-replacement (Hallucination) window: NOT
 *    `actingSide`, which is wrong for this question — `actingBattleSide` returns `null` while a
 *    `SkirmishResolution` is pending for this step (`combatModel.ts:292-293`, since the engine refuses
 *    the attacker's row-click when one is pending), while a Cancel-replacement can be owed by EITHER side
 *    (`CombatPendingSkirmishResolution.awaitingCancelReplacement: CombatBattleSide[]`,
 *    `combatTypes.ts:294`). This branch reads `state.pending` directly instead, and — because
 *    `live/projection/projectBattle.ts:467` copies `awaitingCancelReplacement` straight off the
 *    server's own `pending` — that is server truth, not a client-derived guess, the same relationship
 *    this file already has with `state.step` in live mode. Hardcoded to `'viewer'` (never
 *    `'opponent'`): `CombatHands.tsx`'s own maintainer-mandated correction deleted the opponent hand
 *    as a drag source outright, in any mode or phase, so an opponent-owed replacement — real as it
 *    may be — has no UI gesture on this screen to answer to. A spectator (`viewerBattleSide(state)
 *    === null`) gets `null`, exactly like `canAct` refuses one for the ordinary path.
 *
 * **Mock mode.** `state.pending` is never assigned anywhere in `combatStore.ts` — verified directly,
 * there is no reference to `pending` in that file — so for the mock/`EXAMPLE_BATTLE` prototype this
 * function's `RESOLVE_SKIRMISHES` arm is unreachable in practice and always answers `null`, byte-for-
 * byte the same as the pre-CORRECTION hard `step !== 'PLACE_COMBAT_CARDS'` gate. Mock mode is a
 * branch here, not a replacement: nothing about real mock play changes. Only live mode, where
 * `projectBattle` populates `pending` for real, newly benefits.
 */
export function combatCardPlacementSide(state: CombatState): CombatSide | null {
  if (state.step === 'PLACE_COMBAT_CARDS') {
    const acting = actingSide(state)
    return acting !== null && canAct(state, acting) ? acting : null
  }
  if (state.step === 'RESOLVE_SKIRMISHES') {
    const viewerSide = viewerBattleSide(state)
    if (viewerSide === null) return null // spectator — never a drag source, either context
    const pending = state.pending
    if (!pending || pending['@kind'] !== 'SkirmishResolution') return null
    return pending.awaitingCancelReplacement.includes(viewerSide) ? 'viewer' : null
  }
  return null
}

/**
 * [This task] Mock mode's own-state answer to "is the ordinary step-6 window open for the viewer to
 * drag a placed card OUT of a slot right now" — the coarse, turn/step half of draggability.
 * `CombatCardSlots.tsx` combines this with the SLOT-specific half it already has in hand at the
 * render site (does this exact slot hold the viewer's own, non-deck-drawn card).
 *
 * ⚠⚠ **Deliberately NARROWER than `combatCardPlacementSide` above — see this file's header
 * CORRECTION, point 5.** `decideUnplaceCombatCard` (`BattleDecider.java:1092-1118`) gates through
 * `currentAwaitedStep(state, ..., PLACE_COMBAT_CARDS, ...)` alone, never
 * `currentCardPlacementContext` — so `UnplaceCombatCard` is NEVER legal during a `RESOLVE_SKIRMISHES`
 * Cancel-replacement, even though a NEW placement is. Reusing `combatCardPlacementSide` here would
 * incorrectly let the viewer drag an already-confirmed card out of an unrelated row while a
 * different row's Cancel-replacement is pending elsewhere in the same battle.
 *
 * Mock-mode only. Live mode never calls this — its own answer is `combatCardUnplaceLegal` below,
 * selected straight off `legal`, which gets the same asymmetry right for free.
 */
export function combatCardUnplaceOpen(state: CombatState): boolean {
  return state.step === 'PLACE_COMBAT_CARDS' && actingSide(state) === 'viewer' && canAct(state, 'viewer')
}

/**
 * [This task] Live mode's own answer to the same question `combatCardUnplaceOpen` answers for mock:
 * does the server's own `legal` currently offer `UnplaceCombatCard` for exactly (`row`, `slotKind`)?
 * See this file's header CORRECTION, point 5, for the full argument — this SELECTS via the
 * already-exported, already-tested `matchUnplaceCombatCard` (`live/commandBridge.ts`), never
 * re-implements `decideUnplaceCombatCard`'s own rule.
 *
 * `legal` is a plain parameter, not read from a store — this file stays the same "no store access,
 * pure data in, pure data out" module it has always been (mirrors `gate: CombatDropGate`'s own
 * reasoning above); `CombatCardSlots.tsx` is the one call site with a store to read it from
 * (`useLiveStore((s) => s.legal)`).
 */
export function combatCardUnplaceLegal(
  legal: LegalCommands | null,
  row: number,
  slotKind: 'standard' | 'reinforcement',
): boolean {
  if (!legal) return false
  return (
    matchUnplaceCombatCard(legal, {
      skirmishIndex: row,
      slot: slotKind === 'standard' ? 'STANDARD' : 'REINFORCEMENT',
    }).candidates.length > 0
  )
}

/**
 * The slots a given payload may be dropped on — the search space for `nearestSlot`, filtered
 * *before* the distance test. Doc 09 §3.3's gate table, as one function:
 *
 * | `state.step` | `payload.kind` | Candidates |
 * |---|---|---|
 * | `ESTABLISH_SKIRMISHES` | `combatUnit` | empty `frontline` slots on the dragged unit's own owner's side (`gate` filters `table.slots` directly — the table always carries one frontline slot per row per side, occupied or not, doc 03 §3) |
 * | `ASSIGN_SUPPORT` | `combatUnit` | one prospective `support` slot per row, on the CURRENTLY ACTING side (never the dragged unit's own side directly — `gate`'s own ownership check is what actually restricts this to the acting side's units, so a defensive miscall here still degrades to `[]` rather than leaking a candidate to the wrong owner) |
 * | `PLACE_COMBAT_CARDS` | `combatCard` | the acting side's `standardCard` **and** `reinforcementCard` slots, every row |
 * | `RESOLVE_SKIRMISHES` | `combatCard` | **[CORRECTION, iteration 8]** the viewer's own `standardCard`/`reinforcementCard` slots, every row, but ONLY when `combatCardPlacementSide(state) === 'viewer'` (a Cancel-replacement is pending for the viewer's own battle side) — `[]` otherwise, same as before |
 * | anything else | either | `[]` |
 *
 * Total: `rowCount === 0` and an unknown unit id both degrade to `[]` without throwing — mock mode's
 * `gate` (`canDropUnitOn`, F.1) already has that contract, and this function adds none of its own
 * that could regress it. [Iteration 9, **B.1**, doc 01 §C.3] `gate` is a plain `(unitId, slot) =>
 * boolean` predicate, supplied by the caller rather than hard-wired: mock mode passes
 * `(u, s) => canDropUnitOn(state, u, s)` (byte-identical to this function's pre-B.1 behaviour —
 * every existing `combatDrop.test.ts` case still passes, now by explicitly threading that closure
 * through); live mode will pass a `legal`-backed predicate instead (B.2/B.3), since in live mode the
 * server owns legality and a gate returning `false` must yield no candidates regardless of what the
 * geometry above would otherwise offer.
 */
export function candidateSlotsFor(
  payload: CombatDragPayload,
  table: CombatSlotTable,
  state: CombatState,
  gate: CombatDropGate,
): CombatSlot[] {
  if (payload.kind === 'combatCard') {
    const acting = combatCardPlacementSide(state)
    if (acting === null) return []
    return table.slots.filter(
      (slot) =>
        (slot.kind === 'standardCard' || slot.kind === 'reinforcementCard') && slot.side === acting,
    )
  }

  // payload.kind === 'combatUnit'
  switch (state.step) {
    case 'ESTABLISH_SKIRMISHES':
      return table.slots.filter((slot) => slot.kind === 'frontline' && gate(payload.unitId, slot))

    case 'ASSIGN_SUPPORT': {
      const acting = actingSide(state)
      if (acting === null) return []
      const candidates: CombatSlot[] = []
      for (let row = 0; row < table.rowCount; row++) {
        if (table.focus && table.focus.row !== row) continue
        const prospective = prospectiveSupportSlot(table, row, acting)
        if (gate(payload.unitId, prospective)) candidates.push(prospective)
      }
      return candidates
    }

    default:
      // PLACE_COMBAT_CARDS / RESOLVE_SKIRMISHES / anything else: a combatUnit payload has nowhere
      // to land — those steps are not about units (doc 09 §3.3's table).
      return []
  }
}

/**
 * Doc 09 §3.3's release table, as one pure decision. `slot` is `nearestSlot`'s answer (`null` = a
 * miss). See this file's header for the full argument behind each branch, in particular the
 * `ESTABLISH_SKIRMISHES`-miss-is-always-`unpair` decision that closes the `from.kind` type gap.
 */
export function resolveCombatRelease(
  payload: CombatDragPayload,
  slot: CombatSlot | null,
  state: CombatState,
): CombatRelease {
  if (payload.kind === 'combatCard') {
    if (slot !== null) {
      const cardSlot: 'standard' | 'reinforcement' =
        slot.kind === 'standardCard' ? 'standard' : 'reinforcement'
      // [This task] Dropping a placed card back onto the EXACT slot it came from is a genuine
      // no-op — see this file's header CORRECTION, point 3. Any OTHER hit (a different slot, or a
      // hand-origin drop) falls through to the unconditional `placeCard` below unchanged — point 2
      // explains why that stays unconditional rather than being rerouted to `returnCard`.
      if (
        payload.from.kind === 'slot' &&
        payload.from.row === slot.row &&
        payload.from.slot === cardSlot
      ) {
        return { kind: 'none' }
      }
      return { kind: 'placeCard', cardId: payload.cardId, row: slot.row, slot: cardSlot }
    }
    // A miss. A card dragged from an already-placed slot returns to the hand; one dragged straight
    // from the hand simply never left it, so there is nothing to undo.
    if (payload.from.kind === 'slot') {
      return { kind: 'returnCard', row: payload.from.row, slot: payload.from.slot }
    }
    return { kind: 'none' }
  }

  // payload.kind === 'combatUnit'
  if (slot !== null) {
    // A hit during ESTABLISH_SKIRMISHES pairs the front line; `combatStore.pairSkirmish` re-derives
    // the unit's CURRENT position from `state` itself, so this needs no `from` at all (see header).
    if (state.step === 'ESTABLISH_SKIRMISHES') {
      return { kind: 'pair', unitId: payload.unitId, row: slot.row }
    }
    // Any other phase offering unit candidates today (ASSIGN_SUPPORT) keeps the pre-wave-2 shape:
    // `combatStore.assignSupport` already does the remove-then-add / same-row no-op in one update.
    return { kind: 'assign', unitId: payload.unitId, row: slot.row }
  }

  // A miss. During ESTABLISH_SKIRMISHES this is UNCONDITIONALLY an unpair attempt — see the header's
  // "front-line drag-origin type gap" section for why `combatStore.unpairSkirmish`'s own no-op
  // absorbs the case where the drag actually started from staging (never paired -> no-op).
  if (state.step === 'ESTABLISH_SKIRMISHES') {
    return { kind: 'unpair', unitId: payload.unitId }
  }
  // Outside that step, where the drag STARTED decides the fallback (unchanged from part one): a
  // support-origin miss returns to staging; anything else (staging-origin, or a phase with no
  // candidates at all) is a silent no-op.
  if (payload.from.kind === 'support') return { kind: 'unassign', unitId: payload.unitId }
  return { kind: 'none' }
}
