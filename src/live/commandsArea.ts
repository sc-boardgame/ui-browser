/**
 * commandsArea — the pure classification + filtering logic behind the bottom-centre **Commands**
 * strip. This bar surfaces the commands that need NO board target at all — "pass mobilize step",
 * "draw research combat cards", "decline event cards" — as plain buttons. Everything with a
 * thing-on-the-board payload (a unit, a base, an order stack, a planet) is a click on that thing
 * instead; this module never lists those.
 *
 * Two independent pieces, deliberately kept separate:
 * 1. **`COMMANDS_AREA_TIERS`** — a hand-maintained, HAND-MAINTAINED-ON-PURPOSE allowlist of
 *   which command TYPES ever appear in this bar at all, and in which tier.
 * 2. **`promptedCommandTypes(view, seat)`** — the one piece of logic that doesn't already exist
 *   elsewhere: a SEAT-AWARE read of the view's top frame, deciding which Tier-1 types are
 *   "prompted" (auto-expanded) RIGHT NOW.
 */
import { topFrame } from 'sc-console/core'
import type {
  Command,
  CommandType,
  Frame,
  PickUpScenarioItem,
  PlayerId,
  PlayerView as WirePlayerView,
  ScenarioItem,
  UnitId,
} from 'sc-console/core'
import { regroupingTokenChoice } from './leadershipResolution'
import { specialResearchChoice } from './specialResearch'

// ── §1: the allowlist ────────────────────────────────────────────────────────────────────────

/**
 * Where a command type shows, if it shows at all. `'prompted'` = Tier 1, auto-expanded whenever
 * {@link promptedCommandTypes} says the current frame is naming this seat.
 */
export type CommandTier = 'prompted' | 'common'

/**
 * The full Tier-1/Tier-2 allowlist. **Everything not in this table is not shown** — an
 * allowlist, not a denylist, so a command type the engine adds tomorrow cannot silently appear
 * in a bar that has no idea how to render it.
 */
export const COMMANDS_AREA_TIERS: Readonly<Record<string, CommandTier>> = {
  // Research order sub-steps.
  PassResearchStep: 'prompted',
  DrawResearchCombatCards: 'prompted',
  ChooseSpecialResearchCapability: 'prompted',
  // Mobilize order close-out (MobilizeFrame).
  PassMobilizeStep: 'prompted',
  // Defend order close-out (DefendFrame): moving units in works like a Mobilize order.
  PassDefendMoveUnits: 'prompted',
  // Regrouping (RegroupingFrame).
  DeclineEventCards: 'prompted',
  UseProgressiveStrategy: 'prompted',
  // The Strategy family's remaining bend — the ONE deliberate bend of §1's "no editable aspect"
  // rule, scoped to this family alone. `DiscardCombatCards` is NOT admitted here; it keeps its
  // own console editor.
  UseSpecializedStrategy: 'prompted',
  // Planning (PlanningFrame) — Preemptive/Unexpected Action roster declines.
  DeclinePreemptiveAction: 'prompted',
  DeclineUnexpectedAction: 'prompted',
  // Setup (SetupFrame) — the ONE Setup command admitted: zero-field only. Every other Setup
  // command (ChooseFaction, PlacePlanet, PlaceZAxisRoute, PlaceBase, UsePreemptiveAction,
  // UseUnexpectedAction) stays excluded — see below.
  DeclineBasePlacement: 'prompted',
  // Tier 2 — common but rare. No target to pick (`groupBy: []`): one revealed order, one granting
  // card.
  UseDoubleTime: 'common',
}

/**
 * Every OTHER command type, with why it stays out of {@link COMMANDS_AREA_TIERS} — the
 * deliberate- absence half of the allowlist. `commandsArea.test.ts`'s drift alarm asserts
 * `ALL_COMMAND_TYPES` is fully covered by the union of this and `COMMANDS_AREA_TIERS`, so an
 * engine command neither table has ever seen fails a test instead of silently doing nothing.
 */
export const EXCLUDED_COMMAND_TYPES: Readonly<Record<string, string>> = {
  // Setup / order-placement UIs of their own — none of these is the admitted zero-field
  // `DeclineBasePlacement`. `PlaceBase` itself is listed once, below, under "map gesture" (it's
  // already a Setup area-click gesture, `matchPlaceBase`/`handleSetupAreaClick`).
  ChooseFaction: 'Setup UI of its own — not the admitted zero-field DeclineBasePlacement',
  PlacePlanet: 'Setup UI of its own',
  PlaceZAxisRoute: 'Setup UI of its own',
  UsePreemptiveAction: 'Planning order-placement UI of its own (mirrors PlaceOrder)',
  UseUnexpectedAction: 'Planning order-placement UI of its own (mirrors PlaceOrder)',

  // Map gestures (parts one and prior iterations) — a board target, so a click, never a button.
  MoveUnit: 'map gesture — unit drag (part one, Stream A)',
  TransportUnit: 'map gesture — unit drag across a route (part one, Stream A)',
  LiftBase: 'map gesture — draggable base marker (part one, Stream C)',
  UseRecall:
    'map gesture (part one, Stream C) — NOT excluded via spec.phase (doc 07 §3.4): its ' +
    "spec declares phase 'combat' but it is genuinely MobilizeFrame-gated",
  RevealOrder: 'map gesture — order-stack click (already shipped, hookup Phase 3)',
  PlaceOrder: 'map gesture — planet click (already shipped, hookup Phase 3)',
  PlaceBase: 'map gesture — Setup area click (already shipped, hookup Phase 3)',

  // Already has a proper map/HUD integration — decision 2: no bar entry, no banner either.
  ExecuteOrder: 'already a map gesture — order-stack click follow-up (decision 2, doc 07 §4(a))',
  ExecuteOrderRemovingToken: 'the same order-stack click, beside ExecuteOrder',
  TakeEventCardOption:
    'already a map gesture — order-stack click follow-up (decision 2, doc 07 §4(a))',

  // The Build overlay owns these outright — `PassBuildStep` already has its own Next-step
  // button, so excluding it cannot strand a player.
  PassBuildStep: 'Build overlay owns it — Next-step button (Iteration 5 doc 09 §2)',
  BuildWorkers: 'Build overlay owns it',
  BuildTransport: 'Build overlay owns it',
  BuildUnit: 'Build overlay owns it',
  BuildBase: 'Build overlay owns it',
  PurchaseBuildingOrModule: 'Build overlay owns it',

  // The scenarios (engine BW14).
  ChooseScenarioEventCards: 'picker UI of its own (hud/setup/ScenarioEventCardSelect.tsx)',
  PickUpScenarioItem: 'a one-line request of its own ({@link itemPickUps}), a button per unit type',
  RepairBunker: 'the decision panel, beside the special Research order it belongs to',

  // Editable-aspect commands. `DiscardCombatCards` is explicitly NOT part of that bend — the
  // decision names it by name as the one that stands alone, still routed through its own console
  // editor (`CardSetEditor`) via the ordinary `openConfirmFor` path.
  PlaceStartingForces:
    "editable aspect ('areaList') — has its own gesture-owned row, StartingForcesConfirmRow, in " +
    'this bar (doc 05 §5), not a plain candidate button',
  PurchaseTechnology: "editable aspect ('payment') — part three's Technology overlay (doc 10)",
  PlayEventCard:
    "editable aspect ('eventCardResolution') — has its own gesture-owned row, " +
    'EventCardOptionsRow, in this bar, scoped to the card selected in the event-card tray ' +
    '(hud/event/EventCardTray.tsx; iteration 11 doc 01 §2.2), not a plain candidate button',
  // Accelerated Progress's second half (rulesEngine cf028d6 —
  // `EventCardDecider.decideResolveDrawnEventCard`, `EventCardDecider.java:386`): the engine
  // parks a mid-resolution drawn card at `EventCardLocation.DrawnForImmediateExecution` and this
  // command is the only legal way to finish it.
  ResolveDrawnEventCard:
    "editable aspect ('eventCardResolution') — Accelerated Progress's continuation of " +
    "PlayEventCard (rulesEngine cf028d6); shares its sibling's gesture-owned row, " +
    'EventCardOptionsRow in this bar, scoped to the drawn card shown in the event-card tray ' +
    '(iteration 11 doc 01 §2.2), not a plain candidate button',
  // Still excluded, and still NOT the Strategy-family bend: a `COMMANDS_AREA_TIERS` entry means
  // "submit a legal candidate VERBATIM as a plain button", and the engine's canonical offer is
  // his lowest-`CardId` cards (`LegalCommandGenerator.legalDiscardCombatCards`) — a button that
  // pitched three cards the player never chose.
  DiscardCombatCards:
    "editable aspect ('cardSet') — has its own gesture-owned row, " +
    'DiscardHandCardsRow, in this bar, composed by clicking cards in the hand (never a plain ' +
    'candidate button); the console CardSetEditor remains as the general editor',
  // `UseIndustrialStrategy` briefly lived in `COMMANDS_AREA_TIERS` alongside
  // `UseSpecializedStrategy`, under the same Strategy-family bend — but unlike
  // `UseSpecializedStrategy`'s cardSet, its editable aspect IS a payment, and a payment belongs
  // on the overlay's Strategy page like every other payment command, not as a second bend of
  // this bar's own rule.
  UseIndustrialStrategy:
    "has an editable payment; staged and submitted on the overlay's Strategy " +
    'page, doc 11 §2–§4',
  // No `editable` aspect at all — it only ever landed in Tier 1 alongside its three
  // Strategy-family siblings. The overlay's Strategy page renders its own Decline button next to
  // `UseIndustrialStrategy`'s Pay button; a bar entry here would be a second, duplicate Decline
  // for the same choice.
  DeclineStrategyChoice:
    "duplicate of the overlay's Strategy page Decline button, doc 11 §3 — one " +
    'Decline surface, not two',

  // Moved to entity clicks — no destroy buttons anywhere in this bar.
  DestroyUnit:
    'moved to entity clicks (doc 08) — clicking the unit opens the chooser with a Destroy row',
  DestroyBase: 'moved to entity clicks (doc 08)',
  DestroyTransport: 'moved to entity clicks (doc 08)',

  // BattleFrame (combat) — a dedicated combat UI is planned separately; every one of these 25
  // command types is excluded, deliberately listed by NAME rather than by `spec.phase ===
  // 'combat'`.
  PairSkirmish: 'BattleFrame — combat UI planned separately',
  UnpairSkirmish: 'BattleFrame — combat UI planned separately',
  ConfirmArrangement: 'BattleFrame — combat UI planned separately',
  AssignSupport: 'BattleFrame — combat UI planned separately',
  UnassignSupport: 'BattleFrame — combat UI planned separately',
  ConfirmSupport: 'BattleFrame — combat UI planned separately',
  PlaceStandardCard: 'BattleFrame — combat UI planned separately',
  PlaceReinforcementCard: 'BattleFrame — combat UI planned separately',
  PlaceCombatCardFromDeck: 'BattleFrame — combat UI planned separately',
  UnplaceCombatCard: 'BattleFrame — combat UI planned separately',
  ConfirmCardPlacement: 'BattleFrame — combat UI planned separately',
  ResolveSkirmish: 'BattleFrame — combat UI planned separately',
  ChooseSkirmishTarget: 'BattleFrame — combat UI planned separately',
  Retreat: 'BattleFrame — has its own map gesture instead (part one, Stream B — retreat drag)',
  PassStartOfBattleAbilities: 'BattleFrame — the combat viewport owns it (step 2 ability cards)',
  UseStartOfBattleAbility: 'BattleFrame — the combat viewport owns it (step 2 ability cards)',
  UseConsume: 'BattleFrame — combat UI planned separately',
  WithdrawCloakedUnit: 'BattleFrame — combat UI planned separately',
  DeclineCloakWithdrawal: 'BattleFrame — combat UI planned separately',
  ChooseEndOfDestroyUnitsCasualty: 'BattleFrame — combat UI planned separately',
  ChooseSplashCasualty: 'BattleFrame — combat UI planned separately',
  UseEventCardStartOfBattleAbility:
    'BattleFrame — the combat viewport owns it (step 2 ability cards)',
  UseRetreatEventCard: 'BattleFrame — combat UI planned separately',
  UseAdaptiveStrategy: 'BattleFrame — combat UI planned separately',
  ChooseAdaptiveStrategyCard: 'BattleFrame — combat UI planned separately',

  // ── Brood War (engine BW2–BW10.10) ──
  // Every one of the 33 commands the engine's expansion adds.
  //
  // This table's job is only to say that the BAR does not own them, and to keep the drift alarm
  // honest about it.
  //
  // A reason that has stopped being true is exactly the drift the alarm above cannot catch — the
  // same discipline `PlayEventCard`'s and `DiscardCombatCards`'s own notes record.

  // Setup / Planning surfaces of their own, mirroring their base-game counterparts above.
  ChooseLeadershipCard:
    'picker UI of its own — hud/setup/LeadershipSelect.tsx owns every stage: ' +
    "Stage I at Setup and Stage II/III at Regrouping's CHOOSE_LEADERSHIP_CARDS step",
  PlaceInstallation:
    'map gesture — the owed token dragged from its staging tile onto a lit area, or a tap on ' +
    'that area (hud/installation/InstallationStaging.tsx); Setup and Regrouping alike',
  UseDefendOrder:
    'a planet click\'s order chooser picks "Defend order", then the Defend token is dragged ' +
    "from its staging tile onto (or a tap on) one of that planet's lit areas (hud/staging/DefendOrderStaging.tsx)",
  MoveUnitForDefend:
    'map gesture — unit drag into the defended area (UNIT_DROP_MATCHERS, matchDefendUnitDrop)',
  TransportUnitForDefend:
    'map gesture — unit drag across a route into the defended area (matchDefendUnitDrop)',

  // Build/Mobilize overlays own these, exactly as they own their base-game counterparts.
  BuildUnitOntoLeadershipCard:
    'build-cart unit dragged onto the Leadership card in the own in-play panel ' +
    '(hud/inplay/PlayerInPlayPanel.tsx)',
  MoveUnitsFromLeadershipCard:
    'map gesture — the held-units tile dragged from the in-play panel onto an area ' +
    "(hud/inplay/PlayerInPlayPanel.tsx); console editable aspect ('unitList') stays",

  DeclineOrderRevealReaction:
    'order-reveal reaction window — belongs beside the reveal it answers, not a bare button',
  UseMaelstromReaction: 'order-reveal reaction window — names a play-area Technology card',
  UseConclaveFleetReaction:
    'map gesture — the held-units tile dragged from the in-play panel onto a base area ' +
    "(hud/inplay/PlayerInPlayPanel.tsx); console editable aspect ('unitList') stays",

  // Regrouping — the hero and Leadership-card windows.
  PlaceHero: 'map gesture — the hero staging tile dragged onto an area (hud/hero/HeroStaging.tsx)',
  RespawnHero:
    'map gesture — the hero staging tile dragged onto an area (hud/hero/HeroStaging.tsx)',
  DeclineHeroRespawn:
    "the hero staging panel's Decline button, beside RespawnHero (hud/hero/HeroStaging.tsx)",
  ResearchFreeHeroTechnology:
    'belongs on the Technology overlay beside PurchaseTechnology (doc 10)',
  DeclineFreeHeroTechnology:
    'belongs beside ResearchFreeHeroTechnology, so there is one place to say yes or no',
  SearchCombatDeck:
    'a card CHOICE from the draw pile — a card surface, never a plain candidate button',
  ChooseRegroupingResourceTokens:
    'composed split, not a candidate button — CommandsArea.tsx renders its own ' +
    'RegroupingTokensRow over the offered cap (live/leadershipResolution.ts)',
  Forfeit: 'never offered — an entry of the menu (hud/top/ForfeitEntry.tsx)',
  Undo: 'never offered — a button beside the menu (hud/top/UndoButton.tsx)',
  MoveFactionChoice: 'never offered — the server sends it for AI seats',
  TakeOwedResourceTokens: 'composed split, in the same row as ChooseRegroupingResourceTokens',
  UndepleteResourceCards:
    'editable aspect (a resource-card set) — belongs on a resource-card surface',
  UseWarpGateRelocation: "editable aspect ('unitList') — units plus a destination area",
  DeclineWarpGateRelocation:
    'belongs beside UseWarpGateRelocation, so there is one place to say yes or no',

  // HeroRetaliationFrame — its OWN frame, not a `BattleFrame`, and deliberately not labelled as one:
  // the engine pushes it from every unit-destruction site (combat, Scourge, Sacrifice, Consume, a
  // voluntary destroy, a Build order's destroy cost), so it can be open with no battle at all.
  ChooseHeroRetaliationTarget:
    'HeroRetaliationFrame — its own frame, reachable outside a battle; needs a target picker',
  DeclineHeroRetaliation: 'HeroRetaliationFrame — belongs beside ChooseHeroRetaliationTarget',

  // BattleFrame — the ten Brood War battle commands, same treatment as the 25 above.
  UseGuardToken: 'BattleFrame — combat UI planned separately (Step 2, Defend order)',
  UseHeroStartOfBattleAbility: 'BattleFrame — combat UI planned separately (Step 2, heroes)',
  ChooseStartOfBattleForcedDestroyTarget:
    'BattleFrame — combat UI planned separately (Step 2, forced destroy)',
  UseDefensiveModule: 'BattleFrame — combat UI planned separately (Step 5, Defensive module)',
  ChooseCollateralDamageTarget:
    'BattleFrame — combat UI planned separately (Step 7, Collateral Damage)',
  ChooseForcedDestroyTarget: 'BattleFrame — combat UI planned separately (Step 7, forced destroy)',
  UseRecharge: 'BattleFrame — combat UI planned separately (Step 7, Recharge)',
  DeclineRecharge: 'BattleFrame — combat UI planned separately (Step 7, Recharge)',
  DestroyExcessUnits: 'BattleFrame — answered in the battle window (Step 9, excess units)',
  UseInfestCommandCenterSwap:
    'BattleFrame — combat UI planned separately (Step 9, Infest Command Center)',
  DeclineInfestCommandCenterSwap:
    'BattleFrame — combat UI planned separately (Step 9, Infest Command Center)',

  // ── Brood War, continued (engine BW10.11–BW11; ui-console #21/#22) ──
  // The remaining Stage II and all Stage III Leadership cards, plus the Brood War Event cards'
  // own commands — 13 more, same one honest reason as the block above (no Brood War surface on
  // the map/HUD yet; every one is reachable through the console panel's `COMMAND_SPECS`), each
  // still naming the surface it will need.
  BuildFreeWorker: 'Build overlay owns it — a BuildWorkers of one, free (Make Do With Little)',
  BuildFreeTransport:
    'Build overlay owns it — a BuildTransport onto a route, free (Make Do With Little)',
  PlaceConquestPointToken:
    'map gesture — an owed token dragged from its staging tile onto a lit area, or a tap ' +
    'on that area (hud/staging/ConquestPointTokenStaging.tsx; Tactical Mastery)',
  RotateOrderStack: 'map gesture — an order-stack click, like RevealOrder (Khala Devotee)',
  DeclineOrderStackRotation:
    'belongs beside RotateOrderStack, so there is one place to say yes or no',
  PlaceFreeLeadershipUnit:
    'map gesture — a friendly area click with a unit type to pick (Scorched Earth Policy)',
  ChoosePsiDisruptorPlanet:
    'map gesture — a planet click (Psi-Disruptor), liveGestures.handlePlanetClick',
  RetreatFromPsiDisruptor:
    'map gesture — a unit drag off the chosen planet, like Retreat (matchPsiDisruptorRetreatDrop)',
  UseReturnToAiur:
    'editable aspect (a route set, plus own transports to destroy first) — a route-picking surface',
  UseUltimateSacrifice:
    'map gesture — a unit click, then an area click (live/ultimateSacrifice.ts)',
  DeclineBonusOrderPlacement:
    'Planning order-placement UI of its own — belongs beside PlaceOrder (The Will Of The Conclave)',
  UseDesperateMeasures:
    'names a play-area Event card and a revealed gold order — belongs on the event-card tray',
  UseSubtlePlanning:
    'names a play-area Event card — belongs on the event-card tray beside the Leadership picker',
}

// ── §1b: the decision panel — commands with no board surface yet ──
// Every command below is still listed in {@link EXCLUDED_COMMAND_TYPES} (the bar's tiers do not
// own it), but until it has a gesture of its own it is answered from the Commands area's
// decision panel: one heading per command type, one button per candidate the server offers,
// submitted verbatim.

/** Command type → the decision panel's heading for it. A Use/Decline pair shares one heading. */
export const DECISION_PANEL_COMMANDS: Readonly<Record<string, string>> = {
  // Planning
  UsePreemptiveAction: 'Preemptive Action: place an extra order',
  UseUnexpectedAction: 'Unexpected Action: place an extra order',
  DeclineBonusOrderPlacement: 'The Will of the Conclave: bonus order',
  UseSubtlePlanning: 'Subtle Planning',
  // Execution
  DeclineOrderRevealReaction: 'React to the revealed order',
  UseMaelstromReaction: 'React to the revealed order',
  RotateOrderStack: 'Khala Devotee: rotate an order stack',
  DeclineOrderStackRotation: 'Khala Devotee: rotate an order stack',
  UseDesperateMeasures: 'Desperate Measures',
  BuildFreeWorker: 'Make Do With Little: free build',
  BuildFreeTransport: 'Make Do With Little: free build',
  PlaceFreeLeadershipUnit: 'Scorched Earth Policy: place a free unit',
  UseReturnToAiur: 'Return to Aiur',
  UseWarpGateRelocation: 'Warp Gate: relocate units',
  DeclineWarpGateRelocation: 'Warp Gate: relocate units',
  // Heroes
  ChooseHeroRetaliationTarget: 'Hero retaliation',
  DeclineHeroRetaliation: 'Hero retaliation',
  ResearchFreeHeroTechnology: 'Free hero technology',
  DeclineFreeHeroTechnology: 'Free hero technology',
  SearchCombatDeck: 'Search your combat deck for a card',
  // Scenarios
  RepairBunker: 'Bunker repair',
  // Regrouping
  UndepleteResourceCards: 'Undeplete resource cards',
}

/**
 * Commands answered by a board gesture rather than a button, and the line that tells the player
 * which gesture. Shown in the Commands area while `legal` offers the type, so a decision that has
 * moved onto the map still says what is owed.
 */
export const BOARD_GESTURE_HINTS: Readonly<Record<string, BoardGestureHint>> = {
  ChoosePsiDisruptorPlanet: {
    title: 'Psi-Disruptor',
    sub: 'Choose a planet with your units. Opponents there retreat.',
  },
  RetreatFromPsiDisruptor: {
    title: 'Psi-Disruptor',
    sub: 'Drag a unit to a lit area. All your units there retreat with it.',
  },
}

export interface BoardGestureHint {
  title: string
  sub: string
}

/** The {@link BOARD_GESTURE_HINTS} lines for the types `legal` offers, in table order. */
export function boardGestureHints(legal: readonly Command[]): BoardGestureHint[] {
  const offered = new Set(legal.map((c) => c['@type']))
  return Object.entries(BOARD_GESTURE_HINTS)
    .filter(([type]) => offered.has(type as CommandType))
    .map(([, hint]) => hint)
}

/** One heading of the decision panel and the server candidates it offers. */
export interface DecisionPanelGroup {
  title: string
  candidates: Command[]
}

/** Narrow `legal` to the decision panel's groups, in `legal` order. Pure; selects, never builds. */
export function decisionPanelGroups(legal: readonly Command[]): DecisionPanelGroup[] {
  const groups = new Map<string, DecisionPanelGroup>()
  // With custom rules a player can have a turn left but no order to place.
  const outOfOrders = !legal.some((cmd) => cmd['@type'] === 'PlaceOrder')
  for (const cmd of legal) {
    const title =
      cmd['@type'] === 'DeclineBonusOrderPlacement' && outOfOrders
        ? 'No order left to place'
        : DECISION_PANEL_COMMANDS[cmd['@type']]
    if (title === undefined) continue
    let group = groups.get(title)
    if (!group) {
      group = { title, candidates: [] }
      groups.set(title, group)
    }
    group.candidates.push(cmd)
  }
  return [...groups.values()]
}

/** One item a unit of yours can take, with one command per kind of unit that can carry it. */
export interface ItemPickUp {
  item: ScenarioItem
  commands: PickUpScenarioItem[]
}

/** The items `legal` lets this seat pick up. Units of one type are alike, except a hero. */
export function itemPickUps(
  legal: readonly Command[],
  isHero: (unit: UnitId) => boolean,
): ItemPickUp[] {
  const items = new Map<ScenarioItem, Map<string, PickUpScenarioItem>>()
  for (const cmd of legal) {
    if (cmd['@type'] !== 'PickUpScenarioItem') continue
    const carriers = items.get(cmd.item) ?? new Map<string, PickUpScenarioItem>()
    const kind = `${cmd.unit.type}:${isHero(cmd.unit)}`
    if (!carriers.has(kind)) carriers.set(kind, cmd)
    items.set(cmd.item, carriers)
  }
  return [...items].map(([item, carriers]) => ({ item, commands: [...carriers.values()] }))
}

// ── §2: promptedCommandTypes — the one genuinely new piece of logic ──

const EMPTY_PROMPTED: ReadonlySet<CommandType> = new Set()

/**
 * Which Tier-1 command types the CURRENT top frame is prompting THIS seat for, right now — a
 * seat-aware read of server-provided state, never a rule.
 *
 * Keyed on `topFrame(view)['@kind']` — SERVER TRUTH — never on `COMMAND_SPECS[type].phase`.
 */
export function promptedCommandTypes(
  view: WirePlayerView,
  seat: PlayerId,
): ReadonlySet<CommandType> {
  const frame: Frame | undefined = topFrame(view)
  if (!frame) return EMPTY_PROMPTED
  const result = new Set<CommandType>()
  switch (frame['@kind']) {
    case 'SetupFrame':
      if (frame.pendingBaseDecision?.player === seat) result.add('DeclineBasePlacement')
      break
    case 'PlanningFrame':
      if (frame.pendingPreemptiveActionChoices.includes(seat)) result.add('DeclinePreemptiveAction')
      if (frame.pendingUnexpectedActionChoices.includes(seat)) result.add('DeclineUnexpectedAction')
      break
    case 'ResearchFrame':
      if (frame.order.owner === seat) {
        if (frame.step === 'SPECIAL_CAPABILITY') result.add('ChooseSpecialResearchCapability')
        else result.add('PassResearchStep')
        if (frame.step === 'COMBAT_CARDS') result.add('DrawResearchCombatCards')
      }
      break
    case 'MobilizeFrame':
      // A MobilizeFrame has no "pending" field at all — the frame's own existence, for its
      // owner, IS the prompt.
      if (frame.order.owner === seat) result.add('PassMobilizeStep')
      break
    case 'DefendFrame':
      if (frame.player === seat) result.add('PassDefendMoveUnits')
      break
    case 'RegroupingFrame':
      // `DeclineEventCards` has no roster to check against — the step alone is the signal;
      // `legal` has already decided whether THIS seat still owes the decision.
      if (frame.step === 'PLAY_EVENT_CARDS') result.add('DeclineEventCards')
      if (frame.pendingStrategyChoices.includes(seat)) {
        result.add('UseProgressiveStrategy')
        result.add('UseSpecializedStrategy')
      }
      break
    default:
      // ExecutionFrame/BuildFrame/BattleFrame/GameOverFrame: no Tier-1 command types are ever
      // prompted by these frames in this bar (Build has its own Next-step button; Execution/Battle
      // are excluded outright — see EXCLUDED_COMMAND_TYPES).
      break
  }
  return result
}

// ── §3: commandsAreaEntries — narrow `legal` to what this bar shows ──

export interface CommandsAreaEntries {
  /** Tier 1 — auto-expanded, shown whenever non-empty. */
  prompted: Command[]
  /** Tier 2 — shown only once the "Commands ▲" toggle is clicked. */
  common: Command[]
}

/**
 * Filter `legal` down to what the Commands area shows, split by tier. Every entry returned is a
 * command straight out of `legal`, unmodified — this function only ever SELECTS, never
 * constructs.
 */
export function commandsAreaEntries(
  legal: readonly Command[],
  promptedTypes: ReadonlySet<CommandType>,
): CommandsAreaEntries {
  const prompted: Command[] = []
  const common: Command[] = []
  // sc-boardgame/ui-browser#90: when a purchased card can be taken to hand, the whole
  // SPECIAL_CAPABILITY choice moves to the card picker and its own Confirm/Decline row
  // (`specialResearch.ts`), so none of its candidates is a plain button here.
  const researchCardPick = specialResearchChoice(legal) !== null
  // The tokens to split are asked first, before the Event cards (`useEventCardHand` agrees).
  const splitsTokens = regroupingTokenChoice(legal) !== null
  // With no unit left to move in, the Defend order finishes by itself (`autoFinishDefendOrder`).
  const defendMoves = legal.some(
    (c) => c['@type'] === 'MoveUnitForDefend' || c['@type'] === 'TransportUnitForDefend',
  )
  for (const cmd of legal) {
    if (splitsTokens && cmd['@type'] === 'DeclineEventCards') continue
    if (researchCardPick && cmd['@type'] === 'ChooseSpecialResearchCapability') continue
    if (!defendMoves && cmd['@type'] === 'PassDefendMoveUnits') continue
    const tier = COMMANDS_AREA_TIERS[cmd['@type']]
    if (tier === 'prompted') {
      if (promptedTypes.has(cmd['@type'])) prompted.push(cmd)
    } else if (tier === 'common') {
      common.push(cmd)
    }
  }
  return { prompted, common }
}

// ── §4: visibility ──

export interface CommandsAreaVisibility {
  /** Whether the bar exists on screen at all. */
  visible: boolean
  /** Whether the "Commands ▲" toggle itself should render. */
  tier2Available: boolean
}

/**
 * Pure extraction of doc 07 §5's visibility rule, kept out of the component per the repo's
 * standing preference for a pure policy function over a component-level decision.
 */
export function commandsAreaVisibility(entries: CommandsAreaEntries): CommandsAreaVisibility {
  return {
    visible: entries.prompted.length > 0 || entries.common.length > 0,
    tier2Available: entries.common.length > 0,
  }
}
