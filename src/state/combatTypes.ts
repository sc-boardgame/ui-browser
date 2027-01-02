/** combatTypes — the combat viewport's WIRE-SHAPED declarations. */
import type { UnitLossCause } from 'sc-console/core'
import type { CardId, Race } from '../engine/types'
import type { ModuleType } from '../hud/build/moduleMarkerIcons'

// ---------------------------------------------------------------------------------------------
// Sides and steps
// ---------------------------------------------------------------------------------------------

/**
 * The viewport's own axis. **Right is always the viewer; left is always the opponent** — fixed
 * forever, so the screen never changes handedness whether the viewer is the attacker or the
 * defender.
 */
export type CombatSide = 'viewer' | 'opponent'

/** Mirrors the wire's `BattleSide` (`ui-console/src/core/model/enums.ts:8`). The engine's axis;
 *  meets `CombatSide` in exactly one place, `state/combatModel.ts`'s `viewerBattleSide`. */
export type CombatBattleSide = 'ATTACKER' | 'DEFENDER'

/**
 * Mirrors the wire's `BattleStep` (`ui-console/src/core/model/enums.ts:49`) — the nine-value
 * sequence of `BTL-BG-010`, in enum order.
 */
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
 * and `supportersBySide` splits it by comparing owners.
 */
export interface CombatUnit {
  /** Opaque unit id — the key into `CombatState.units`, and what every slot/drag refers to. */
  id: string
  /** PlayerId of the unit's controller. Mirrors `UnitId.owner`. */
  owner: string
  /**
   * Wire unit type / def id, e.g. `'MARINE'`. Fed to `unitModelFor(unitDefId, race)` to resolve
   * the real `.obj` — do NOT pre-resolve a model path into this field.
   */
  unitDefId: string
  /** The owner's race, the second half of `unitModelFor`'s key. */
  race: Race
  /**
   * Whether this unit prints the Assist keyword — read by `frontLineEligibleCount` alone.
   *
   * A **fixture field** in the prototype, set `false` everywhere: `UnitDef.assist` exists on the
   * wire (`ui-console/src/core/model/catalog.ts:114`) but is NOT mapped into this repo's
   * projected catalog.
   */
  assist: boolean
  /**
   * Brood War hero (wire `Unit.heroFrom` set): drawn standing on its owner's hero token
   * (ui-browser#101).
   */
  hero?: boolean
  /** Who a mind-controlled unit was taken from: its standard card comes from their deck. */
  stolenFrom?: string
  /**
   * **This unit has been destroyed, and the frame still names it.**
   *
   * ⚠ **A tombstone is not a placeholder.**
   *
   * ⚠ **A destroyed unit is inert.**
   *
   * `projectBattle` sets it only on a tombstone and never writes `destroyed: false`.
   */
  destroyed?: boolean
  /** Why it was destroyed, when the server says so. */
  loss?: UnitLossCause
}

/**
 * Mirrors the wire's `CardPlacement` (`ui-console/src/core/model/view.ts:135`) — the two card
 * slots one side owns in one skirmish. `standard` is the inner slot (`CBT-BG-120`),
 * `reinforcement` the outer one (`CBT-BG-130`), which may never be played alone.
 */
export interface CombatCardPlacement {
  /**
   * Inner slot. `null` on the opponent's side is AMBIGUOUS between *not placed* and *placed but
   * redacted* — which is why an opponent card slot always renders a BACK, never an empty
   * outline.
   */
  standard: CardId | null
  /** Outer slot. Same ambiguity on the opponent's side. */
  reinforcement: CardId | null
  /** `BTL-BG-080` — the standard card was played from the top of the deck rather than the hand. */
  standardFromDeck: boolean
  faceUp: boolean
}

/**
 * Mirrors the wire's `Skirmish` (`ui-console/src/core/model/view.ts:146`) — **one row of the
 * viewport**, in `skirmishes[]` array order.
 *
 * `supportingUnits` is deliberately kept as ONE FLAT LIST holding both sides' supporters,
 * exactly as the engine has it.
 */
export interface CombatSkirmish {
  /**
   * The attacker's front-line unit id (`CBT-BG-040`: exactly one per side per skirmish).
   *
   * **⚠ WIDENED vs the wire in wave 2**.
   *
   * Part two's `projectBattle` never produces `null` from a real frame; only the client's own
   * in-progress arrangement does.
   */
  attackerUnit: string | null
  /** The defender's front-line unit id. `null` = not yet paired — see `attackerUnit` above. */
  defenderUnit: string | null
  /** BOTH sides' supporting units, flat. `CBT-BG-100`'s Assist exception needs this unsplit shape. */
  supportingUnits: string[]
  attackerCards: CombatCardPlacement
  defenderCards: CombatCardPlacement
  /**
   * Mirrors the wire's `Skirmish.splashTriggeredBy` — which sides destroyed (or attempted, via a
   * declined/withdrawn cloak check) at least one opposing unit in THIS skirmish's own Destroy
   * Units step.
   */
  splashTriggeredBy?: CombatBattleSide[]
}

/**
 * One active module shown in band 4's 2D strip. Kept as the `(race, type)` pair
 * `moduleMarkerFile` already keys on — never a resolved file path, because the on-disk names do
 * not match the wire's `ModuleType` members one-to-one (R&D's file is `goldmodule.*`).
 */
export interface ModuleRef {
  race: Race
  type: ModuleType
}

/** Something that helps or hinders one side in this battle, shown beside that player's name. */
export interface CombatEffect {
  id: string
  kind: 'buff' | 'debuff'
  /** Set for plain numbers, so that several of them can be added up. */
  attack?: number
  health?: number
  /** "+2 health", "Detector". */
  label: string
  /** The card, token, module, hero or order it comes from. */
  source: string
  /** What it still depends on, for one that does not simply count in every skirmish. */
  when?: string
  /** What the label leaves out. */
  note?: string
  card?: CardId
  guardToken?: boolean
}

// Pending decisions, splash and adaptive draw

/**
 * Mirrors the wire's `PendingBattleDecision` (`ui-console/src/core/model/view.ts:170-189`) — the
 * ONE player decision a battle is genuinely paused on, if any (`BattleFrame.pending`).
 *
 * ⚠⚠ **`CombatPendingSkirmishResolution` is FOUR CONCURRENT FACETS, not four alternatives.**
 */
export type CombatPendingDecision =
  | CombatPendingSkirmishResolution
  | CombatPendingRetreat
  | CombatPendingExcessLoss
  | CombatPendingForcedDestroy
  | CombatPendingInstallationSwap

/**
 * `RuleId.BTL_BG_130` (Step 7, `RESOLVE_SKIRMISHES`): the one skirmish at `skirmishIndex`
 * currently mid-resolution, and its concurrent pending sub-facets —
 * `PendingBattleDecision.java:49-54`.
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
   * `MapEntry<BattleSide, UnitId>[]`, collapsed to a partial record since `BattleSide` has
   * exactly two members).
   */
  awaitingCloakWithdrawal: Partial<Record<CombatBattleSide, string>>
  /**
   * `BTL-BG-210`: the side whose Spawn-Broodling-style ability triggered a forced casualty.
   *
   * ⚠⚠ **This field holds the ABILITY OWNER's side, not the actor.** The player who must
   * actually choose the casualty is that side's OPPONENT (`PendingBattleDecision.java:45-47`;
   * `decideChooseEndOfDestroyUnitsCasualty`'s own `NotYourTurn` guard,
   * `BattleDecider.java:2132`).
   */
  awaitingEndOfDestroyChoice: CombatBattleSide | null
  /**
   * The raw Step 7 ability pause, verbatim from the wire (engine `315ff9c`, the
   * skirmish-pipeline refactor). `awaitingEndOfDestroyChoice` is kept as the derived
   * `FORCED_DESTROY` view of this field so every existing reader keeps its exact meaning,
   * including the ability-owner-not-actor trap documented above.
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

/** `RuleId.BTL_BG_260` (Step 9): `side` picks which of their units over the area's limit are lost. */
export interface CombatPendingExcessLoss {
  '@kind': 'ExcessUnitLoss'
  side: CombatBattleSide
  requiredCount: number
}

/** `RuleId.BTL_BG_030` (Step 2, Leg Enhancements and others): the opponent of `abilityOwner` picks
 *  which of their units is destroyed. */
export interface CombatPendingForcedDestroy {
  '@kind': 'StartOfBattleForcedDestroy'
  abilityOwner: CombatBattleSide
}

/** `RuleId.INST_BW_050` (Step 9, Infest Command Center): `holder` may still swap in their base. */
export interface CombatPendingInstallationSwap {
  '@kind': 'InstallationSwapOffer'
  holder: CombatBattleSide
}

/**
 * Mirrors the wire's `TriggeredSplash` — one entry in `CombatState.triggeredSplash`, the
 * battle-scoped queue of splash-damage casualty obligations accumulated from trigger (Steps 4–7)
 * until Step 8 resolves it. Two variants: a triggered `Ability.Splash` card, looked up by id at
 * resolution time, or Nuke's own cardless extra-casualty obligation.
 */
export type CombatTriggeredSplash =
  | { '@kind': 'CardTriggered'; side: CombatBattleSide; card: CardId }
  | { '@kind': 'ExtraCasualty'; side: CombatBattleSide }

/**
 * Mirrors the wire's `AdaptiveStrategyDraw` — `CombatState.pendingAdaptiveDraw`: the two
 * Combat-card candidates `UseAdaptiveStrategy` drew, awaiting `ChooseAdaptiveStrategyCard` to
 * name which is actually played at `skirmishIndex`.
 *
 * ⚠ Carried verbatim.
 */
export interface CombatAdaptiveDraw {
  side: CombatBattleSide
  skirmishIndex: number
  candidateA: CardId
  candidateB: CardId
}

// The store's state

/**
 * The whole client-local combat state — wire-shaped, with exactly three deliberate deviations
 * from `BattleFrame` and no others, each marked below.
 *
 * Not mirrored, because nothing in the prototype reads them: `order`, `battleWideBonus`,
 * `mustPlayCardsFirstFaceUp`.
 */
export interface CombatState {
  /**
   * DEVIATION 1 — client-local: is the viewport showing? `<CombatViewport/>` is mounted
   * unconditionally and renders `null` on `false`.
   */
  open: boolean

  // --- mirrors BattleFrame, field for field ---

  /**
   * `BattleFrame.step`. Together with `awaiting` this **IS** the phase — wave 2 deliberately
   * adds no parallel `phase` concept beside it, because the store is wire-shaped so part two is
   * a projection swap.
   */
  step: CombatBattleStep
  /** `BattleFrame.awaiting` — which side owes the current step's input. */
  awaiting: CombatBattleSide | null
  /** `BattleFrame.planet` (renamed for readability; same value — a `PlanetId` as a bare string). */
  planetId: string
  /**
   * `BattleFrame.areaIndex` — **0-based, as the wire has it**. The printed board numbers areas
   * from 1, so the header displays `areaIndex + 1`.
   */
  areaIndex: number
  /** `BattleFrame.attacker` — PlayerId. */
  attacker: string
  /** `BattleFrame.defender` — PlayerId. */
  defender: string
  /** `BattleFrame.skirmishes` — one row each, in array order. */
  skirmishes: CombatSkirmish[]
  /**
   * `BattleFrame.pending` — the one player decision this battle is genuinely paused on, if any.
   *
   * `projectBattle` always supplies it (`null` when nothing is pending, never `undefined`).
   */
  pending?: CombatPendingDecision | null
  /**
   * `BattleFrame.battleWideDetector` — sides that have triggered a whole-battle Detector grant
   * (Observers/Scanner Sweep, `BTL-BG-030`), persisting across skirmishes unlike a Combat card's
   * own skirmish-scoped grant.
   */
  battleWideDetector?: CombatBattleSide[]
  /**
   * `BattleFrame.triggeredSplash` — every splash-damage casualty obligation accumulated so far
   * this battle, in wire order.
   */
  triggeredSplash?: CombatTriggeredSplash[]
  /**
   * `BattleFrame.pendingAdaptiveDraw` — `null` until a player uses Adaptive Strategy during Step
   * 6; set, the battle will not advance until `ChooseAdaptiveStrategyCard` answers it, with
   * `pending` `null` throughout (same silent-stall shape as splash).
   */
  pendingAdaptiveDraw?: CombatAdaptiveDraw | null

  /**
   * DEVIATION 2 — the viewer, which `BattleFrame` does not carry (`PlayerView.player` does).
   * `viewerBattleSide` derives 'viewer'|'opponent' from it; a viewer who is neither attacker nor
   * defender is a spectator and sees the ATTACKER on the right.
   */
  viewer: string

  // --- DEVIATION 3 — prototype fixtures, not yet on any frame ---

  /** Every unit in the battle, by id. */
  units: Record<string, CombatUnit>
  /**
   * Unit ids not yet assigned anywhere, per screen side.
   *
   * ⚠ In part two this stops being stored and becomes derived
   * (`BattleQuery.unassignedSupportCandidates`), which is why every consumer must go through
   * `selectStaging` rather than reading this field.
   *
   * ⚠ **The array identity is load-bearing.**
   */
  staging: Record<CombatSide, string[]>
  /** The viewer's real hand and the opponent's public hand COUNT. */
  hands: { viewer: CardId[]; opponentCount: number }
  /**
   * Band 4's active-module strip contents, per side. Hand-authored in the prototype;
   * deliberately NOT derived from `gameStore`.
   */
  modules: Record<CombatSide, ModuleRef[]>

  /** Bonuses and penalties from outside the skirmishes: cards in play, tokens, modules, heroes. */
  effects?: Record<CombatSide, CombatEffect[]>

  /**
   * DEVIATION 4 — **prototype-only**, added in wave 2. Which skirmish rows the attacker has
   * already clicked in `RESOLVE_SKIRMISHES`.
   *
   * ⚠ Row **indices** into `skirmishes`, not ids, and the array is unordered — treat it as a
   * set.
   */
  resolvedRows: number[]
}

// The two part-two seams — the ONLY constants in this file

/**
 * **The hot seat.** There is no server this iteration, yet the engine's real flow has the
 * ATTACKER acting in four of six turns while `EXAMPLE_BATTLE` deliberately makes the viewer the
 * DEFENDER. So one local user drives both sides: **control follows the phase; handedness never
 * moves.**
 */
export const COMBAT_HOTSEAT: boolean = true

/**
 * Which side places combat cards first in `PLACE_COMBAT_CARDS`.
 *
 * `CombatState` does not mirror `mustPlayCardsFirstFaceUp`, which is correct for the prototype —
 * but the phase machine must read the first placer from exactly one place.
 */
export const COMBAT_STEP6_FIRST_PLACER: CombatBattleSide = 'ATTACKER'
