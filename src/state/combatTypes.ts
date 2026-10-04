/**
 * combatTypes — the combat viewport's WIRE-SHAPED declarations (Iteration 9, milestone **P.2**;
 * split out of `src/hud/combat/combatTypes.ts`, iteration 8's original single type module, per
 * `docs/agents/tasks/iteration9/README.md` §E1).
 *
 * ## Why this file exists, and why now
 *
 * `src/live/importBoundary.test.ts` forbids any `src/live/**` source from importing `src/hud/**`.
 * `live/projection/projectBattle.ts` — iteration 9's whole point — must *return* a `CombatState`,
 * and until this split it could not even name that type: `CombatState` lived in
 * `src/hud/combat/combatTypes.ts`. `combatStore.ts`'s own header carried a one-line hookup sketch
 * showing a `live/**` file consuming these types directly — that sketch had never type-checked, and
 * nobody noticed because nothing had tried.
 *
 * **P.2's fix, verbatim from README E1:** move the eight wire-shaped declarations here —
 * `CombatState`, `CombatSkirmish`, `CombatCardPlacement`, `CombatUnit`, `CombatSide`,
 * `CombatBattleSide`, `CombatBattleStep`, `ModuleRef` — plus the two part-two seam constants,
 * `COMBAT_HOTSEAT` and `COMBAT_STEP6_FIRST_PLACER` (§5 below), which travel with them because a
 * later milestone, **X.1**, amends THIS file to delete both (see "the one file with two owners"
 * below) — they need a home in `state/` before that can happen. `src/hud/combat/combatTypes.ts` now
 * **re-exports** everything declared here, unchanged, from the old path — see that file's own header
 * for why that re-export is what keeps this a zero-consumer-edit move.
 *
 * `state/**` is not scanned by either import-boundary test (`src/live/importBoundary.test.ts`,
 * `src/console/importBoundary.test.ts`) and already imports `sc-console/core` where it needs to
 * (`state/startingForcesStore.ts:67-68`), so `live/** -> state/**` is an allowed, already-used edge
 * — `classify()` in `importBoundary.test.ts` returns `'state'` for a `../../state/*` specifier, and
 * `'state'` is not on any forbidden list.
 *
 * ## Wire-SHAPED, not wire-TYPED (iteration 8 README D1, doc 06 §1)
 *
 * `CombatState`/`CombatSkirmish`/`CombatCardPlacement` mirror `ui-console/src/core/model/view.ts`'s
 * `BattleFrame`/`Skirmish`/`CardPlacement` field-for-field, so iteration 9's hookup is a
 * **projection swap** (`live/projection/projectBattle.ts` seeds this store's shape from a real
 * `BattleFrame`) and not a rewrite of the render tree.
 *
 * They are nonetheless **hand-declared here, never imported from `sc-console/core`** — the same
 * package-boundary discipline `src/hud/**` used to carry alone now applies here too: this file
 * speaks the wire's shape without depending on the wire package. Each mirrored field carries the
 * wire field it mirrors in its comment; each deliberate deviation says so.
 *
 * ## The two side vocabularies (iteration 8 README D3)
 *
 * The engine's axis is `CombatBattleSide` = ATTACKER | DEFENDER, which has nothing to do with left
 * and right. The viewport's axis is `CombatSide` = 'viewer' | 'opponent', and **all layout maths
 * speaks only `CombatSide`**. `state/combatModel.ts` is the ONLY place the two meet.
 *
 * ## Wave 2 (iteration 8 docs 09 / 10) — what changed here, and the rules that come with it
 *
 * | Change | Rule it imposes on every other milestone |
 * |---|---|
 * | `CombatSkirmish.attackerUnit`/`.defenderUnit` widened to `string \| null` | Add a null guard **in your own file**. Nobody narrows the type back. |
 * | `CombatState.resolvedRows` added | Prototype-only; doc 09 §4.3 deletes it in part two. |
 * | `CombatState.awaiting`'s stale-value warning | Read *"whose turn"* only through `actingBattleSide()`. |
 *
 * Amendment rule (iteration 8 doc 08 §2): the skeleton encoded the plan's type decisions before any
 * of them had been exercised, so one or two were wrong. The milestone that finds one **changes the
 * type here** and says so in its commit message; the orchestrator re-runs the green bar. That is
 * cheaper than the collisions it prevents.
 *
 * ## ⚠ The one file with two owners
 *
 * **P.2 and X.1 both own this file, deliberately** — the same exception iteration 8's
 * `combatTypes.ts` row carried (*"amendable later by whoever finds a type wrong"*), for the same
 * reason: types must land before anything is exercised and be correctable after. **P.2 (this
 * change) only moves** these declarations verbatim — no field changes, no renames. A later
 * milestone, **X.1**, amends this file to add `pendingDecision`/`mustPlayCardsFirstFaceUp` and
 * delete `COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER` (iteration 9 doc 02 §4.1's table).
 *
 * > **CORRECTION (this task — maintainer requirement).** X.1's original list had a third deletion,
 * > `hands.opponent`/`selectOpponentHand` (doc 02 §4.1 item 7) — that one has been done here, ahead
 * > of X.1, because a maintainer requirement ("the current player is always on the right") removed
 * > its entire reason to exist regardless of the wire. See the `hands` field's own CORRECTION below
 * > for the full argument.
 *
 * > **CORRECTION (iteration 10, milestone S.1, `docs/agents/tasks/iteration10/02-milestones.md`).**
 * > That doc's F.2 assigns the pending/splash/adaptive-draw declarations to a separate milestone,
 * > **S.0**, with S.1 only consuming them in `projectBattle.ts`. This task's own brief folded S.0's
 * > pending-related scope into S.1 (one agent, both halves) — for the same reason `hands.opponent`
 * > jumped the queue above: the real shape was needed now, not at some later merge. **What actually
 * > landed here, this task:** `CombatPendingDecision` (both variants, all four `SkirmishResolution`
 * > facets), `CombatTriggeredSplash`, `CombatAdaptiveDraw`, `CombatSkirmish.splashTriggeredBy`, and
 * > `CombatState.pending`/`triggeredSplash`/`pendingAdaptiveDraw`/`battleWideDetector`. **What is
 * > still iteration 9's X.1, untouched:** `mustPlayCardsFirstFaceUp` (it stays projected only via
 * > `projectBattle.ts`'s `ProjectedCombatState` intersection — see that file), and the
 * > `COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER` deletions below. **One deliberate deviation from
 * > doc 02 §4.1's own S.0 acceptance line** ("no test edited except literals that must gain the new
 * > fields"): the four new `CombatState` fields and `CombatSkirmish.splashTriggeredBy` are declared
 * > **optional**, not required. A required field would force every pre-existing `CombatState`/
 * > `CombatSkirmish` object literal in the tree — `combatStore.ts`'s `EMPTY_COMBAT_STATE`,
 * > `fixtures/exampleBattle.ts`, and a couple dozen hand-authored test fixtures across
 * > `hud/combat/**` — to gain them or fail to compile, and every one of those files belongs to a
 * > different, concurrently-running milestone (X.2, X.1, or simply out of this task's owned-files
 * > list) this task may not touch. Optional keeps the change purely additive: `projectBattle`
 * > always populates all five with real values (never `undefined`), and every other file compiles
 * > unchanged. Tightening them to required is X.2's or a follow-up's call once every producer of a
 * > `CombatState` literal has a value to put there.
 */
import type { CardId, Race } from '../engine/types'
import type { ModuleType } from '../hud/build/moduleMarkerIcons'

// ---------------------------------------------------------------------------------------------
// Sides and steps
// ---------------------------------------------------------------------------------------------

/** The viewport's own axis. **Right is always the viewer; left is always the opponent** — fixed
 *  forever (README D3), so the screen never changes handedness whether the viewer is the attacker
 *  or the defender. `+X` is 'viewer', `-X` is 'opponent' (doc 03 §1). */
export type CombatSide = 'viewer' | 'opponent'

/** Mirrors the wire's `BattleSide` (`ui-console/src/core/model/enums.ts:8`). The engine's axis;
 *  meets `CombatSide` in exactly one place, `state/combatModel.ts`'s `viewerBattleSide`. */
export type CombatBattleSide = 'ATTACKER' | 'DEFENDER'

/** Mirrors the wire's `BattleStep` (`ui-console/src/core/model/enums.ts:49`) — the nine-value
 *  sequence of `BTL-BG-010`, in enum order (doc 01 §1). The prototype's fixture sits at
 *  `ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS`, the only step at which every visual element the ask
 *  names is simultaneously present.
 *
 *  Declared here rather than imported for the same import-boundary reason as everything else in
 *  this file. Not in doc 08 §2's list of Wave-0 types only because that list names what the
 *  viewport *renders*; `CombatState.step` needs a type and this is it. */
export type CombatBattleStep =
  | 'PLACE_ORDER_TOKEN'
  | 'START_OF_BATTLE_ABILITIES'
  | 'DRAW_COMBAT_CARDS'
  | 'ESTABLISH_SKIRMISHES'
  | 'ASSIGN_SUPPORT'
  | 'PLACE_COMBAT_CARDS'
  | 'RESOLVE_SKIRMISHES'
  | 'RESOLVE_SPLASH_DAMAGE'
  | 'RESOLVE_RETREATS'

// ---------------------------------------------------------------------------------------------
// The battle's contents
// ---------------------------------------------------------------------------------------------

/**
 * One unit in the battle. The wire's `UnitId` is a record carrying its own `owner`
 * (`ui-console/src/core/model/ids.ts:13`); the prototype flattens it to a string id plus an
 * explicit `owner`, because `Skirmish.supportingUnits` is a FLAT list of both sides' supporters
 * (doc 01 §2) and `supportersBySide` splits it by comparing owners.
 */
export interface CombatUnit {
  /** Opaque unit id — the key into `CombatState.units`, and what every slot/drag refers to. */
  id: string
  /** PlayerId of the unit's controller. Mirrors `UnitId.owner`. */
  owner: string
  /** Wire unit type / def id, e.g. `'MARINE'`. Fed to `unitModelFor(unitDefId, race)` to resolve
   *  the real `.obj` (doc 03 §6.2) — do NOT pre-resolve a model path into this field. */
  unitDefId: string
  /** The owner's race, the second half of `unitModelFor`'s key. */
  race: Race
  /**
   * Whether this unit prints the Assist keyword — read by `frontLineEligibleCount` alone
   * (`KEY-BG-080`/`KEY-BG-100`, doc 01 §4).
   *
   * A **fixture field** in the prototype, set `false` everywhere: `UnitDef.assist` exists on the
   * wire (`ui-console/src/core/model/catalog.ts:114`) but is NOT mapped into this repo's projected
   * catalog. Part two needs one additive line in `live/projection/projectCatalog.ts` — the only
   * projection gap this feature has (doc 01 §4's box).
   */
  assist: boolean
  /** Brood War hero (wire `Unit.heroFrom` set): drawn standing on its owner's hero token
   *  (ui-browser#101). Absent for an ordinary unit, and for a tombstone — a destroyed unit is gone
   *  from the wire, so whether it was a hero is no longer known. */
  hero?: boolean
  /**
   * **This unit has been destroyed, and the frame still names it.** The renderer lays it on its
   * side at the slot it died in (`CombatUnitSlots.tsx`'s `COMBAT_UNIT_DESTROYED_TILT`) rather than
   * making it vanish — the maintainer's ask: *"When a skirmish is resolved (and a unit should be
   * destroyed), we want to flip the destroyed unit on the side."*
   *
   * ⚠ **A tombstone is not a placeholder.** Every other field on this record is populated by the
   * identical expression a live unit's is — `unitDefId` is the `UnitId`'s own `type`, `race` the
   * owner's faction race — so the wreck is the same `UnitModel` the unit rendered while it stood
   * (H4). See `live/projection/projectBattle.ts`'s own header CORRECTION for how destruction is
   * known (absent from `wire.state.units` entirely, `Applier.java:224-226`) and why an id that
   * merely left the contested area alive is emphatically NOT this.
   *
   * ⚠ **A destroyed unit is inert.** It is never a drag source (`CombatUnitSlots.tsx` refuses one
   * outright, ahead of `useCombatUnitDraggable`), never in `CombatState.staging`, never counted by
   * `skirmishCount`, and never in `BattleProjectionIndex.unitIdByCombatUnitId` — so no battle
   * command can name it.
   *
   * **Optional** — same reason as this file's header CORRECTION gives for the pending/splash
   * fields: every hand-authored `CombatUnit` literal across `hud/combat/**` and `state/**` would
   * otherwise have to gain it. Absent and `false` mean the same thing: alive. `projectBattle` sets
   * it only on a tombstone and never writes `destroyed: false`.
   */
  destroyed?: boolean
}

/**
 * Mirrors the wire's `CardPlacement` (`ui-console/src/core/model/view.ts:135`) — the two card slots
 * one side owns in one skirmish. `standard` is the inner slot (`CBT-BG-120`), `reinforcement` the
 * outer one (`CBT-BG-130`), which may never be played alone.
 *
 * > **CORRECTION (W0, verified against `../ui-console` on `main`).** Docs 01 §2 and 05 §3 both list
 * > a `faceUp: boolean` on the wire's `CardPlacement` and describe it as "never redacted". It is
 * > **not on the wire today** — `CardPlacement` has exactly `standard`, `reinforcement`,
 * > `standardFromDeck`. The face-up concept does exist on `BattleFrame` as
 * > `mustPlayCardsFirstFaceUp: BattleSide | null` (an M11.1 Event-card constraint), which is a
 * > different thing. `faceUp` is kept HERE as a **fixture field** (like `assist` above) because
 * > doc 05 §3's three-state card face is the right design and the prototype needs to render all
 * > three states; part two must derive it or get it added upstream.
 */
export interface CombatCardPlacement {
  /** Inner slot. `null` on the opponent's side is AMBIGUOUS between *not placed* and *placed but
   *  redacted* — which is why an opponent card slot always renders a BACK, never an empty outline
   *  (doc 05 §3's honesty rule). */
  standard: CardId | null
  /** Outer slot. Same ambiguity on the opponent's side. */
  reinforcement: CardId | null
  /** `BTL-BG-080` — the standard card was played from the top of the deck rather than the hand. */
  standardFromDeck: boolean
  /** See the CORRECTION above: a prototype fixture field, NOT a wire field. */
  faceUp: boolean
}

/**
 * Mirrors the wire's `Skirmish` (`ui-console/src/core/model/view.ts:146`) — **one row of the
 * viewport**, in `skirmishes[]` array order (row 0 is farthest from the camera, doc 03 §1).
 *
 * `supportingUnits` is deliberately kept as ONE FLAT LIST holding both sides' supporters, exactly
 * as the engine has it. Splitting it into two fields here would break doc 06 §1's "part two is a
 * projection swap" claim; `state/combatModel.ts`'s `supportersBySide` does the split at read time
 * by comparing owners (doc 01 §2's shape trap).
 *
 * > **CORRECTION (iteration 10, S.1).** This header used to say `splashTriggeredBy` is NOT
 * > mirrored, "steps 7–9 are out of scope and a carried-but-never-read field rots." Resolution is
 * > now in scope (iteration 10 doc 01 §B.3) and the field is genuinely read — `BattleQuery
 * > .affectedPlayer` and the splash-casualty chooser both key off which sides triggered splash in
 * > THIS skirmish. Mirrored below, optional for the reason this file's header CORRECTION explains.
 */
export interface CombatSkirmish {
  /**
   * The attacker's front-line unit id (`CBT-BG-040`: exactly one per side per skirmish).
   *
   * > **⚠ WIDENED vs the wire in wave 2** (doc 09 §3.2). The wire has `attackerUnit: UnitId`,
   * > always present, because a wire `Skirmish` only exists once `PairSkirmish` has run — and
   * > `Command.PairSkirmish(order, attackerUnit, defenderUnit)` (`Command.java:600`) names **both**
   * > units at once, atomically. The viewport's gesture is necessarily one unit at a time, and
   * > wave 2's item 1 starts every row **empty**, so `null` = *"this planned row is not yet paired
   * > on this side"* — the prototype's representation of the moment between the two halves of an
   * > atomic `PairSkirmish` (doc 09 §1.4).
   * >
   * > Part two's `projectBattle()` never produces `null` from a real frame; only the client's own
   * > in-progress arrangement does. It is on doc 09 §4.3's part-two delete list (item 5).
   * >
   * > **Every consumer needs one null guard, in its own file.** `CombatUnitSlots` already had the
   * > shape for it (it skips dangling ids). No milestone may narrow this type back.
   */
  attackerUnit: string | null
  /** The defender's front-line unit id. `null` = not yet paired — see `attackerUnit` above. */
  defenderUnit: string | null
  /** BOTH sides' supporting units, flat. `CBT-BG-100`'s Assist exception needs this unsplit shape. */
  supportingUnits: string[]
  attackerCards: CombatCardPlacement
  defenderCards: CombatCardPlacement
  /**
   * Mirrors the wire's `Skirmish.splashTriggeredBy` (`ui-console/src/core/model/view.ts:150-154`,
   * M9.7 `KEY-BG-150`/`KEY-BG-220`) — which sides destroyed (or attempted, via a declined/withdrawn
   * cloak check) at least one opposing unit in THIS skirmish's own Destroy Units step. Read by
   * `BattleQuery.affectedPlayer`/the splash chooser to attribute a `TriggeredSplash` entry back to
   * the skirmish that caused it — not derivable from `CombatState.triggeredSplash` alone, which is
   * battle-scoped and carries no `skirmishIndex` (doc 01 §B.3).
   *
   * **Optional** — see this file's header CORRECTION for why the new pending/splash fields are not
   * required. `projectBattle` always supplies it (verbatim, `[]` if nothing triggered here).
   */
  splashTriggeredBy?: CombatBattleSide[]
}

/** One active module shown in band 4's 2D strip (doc 05 §5). Kept as the `(race, type)` pair
 *  `moduleMarkerFile()` already keys on — never a resolved file path, because the on-disk names do
 *  not match the wire's `ModuleType` members one-to-one (R&D's file is `goldmodule.*`). */
export interface ModuleRef {
  race: Race
  type: ModuleType
}

// ---------------------------------------------------------------------------------------------
// Pending decisions, splash and adaptive draw (iteration 10, milestone S.1)
// ---------------------------------------------------------------------------------------------

/**
 * Mirrors the wire's `PendingBattleDecision` (`ui-console/src/core/model/view.ts:170-189`) — the
 * ONE player decision a battle is genuinely paused on, if any (`BattleFrame.pending`). Verified
 * against the engine directly: `PendingBattleDecision.java:24` is `sealed interface … permits
 * SkirmishResolution, Retreat` — exactly two variants, tagged here the same way the wire tags them
 * (`'@kind': 'SkirmishResolution' | 'Retreat'`).
 *
 * ⚠⚠ **`CombatPendingSkirmishResolution` is FOUR CONCURRENT FACETS, not four alternatives.** The
 * engine's own Javadoc says so in as many words (`PendingBattleDecision.java:14-22`): "the four
 * Step-7 concerns are not mutually exclusive alternatives … `resolveDestruction` can, within one
 * skirmish, open a cloak-withdrawal pause for one side and a `GVF-BG-040` target choice for the
 * other in the very same `decide` call — both are genuinely outstanding at once, on the very same
 * `skirmishIndex`." A model that narrows this to a single "the current question" enum, a modal
 * stack, or a discriminated union of the four facets is modelling the wrong shape — it can only
 * ever show one of two things that are simultaneously true. This type instead carries all four as
 * independent, simultaneously-populated fields of one record, exactly as the engine does.
 *
 * `Retreat` (Step 9) never coexists with a `SkirmishResolution` — by the time any retreat is owed,
 * Step 7 has already closed out every skirmish — so the two-variant union is exhaustive and the
 * facets never need to be reconciled against a retreat.
 */
export type CombatPendingDecision = CombatPendingSkirmishResolution | CombatPendingRetreat

/**
 * `RuleId.BTL_BG_130` (Step 7, `RESOLVE_SKIRMISHES`): the one skirmish at `skirmishIndex` currently
 * mid-resolution, and its concurrent pending sub-facets — `PendingBattleDecision.java:49-54`.
 * `Command.ResolveSkirmish` refuses to open a second skirmish while this is present, so exactly one
 * of these — naming exactly one `skirmishIndex` — is ever open at a time; every facet below shares
 * that one index rather than each carrying its own.
 */
export interface CombatPendingSkirmishResolution {
  '@kind': 'SkirmishResolution'
  skirmishIndex: number
  /** `KEY-BG-050`: the sides whose canceled standard card (Hallucination) still needs a
   *  replacement — answered by `PlaceStandardCard`/`PlaceCombatCardFromDeck`. */
  awaitingCancelReplacement: CombatBattleSide[]
  /** `GVF-BG-040`: the sides whose controller still owes `Command.ChooseSkirmishTarget` — "your
   *  front-line unit cannot be hit but a supporter can; pick which of YOUR OWN units dies." */
  awaitingTargetChoice: CombatBattleSide[]
  /**
   * `KEY-BG-020`: per side, the cloaked-and-undetected unit up for `WithdrawCloakedUnit`/
   * `DeclineCloakWithdrawal` — a per-side map because both front lines can destroy each other
   * while both are cloaked, so both sides can owe one at once (mirrors the wire's
   * `MapEntry<BattleSide, UnitId>[]`, collapsed to a partial record since `BattleSide` has exactly
   * two members). The value is the unit's `CombatUnit['id']` — **the unit is named by the server**;
   * the player only picks a destination area or declines, never a unit.
   */
  awaitingCloakWithdrawal: Partial<Record<CombatBattleSide, string>>
  /**
   * `BTL-BG-210`: the side whose Spawn-Broodling-style ability triggered a forced casualty.
   *
   * ⚠⚠ **This field holds the ABILITY OWNER's side, not the actor.** The player who must actually
   * choose the casualty is that side's OPPONENT (`PendingBattleDecision.java:45-47`;
   * `decideChooseEndOfDestroyUnitsCasualty`'s own `NotYourTurn` guard, `BattleDecider.java:2132`).
   * Deliberately **not** turned into an `actor` field here, and deliberately not flipped in place
   * either: flipping it would silently encode a rule (`actor = side.opponent()`) into a type that
   * is supposed to be a faithful mirror, and the one caller who gets it backwards would have no
   * signal that anything is wrong — a viewport highlighting THIS side as "you must act" tells the
   * wrong player to act. **Read `legal` for `ChooseEndOfDestroyUnitsCasualty` and derive the actor
   * from whichever seat the candidate commands are legal for — never from this field directly.**
   */
  awaitingEndOfDestroyChoice: CombatBattleSide | null
  /**
   * The raw Step 7 ability pause, verbatim from the wire (engine `315ff9c`, the skirmish-pipeline
   * refactor). Where `awaitingEndOfDestroyChoice` above used to be the only Step 7 pause the wire
   * could express, the engine now parks on ONE slot naming which keyword stopped it:
   * `PRE_VALUE_FORCED_DESTROY` (Feedback), `SPAWN_BROODLING`, or `FORCED_DESTROY` (the
   * end-of-Destroy-Units case). Collateral Damage no longer pauses a skirmish (engine `42a5e5d`
   * settles it after all skirmishes, from the battle frame's `triggeredCollateralDamage` queue).
   * `awaitingEndOfDestroyChoice` is kept as the derived `FORCED_DESTROY` view of this field so every
   * existing reader keeps its exact meaning, including the ability-owner-not-actor trap documented
   * above.
   *
   * The HUD does not yet render the two other kinds — a Brood War battle can therefore pause
   * somewhere the combat overlay has no prompt for. Read this field, not the derived one, when
   * adding those prompts.
   */
  awaitingAbilityChoice: { kind: string; side: CombatBattleSide; abilityIndex: number } | null
  /**
   * `KEY-BW-270` (Recharge): the side being offered a re-use of a depleted card. Its own slot on
   * the wire, because a Recharge offer CLEARS any ability pause rather than nesting inside one —
   * so this and {@link awaitingAbilityChoice} are never both set.
   */
  awaitingRechargeChoice: CombatBattleSide | null
}

/**
 * `RuleId.BTL_BG_260`/`RuleId.BTL_BG_290` (Step 9, `RESOLVE_RETREATS`): `side` owes a retreat of
 * exactly `requiredCount` of his own units currently in the contested area.
 */
export interface CombatPendingRetreat {
  '@kind': 'Retreat'
  side: CombatBattleSide
  requiredCount: number
}

/**
 * Mirrors the wire's `TriggeredSplash` (`ui-console/src/core/model/view.ts:191-198`, M9.7) — one
 * entry in `CombatState.triggeredSplash`, the battle-scoped queue of splash-damage casualty
 * obligations accumulated from trigger (Steps 4–7) until Step 8 resolves it. Two variants: a
 * triggered `Ability.Splash` card, looked up by id at resolution time, or Nuke's own cardless
 * extra-casualty obligation.
 *
 * ⚠⚠ **This is the queue Step 8's silent stall is derived from.** `BattleQuery.nextSplashEntry`
 * (`:294-303`) picks the next due entry from exactly this array — attacker-triggered before
 * defender-triggered, restricted (ground/flying-only) before unrestricted — and `frame.pending` is
 * `null` throughout: Step 8 is auto-transitioning and stops silently the moment a
 * `ChooseSplashCasualty` is owed (`autoTransitionSplash`, `BattleDecider.java:528-539`, returning
 * `List.of()` — "a real decision is owed" with no event at all). A consumer that keys the stall
 * banner on `pending !== null` will read this state as "nothing is happening." Reading THIS field
 * (non-empty, at `RESOLVE_SPLASH_DAMAGE`) is how a client-side affordance can tell the two apart —
 * see doc 01 §A.2 row 3 and §A.4's `undrivenBattleCommands`, milestone S.2.
 */
export type CombatTriggeredSplash =
  | { '@kind': 'CardTriggered'; side: CombatBattleSide; card: CardId }
  | { '@kind': 'ExtraCasualty'; side: CombatBattleSide }

/**
 * Mirrors the wire's `AdaptiveStrategyDraw` (`ui-console/src/core/model/view.ts:200-210`, M11.2) —
 * `CombatState.pendingAdaptiveDraw`: the two Combat-card candidates `UseAdaptiveStrategy` drew,
 * awaiting `ChooseAdaptiveStrategyCard` to name which is actually played at `skirmishIndex`.
 *
 * Optional-to-enter, required-to-exit (doc 01 §A.6's asterisk): nobody has to play
 * `UseAdaptiveStrategy`, but once someone does, the battle will not move again until the choice is
 * made — and `frame.pending` stays `null` throughout, exactly like the splash stall above, because
 * `decideChooseAdaptiveStrategyCard` has **no step guard at all** (`BattleDecider.java:1058-1075`).
 *
 * ⚠ Carried verbatim. Upstream, `candidateA`/`candidateB` are **not owner-redacted**
 * (`../ui-console/src/core/format/battle.ts:58-63`) — ours neither to exploit nor to fix; see doc
 * 01 §C row 3.
 */
export interface CombatAdaptiveDraw {
  side: CombatBattleSide
  skirmishIndex: number
  candidateA: CardId
  candidateB: CardId
}

// ---------------------------------------------------------------------------------------------
// The store's state (doc 06 §1)
// ---------------------------------------------------------------------------------------------

/**
 * The whole client-local combat state — wire-shaped (README D1), with exactly three deliberate
 * deviations from `BattleFrame` and no others, each marked below.
 *
 * Not mirrored, because nothing in the prototype reads them: `order` (every battle command already
 * carries it independently — see `projectBattle.ts`'s header), `battleWideBonus` (`unknown`-typed
 * on the wire itself, doc 01 §C row 12), `mustPlayCardsFirstFaceUp` (iteration 9's X.1, still
 * projected ad hoc via `projectBattle.ts`'s `ProjectedCombatState` intersection). Adding one is
 * additive.
 *
 * > **CORRECTION (iteration 10, S.1).** `pending`, `battleWideDetector`, `triggeredSplash` and
 * > `pendingAdaptiveDraw` used to be on this "not mirrored" list too. They are now mirrored below
 * > (optional — see this file's header CORRECTION) because the resolution UI this iteration builds
 * > genuinely reads them: `pending` for the four Step-7 facets and the Step-9 retreat obligation,
 * > `triggeredSplash` for the Step-8 stall (doc 01 §A.2 row 3 — `pending` is `null` there, so this
 * > is the ONLY signal that a splash decision is owed), `pendingAdaptiveDraw` for the Adaptive
 * > Strategy stall (row 4, same reason), `battleWideDetector` because it persists across skirmishes
 * > unlike a per-skirmish Combat-card detector grant and a chooser needs to know it is active.
 */
export interface CombatState {
  /** DEVIATION 1 — client-local: is the viewport showing? `<CombatViewport/>` is mounted
   *  unconditionally and renders `null` on `false` (doc 02 §5). */
  open: boolean

  // --- mirrors BattleFrame, field for field ---

  /** `BattleFrame.step`. Together with `awaiting` this **IS** the phase — wave 2 deliberately adds
   *  no parallel `phase` concept beside it, because the store is wire-shaped so part two is a
   *  projection swap (README D1, doc 09 §3.1). `state/combatModel.ts`'s `actingBattleSide` /
   *  `actingSide` resolve the pair into *"who acts"*; nothing else may re-derive that. */
  step: CombatBattleStep
  /**
   * `BattleFrame.awaiting` — which side owes the current step's input.
   *
   * > ### ⚠⚠ MEASURED: `awaiting` is **sticky and STALE during two of the four steps this
   * > ### viewport builds.** Never derive *"whose turn is it"* from this field alone.
   * >
   * > `applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` and **does not clear
   * > `awaiting`**, and no `Event.BattleSideAwaited` is ever emitted on entry to
   * > `ESTABLISH_SKIRMISHES` or `RESOLVE_SKIRMISHES` (the complete emission list is
   * > `BattleDecider.java:110, 398, 711, 796, 805, 1154` — none is on those two paths). So this
   * > field says `DEFENDER` throughout step 4 (left over from step 2) and names whichever side
   * > placed cards second throughout step 7. In both, it names the **wrong** player. The engine
   * > gets away with it because those steps' commands compare against `frame.attacker()` directly
   * > (`BattleDecider.java:611`, `:674`, `:702`, `:1186`).
   * >
   * > Read it **only** through `state/combatModel.ts`'s `actingBattleSide(s)`, which consults it for
   * > `ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS` and returns `'ATTACKER'` outright for the other two.
   * > `EXAMPLE_BATTLE` deliberately ships the stale `awaiting: 'DEFENDER'` at step 4 as a live
   * > negative control (doc 09 §1.2, §1.3).
   */
  awaiting: CombatBattleSide | null
  /** `BattleFrame.planet` (renamed for readability; same value — a `PlanetId` as a bare string). */
  planetId: string
  /** `BattleFrame.areaIndex` — **0-based, as the wire has it**. The printed board numbers areas
   *  from 1, so the header displays `areaIndex + 1` (doc 02 §4). Store the wire value; convert at
   *  the render site, where the convention is written down. */
  areaIndex: number
  /** `BattleFrame.attacker` — PlayerId. */
  attacker: string
  /** `BattleFrame.defender` — PlayerId. */
  defender: string
  /** `BattleFrame.skirmishes` — one row each, in array order. */
  skirmishes: CombatSkirmish[]
  /**
   * `BattleFrame.pending` — the one player decision this battle is genuinely paused on, if any.
   * See {@link CombatPendingDecision}'s own header for the four-concurrent-facets warning and the
   * `awaitingEndOfDestroyChoice` owner-vs-actor trap; both apply here unchanged.
   *
   * **Optional** — see this file's header CORRECTION. `projectBattle` always supplies it
   * (`null` when nothing is pending, never `undefined`).
   */
  pending?: CombatPendingDecision | null
  /**
   * `BattleFrame.battleWideDetector` — sides that have triggered a whole-battle Detector grant
   * (Observers/Scanner Sweep, `BTL-BG-030`), persisting across skirmishes unlike a Combat card's
   * own skirmish-scoped grant. Optional — see this file's header CORRECTION.
   */
  battleWideDetector?: CombatBattleSide[]
  /**
   * `BattleFrame.triggeredSplash` — every splash-damage casualty obligation accumulated so far
   * this battle, in wire order. See {@link CombatTriggeredSplash}'s own header for why this is the
   * ONLY signal of the Step-8 stall (`pending` is `null` throughout it). Optional — see this
   * file's header CORRECTION.
   */
  triggeredSplash?: CombatTriggeredSplash[]
  /**
   * `BattleFrame.pendingAdaptiveDraw` — `null` until a player uses Adaptive Strategy during Step 6;
   * set, the battle will not advance until `ChooseAdaptiveStrategyCard` answers it, with `pending`
   * `null` throughout (same silent-stall shape as splash). Optional — see this file's header
   * CORRECTION.
   */
  pendingAdaptiveDraw?: CombatAdaptiveDraw | null

  /** DEVIATION 2 — the viewer, which `BattleFrame` does not carry (`PlayerView.player` does).
   *  `viewerBattleSide()` derives 'viewer'|'opponent' from it; a viewer who is neither attacker nor
   *  defender is a spectator and sees the ATTACKER on the right (doc 06 §2). */
  viewer: string

  // --- DEVIATION 3 — prototype fixtures, not yet on any frame ---

  /** Every unit in the battle, by id. */
  units: Record<string, CombatUnit>
  /**
   * Unit ids not yet assigned anywhere, per screen side.
   *
   * ⚠ In part two this stops being stored and becomes derived
   * (`BattleQuery.unassignedSupportCandidates`), which is why every consumer must go through
   * `selectStaging()` rather than reading this field.
   *
   * ⚠ **The array identity is load-bearing.** The store must replace it only on a real change, so
   * a component may subscribe to the raw `string[]` and resolve units in a `useMemo`. A selector
   * that maps this to `CombatUnit[]` on every `getSnapshot` is the exact shape of Iteration 7's
   * blank-page defect (doc 08 §5.1 / H3).
   */
  staging: Record<CombatSide, string[]>
  /** The viewer's real hand (doc 05 §4.1, rendered through `<Card>` for a participant, or as
   *  `<CardBack>`s for a spectator — `CombatHands.tsx`'s own header) and the opponent's public hand
   *  COUNT (doc 05 §4.2, rendered as N `<CardBack>`s, always).
   *
   * > **CORRECTION (this task — maintainer requirement, pre-empting iteration 9's X.1 item 7): the
   * > `opponent` field is DELETED.** It used to also carry `opponent?: CardId[]` — DEVIATION 5, a
   * > prototype-only, `COMBAT_HOTSEAT`-only list of the opponent's actual card ids, which existed
   * > SOLELY so a single local user in the hot seat had something to drag during the opponent's
   * > `PLACE_COMBAT_CARDS` turn. The maintainer has ruled that scenario out entirely: *"the current
   * > player is always on the right side — therefore we only need to be able to drag and drop cards
   * > from the right hand."* There is no longer any turn in which the opponent (left) hand is a drag
   * > source, hot seat or otherwise, so there is nothing left for this field to serve.
   * >
   * > This was already on X.1's part-two delete list (iteration 9 doc 02 §4.1 item 7) for the
   * > unrelated, forward-looking reason that *"a real server never sends the opponent's hand"* — this
   * > task only moves that one item's timing up, from part two to now. **X.1 still owns everything
   * > else on that list**: `COMBAT_HOTSEAT`, `COMBAT_STEP6_FIRST_PLACER` (both below), and adding
   * > `pendingDecision`/`mustPlayCardsFirstFaceUp` — see this file's "two owners" section. `grep -rn
   * > "hands\.opponent\|selectOpponentHand"` should find no readers left in `src/hud/combat/**` or
   * > `src/state/**` after this change (a concurrent agent's own test fixture may still need a
   * > one-field trim — see this task's own report). */
  hands: { viewer: CardId[]; opponentCount: number }
  /** Band 4's active-module strip contents, per side. Hand-authored in the prototype; deliberately
   *  NOT derived from `gameStore` (doc 05 §5). */
  modules: Record<CombatSide, ModuleRef[]>

  /**
   * DEVIATION 4 — **prototype-only**, added in wave 2. Which skirmish rows the attacker has already
   * clicked in `RESOLVE_SKIRMISHES` (doc 09 §3.5). Flagged the same way `CombatUnit.assist` and
   * `CombatCardPlacement.faceUp` are: it is **not a wire field**.
   *
   * The gesture is all that is in scope: a click marks the row spent (its two placements' `faceUp`
   * flip to `true`, the row dims) and **nothing behind it** — no dice, no reveal animation, no
   * comparison, no winner, no destruction, no splash, no retreat, no outcome banner, and no
   * `ResolveSkirmish` command is submitted.
   *
   * Part two deletes this field (doc 09 §4.3, item 4): a real frame carries resolution state via
   * `BattleQuery.isSkirmishResolved` / `frame.resolvingSkirmish()`.
   *
   * ⚠ Row **indices** into `skirmishes`, not ids, and the array is unordered — treat it as a set.
   */
  resolvedRows: number[]
}

// ---------------------------------------------------------------------------------------------
// The two part-two seams (doc 09 §2.4, §3.3) — the ONLY constants in this file
// ---------------------------------------------------------------------------------------------

/**
 * **The hot seat.** There is no server this iteration (README D6), yet the engine's real flow has
 * the ATTACKER acting in four of six turns while `EXAMPLE_BATTLE` deliberately makes the viewer the
 * DEFENDER (doc 06 §3 — D3's handedness invariant is only genuinely tested when the viewer is not
 * the attacker). So one local user drives both sides: **control follows the phase; handedness never
 * moves.** `CombatState.viewer` is immutable for the life of a battle (README D3 as amended).
 *
 * This flag is the whole seam, and `state/combatModel.ts`'s `canAct` is its only reader:
 *
 * ```ts
 * export function canAct(s: CombatState, side: CombatSide): boolean {
 *   if (actingSide(s) !== side) return false
 *   return COMBAT_HOTSEAT || side === 'viewer'
 * }
 * ```
 *
 * > **PART-TWO DELETE (doc 09 §4.3, item 1).** Flip to `false` and delete the `|| side === 'viewer'`
 * > branch; gate on the local seat instead. **One constant, one place** — named now precisely so it
 * > is greppable from part two's first hour.
 */
export const COMBAT_HOTSEAT: boolean = true

/**
 * Which side places combat cards first in `PLACE_COMBAT_CARDS`. Hard-coded to the ATTACKER, which
 * matches both the ask and the engine's default (`BattleDecider.java:802-805`).
 *
 * It is a **named constant rather than an inline `'ATTACKER'`** because the engine can reverse the
 * order: `frame.mustPlayCardsFirstFaceUp().orElse(ATTACKER)` (`BattleDecider.java:1148`) hands step 6
 * to the *reconnaissance-user's opponent* when M11.1 Advanced Reconnaissance is active. `CombatState`
 * does not mirror `mustPlayCardsFirstFaceUp` (doc 01 §2's "not mirrored" list), which is correct for
 * the prototype — but the phase machine must read the first placer from exactly one place.
 *
 * > **PART-TWO DELETE (doc 09 §4.3, item 3).** Mirror `BattleFrame.mustPlayCardsFirstFaceUp` and
 * > read it here instead. One line.
 */
export const COMBAT_STEP6_FIRST_PLACER: CombatBattleSide = 'ATTACKER'
