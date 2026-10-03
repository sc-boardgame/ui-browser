// Base-ruleset defaults for the wire shapes the Brood War arc (engine `0e05081`) widened.
//
// Every field here exists on the wire under BOTH rulesets — the server's codec never omits a
// field, so a `PlayerView` from a base game carries them all as empties. Nothing in a base game
// ever populates them, though, which makes spelling them out in each fixture four to nine lines
// of noise that only says "still base game". Spread these instead; a fixture that genuinely
// exercises a Brood War field overrides it after the spread.
//
// Deliberately untyped against `sc-console/core`: these are spread into object literals that are
// already checked against the real types at their use sites, so re-declaring the types here would
// only add a second thing to keep in sync.

/** `Player`'s five Brood War fields (`armedLeadershipCards`: BW11's later-phase Stage III cards). */
export const BASE_RULESET_PLAYER = {
  resourceTokens: [],
  chosenLeadershipCards: [],
  leadershipCardsInPlayArea: [],
  specialOrderPool: [],
  armedLeadershipCards: [],
}

/**
 * `GameState`'s Brood War maps: board installations (BW4), guard tokens (BW6), Tactical Mastery's
 * conquest-point tokens (BW10.12) and Return To Aiur's transport immunity (BW11).
 */
export const BASE_RULESET_STATE = { installations: [], guardTokens: [], conquestPointTokens: [], transportImmunity: [] }

/** `Frame.ExecutionFrame`'s four Brood War fields, including the D12 reaction roster. */
export const BASE_RULESET_EXECUTION = {
  pendingOrderRevealReactions: [],
  starTreatedAsSpecial: false,
  rechargeDepletedThisPhase: [],
  maelstromBlockers: [],
}

/**
 * `Frame.PlanningFrame`'s three Brood War fields: `DEF-BW-050`'s once-per-phase Defend order, Khala
 * Devotee's end-of-Planning order-stack rotation roster (BW10.13) and The Will Of The Conclave's
 * doubled placers (BW11).
 */
export const BASE_RULESET_PLANNING = {
  usedDefendOrderThisPhase: [],
  pendingOrderStackRotationChoices: [],
  doubleOrderPlacers: [],
}

/** `Frame.BuildFrame`'s two Brood War fields (`freeBuildUsed`: Make Do With Little, BW10.11). */
export const BASE_RULESET_BUILD = { builtThisOrder: [], freeBuildUsed: false }

/** `Frame.MobilizeFrame`'s two Brood War fields (the Assist and Offensive modules). */
export const BASE_RULESET_MOBILIZE = {
  assistModuleUsedThisOrder: false,
  offensiveModuleTransportsUsedThisOrder: [],
}

/** `Frame.BattleFrame`'s four Brood War fields. */
export const BASE_RULESET_BATTLE = {
  guardTokenHealthBonus: [],
  heroBattleWideBonus: [],
  defensiveModuleUsed: false,
  triggeredCollateralDamage: [],
}

/**
 * `Frame.RegroupingFrame`'s thirteen Brood War fields — every one of them a roster the engine will not
 * advance the step past until it is drained, which is why a client that renders none of them
 * cannot explain why a Brood War Regrouping phase has stopped.
 */
export const BASE_RULESET_REGROUPING = {
  pendingLeadershipChoice: null,
  pendingResourceTokenChoices: [],
  pendingUndepleteChoices: [],
  pendingWarpGateRelocationChoices: [],
  pendingHeroPlacements: [],
  pendingFreeHeroResearch: [],
  pendingHeroRespawn: [],
  pendingCombatDeckSearch: [],
  pendingInstallationDecision: null,
  // Stage III Leadership cards (BW11) — all four gate Step 5 -> Step 6.
  pendingFreeUnitPlacement: null,
  pendingPsiDisruptor: null,
  leadershipCardsRevealedThisPhase: [],
  pendingLeadershipCardResolutions: [],
}

/**
 * `PendingBattleDecision.SkirmishResolution`'s two Brood War fields. `awaitingAbilityChoice`
 * REPLACED `awaitingEndOfDestroyChoice` (engine `315ff9c`): all of Step 7's ability pauses park in
 * one slot now, tagged by which keyword stopped it. The old field's only meaning is this slot with
 * `kind: 'FORCED_DESTROY'`.
 */
export const BASE_RULESET_SKIRMISH_RESOLUTION = {
  awaitingAbilityChoice: null,
  awaitingRechargeChoice: null,
}

/** The Step 7 pause that means what `awaitingEndOfDestroyChoice: side` used to mean. */
export function forcedDestroyPause(side: 'ATTACKER' | 'DEFENDER', abilityIndex = 0) {
  return { kind: 'FORCED_DESTROY', side, abilityIndex }
}

/**
 * `Skirmish`'s two Brood War fields — whether this skirmish's cards are face-up, and (BW11) each
 * side's front-line final health as revealed (empty before the reveal).
 */
export const BASE_RULESET_SKIRMISH = { cardsRevealed: false, revealedFinalHealth: [] }
