/**
 * commandsArea — the pure classification + filtering logic behind the bottom-centre **Commands**
 * strip (Iteration 6, Stream E, `docs/agents/tasks/iteration6/07-commands-area.md`). This bar
 * surfaces the commands that need NO board target at all — "pass mobilize step", "draw research
 * combat cards", "decline event cards" — as plain buttons. Everything with a thing-on-the-board
 * payload (a unit, a base, an order stack, a planet) is a click on that thing instead (doc 07 §1,
 * README §5's governing principle); this module never lists those.
 *
 * Two independent pieces, deliberately kept separate (doc 07 §3.3's "one genuinely new piece of
 * logic" vs. the plain allowlist):
 *
 *  1. **`COMMANDS_AREA_TIERS`** — a hand-maintained, HAND-MAINTAINED-ON-PURPOSE allowlist of which
 *     command TYPES ever appear in this bar at all, and in which tier. Not derived from
 *     `COMMAND_SPECS.phase` (doc 07 §3.4: `UseRecall` is declared `phase: 'combat'` but is
 *     genuinely a `MobilizeFrame` movement command — keying exclusion on `phase` would silently
 *     misclassify it). `EXCLUDED_COMMAND_TYPES` is the deliberate-absence half of the same
 *     allowlist, so `commandsArea.test.ts`'s drift alarm can assert every `ALL_COMMAND_TYPES`
 *     entry is accounted for one way or the other — an engine command the table has never seen
 *     must fail a test, not silently appear (or silently vanish) in a bar that doesn't know how to
 *     render it.
 *  2. **`promptedCommandTypes(view, seat)`** — the one piece of logic that doesn't already exist
 *     elsewhere (doc 07 §3.3): a SEAT-AWARE read of the view's top frame, deciding which Tier-1
 *     types are "prompted" (auto-expanded) RIGHT NOW. This is presentation, never legality — every
 *     command this bar ultimately shows still comes out of `liveStore.legal` and is submitted
 *     verbatim (`commandsAreaEntries` only ever narrows `legal`, never invents a candidate).
 *
 * Lives in `src/live/` rather than beside `src/console/contextBanner.ts` (which reads the same
 * frame fields for a different, unrelated purpose — the human-readable "why" banner) because the
 * import boundary forbids it: `live/**` may import `console/**` only for
 * `consoleStore`/`connectionConfig` (`importBoundary.test.ts` rule 1), and `console/**` may not
 * import `live/**` at all. There is no shared directory the two banners could both live in short of
 * an upstream change to `sc-console/core` — not attempted here (doc 07 §3.3).
 *
 * BUILT IN M11 (doc 07 §4(b), README §5 decision 4): `UseIndustrialStrategy` and
 * `UseSpecializedStrategy` were originally BOTH admitted here as the one deliberate bend of §1's
 * "no `editable` aspect" rule for the Strategy family — see the CORRECTION below for why
 * `UseIndustrialStrategy` moved back out. `UseSpecializedStrategy` keeps the bend: it gets a small
 * in-bar card-set menu (`live/hud/CommandsArea.tsx`'s `StrategyCardSetRow`, reusing
 * `sc-console/core`'s pure `recoverableCardChoices`/`withCards`, the same helpers `CardSetEditor.tsx`
 * drives) and submits through `liveGestures.submitStrategyChoice`, a verbatim-submit path that —
 * unlike the general `submitAndReport` — does NOT redirect an editable-aspect command to the console
 * confirm/editor flow (see that function's own doc comment for why `submitAndReport` itself could
 * not be reused unmodified).
 *
 * ### CORRECTION (iteration6 integration fix — two-surfaces defect) — `UseIndustrialStrategy` and
 * `DeclineStrategyChoice` moved back OUT of this bar
 *
 * M11 landed before part three's Stream I (doc 11) was integrated alongside it, and the two turned
 * out to disagree about who owns `UseIndustrialStrategy`/`DeclineStrategyChoice`:
 *  - `hud/build/BuildingModal.tsx`'s `'STRATEGY'` page (doc 11 §2–§4) ALSO renders a Pay button
 *    (`submitUseIndustrialStrategyPayment`, which composes an exact payment from staged workers)
 *    and a Decline button for the SAME two command types, and doc 05's acceptance checklist pins
 *    that page as offering "Pay and Decline" — so the bar's copies were pure duplicates: two
 *    Decline buttons on screen at once, and two independent submit paths for
 *    `UseIndustrialStrategy` (this bar's bare verbatim submit of the engine's canonical payment vs.
 *    the overlay's composed one — the former happens to be legal too, since the offered candidate's
 *    canonical payment already equals the printed cost exactly, but shipping two live paths to the
 *    same command is the defect regardless of whether both happen to work).
 *  - `UseIndustrialStrategy` genuinely NEEDS worker-payment staging that a bar button cannot
 *    provide in the general case (the canonical payment is a convenience, not a guarantee once a
 *    future card's cost isn't exactly what's already staged) — a payment command belongs on the
 *    overlay's Strategy page, the same surface every OTHER payment command uses, not as a special
 *    case in this bar.
 *  - `DeclineStrategyChoice` has no `editable` aspect at all and never needed the Strategy-family
 *    bend in the first place; it only ever landed here because it was surfaced alongside its three
 *    siblings. It belongs wherever `UseIndustrialStrategy`'s Pay button lives, so the player has
 *    exactly one Decline to click, per doc 11 §3's "a way to say no" being the overlay's job.
 *
 * Resolution: both moved to {@link EXCLUDED_COMMAND_TYPES}. `UseSpecializedStrategy` is now the
 * ONLY Strategy-family member still bending §1's rule — its editable aspect is a card SET, not a
 * payment, which is exactly what an in-bar menu (not a payment-staging surface) can compose.
 * `liveGestures.submitStrategyChoice` was narrowed to match (see that function's own doc comment).
 */
import { topFrame } from 'sc-console/core'
import type { Command, CommandType, Frame, PlayerId, PlayerView as WirePlayerView } from 'sc-console/core'
import { specialResearchChoice } from './specialResearch'

// ── §1: the allowlist ────────────────────────────────────────────────────────────────────────

/** Where a command type shows, if it shows at all. `'prompted'` = Tier 1, auto-expanded whenever
 *  {@link promptedCommandTypes} says the current frame is naming this seat. `'common'` = Tier 2,
 *  shown only after the (rare) "Commands ▲" toggle is clicked — see doc 07 §3/§5. */
export type CommandTier = 'prompted' | 'common'

/**
 * The full Tier-1/Tier-2 allowlist (doc 07 §4). **Everything not in this table is not shown** —
 * an allowlist, not a denylist, so a command type the engine adds tomorrow cannot silently appear
 * in a bar that has no idea how to render it (doc 07 §3.4).
 *
 * Ten Tier-1 entries, five of them literally zero-field beyond the injected `player` (doc 07
 * §4); one Tier-2 entry — `UseDoubleTime` is the only survivor of the original Tier-2 roster now
 * that `DestroyUnit`/`DestroyBase`/`DestroyTransport` moved to entity clicks (review decision 1,
 * doc 08). One of the ten — `UseSpecializedStrategy` — carries an `editable` aspect and is here
 * ONLY because of the Strategy-family rule bend (doc 07 §4(b), README §5 decision 4, M11); every
 * other entry is genuinely zero-`editable`, and `commandsArea.test.ts` asserts the exception is
 * exactly that one, never a second (see this file's header CORRECTION for why
 * `UseIndustrialStrategy` no longer shares the exception).
 */
export const COMMANDS_AREA_TIERS: Readonly<Record<string, CommandTier>> = {
  // Research order sub-steps (ResearchFrame; `PassResearchStep` is refused, not merely hidden, at
  // SPECIAL_CAPABILITY — doc 07 §4's "no pass" note).
  PassResearchStep: 'prompted',
  DrawResearchCombatCards: 'prompted',
  ChooseSpecialResearchCapability: 'prompted',
  // Mobilize order close-out (MobilizeFrame).
  PassMobilizeStep: 'prompted',
  // Regrouping (RegroupingFrame).
  DeclineEventCards: 'prompted',
  UseProgressiveStrategy: 'prompted',
  // The Strategy family's remaining bend (M11, doc 07 §4(b), README §5 decision 4; narrowed by the
  // integration fix, this file's header CORRECTION) — the ONE deliberate bend of §1's "no editable
  // aspect" rule, scoped to this family alone. `DiscardCombatCards` is NOT admitted here; it keeps
  // its own console editor (decision 4 names it explicitly as the exception that does not get this
  // treatment — see EXCLUDED_COMMAND_TYPES below). `UseSpecializedStrategy` gets
  // `CommandsArea.tsx`'s small in-bar card-set menu and submits through
  // `liveGestures.submitStrategyChoice`, never `submitAndReport`'s `openConfirmFor`/console path
  // (see this file's header comment). `UseIndustrialStrategy`/`DeclineStrategyChoice` used to be
  // here too (pre-integration-fix) but now live in `EXCLUDED_COMMAND_TYPES` — the overlay's Strategy
  // page (doc 11 §2–§4) is their one surface.
  UseSpecializedStrategy: 'prompted',
  // Planning (PlanningFrame) — Preemptive/Unexpected Action roster declines.
  DeclinePreemptiveAction: 'prompted',
  DeclineUnexpectedAction: 'prompted',
  // Setup (SetupFrame) — the ONE Setup command admitted (maintainer decision 3, doc 07 §4):
  // zero-field only. Every other Setup command (ChooseFaction, PlacePlanet, PlaceZAxisRoute,
  // PlaceBase, UsePreemptiveAction, UseUnexpectedAction) stays excluded — see below.
  DeclineBasePlacement: 'prompted',
  // Tier 2 — common but rare. No target to pick (`groupBy: []`): one revealed order, one granting
  // card.
  UseDoubleTime: 'common',
}

/**
 * Every OTHER command type, with why it stays out of {@link COMMANDS_AREA_TIERS} — the deliberate-
 * absence half of the allowlist (doc 07 §4's "Excluded, and why" table). `commandsArea.test.ts`'s
 * drift alarm asserts `ALL_COMMAND_TYPES` is fully covered by the union of this and
 * `COMMANDS_AREA_TIERS`, so an engine command neither table has ever seen fails a test instead of
 * silently doing nothing.
 */
export const EXCLUDED_COMMAND_TYPES: Readonly<Record<string, string>> = {
  // Setup / order-placement UIs of their own (doc 07 §4) — none of these is the admitted
  // zero-field `DeclineBasePlacement`. `PlaceBase` itself is listed once, below, under "map
  // gesture" (it's already a Setup area-click gesture, `matchPlaceBase`/`handleSetupAreaClick`).
  ChooseFaction: 'Setup UI of its own — not the admitted zero-field DeclineBasePlacement',
  PlacePlanet: 'Setup UI of its own',
  PlaceZAxisRoute: 'Setup UI of its own',
  UsePreemptiveAction: 'Planning order-placement UI of its own (mirrors PlaceOrder)',
  UseUnexpectedAction: 'Planning order-placement UI of its own (mirrors PlaceOrder)',

  // Map gestures (parts one and prior iterations) — a board target, so a click, never a button.
  MoveUnit: 'map gesture — unit drag (part one, Stream A)',
  TransportUnit: 'map gesture — unit drag across a route (part one, Stream A)',
  LiftBase: 'map gesture — draggable base marker (part one, Stream C)',
  UseRecall: 'map gesture (part one, Stream C) — NOT excluded via spec.phase (doc 07 §3.4): its '
    + "spec declares phase 'combat' but it is genuinely MobilizeFrame-gated",
  RevealOrder: 'map gesture — order-stack click (already shipped, hookup Phase 3)',
  PlaceOrder: 'map gesture — planet click (already shipped, hookup Phase 3)',
  PlaceBase: 'map gesture — Setup area click (already shipped, hookup Phase 3)',

  // Already has a proper map/HUD integration — decision 2 (doc 07 §4(a)): no bar entry, no
  // banner either.
  ExecuteOrder: 'already a map gesture — order-stack click follow-up (decision 2, doc 07 §4(a))',
  TakeEventCardOption: 'already a map gesture — order-stack click follow-up (decision 2, doc 07 §4(a))',

  // The Build overlay owns these outright (doc 07 §1) — `PassBuildStep` already has its own
  // Next-step button (Iteration 5 doc 09 §2), so excluding it cannot strand a player.
  PassBuildStep: 'Build overlay owns it — Next-step button (Iteration 5 doc 09 §2)',
  BuildWorkers: 'Build overlay owns it',
  BuildTransport: 'Build overlay owns it',
  BuildUnit: 'Build overlay owns it',
  BuildBase: 'Build overlay owns it',
  PurchaseBuildingOrModule: 'Build overlay owns it',

  // Editable-aspect commands (doc 07 §1's rule). `UseSpecializedStrategy` used to be listed here
  // too (pre-M11) but is NOT an exception to this rule staying general — it is the ONE remaining
  // named, deliberate bend (doc 07 §4(b), README §5 decision 4) and now lives in
  // `COMMANDS_AREA_TIERS` instead. `DiscardCombatCards` is explicitly NOT part of that bend — the
  // decision names it by name as the one that stands alone, still routed through its own console
  // editor (`CardSetEditor`) via the ordinary `openConfirmFor` path.
  // [Iteration 7, Stream C, doc 05 §5] Still excluded from COMMANDS_AREA_TIERS — a bar entry there
  // means "submit a legal candidate verbatim as a plain button", which is precisely what must NOT
  // happen for this command (doc 05 §4/§5). This bar instead hosts a GESTURE-OWNED row,
  // `live/hud/CommandsArea.tsx`'s `StartingForcesConfirmRow` — rendered directly by the component
  // (not sourced from `commandsAreaEntries`/`legal` the way every Tier-1/2 row is), disabled with
  // a "N of M placed" count until `matchStartingForces` narrows to exactly one candidate, and
  // submitting through the dedicated `liveGestures.submitStartingForces()` path (never
  // `submitAndReport`'s editable-command redirect — see that function's own doc comment).
  PlaceStartingForces:
    "editable aspect ('areaList') — has its own gesture-owned row, StartingForcesConfirmRow, in "
    + 'this bar (doc 05 §5), not a plain candidate button',
  PurchaseTechnology: "editable aspect ('payment') — part three's Technology overlay (doc 10)",
  // [Iteration 11, M3] The reason string, updated in the milestone that landed the surface rather
  // than as a follow-up: a reason that has stopped being true is exactly the drift the alarm above
  // cannot catch. `PlayEventCard` now HAS a board target — the local player's own Revealed cards
  // are drawn as a clickable row (`hud/event/EventCardTray.tsx`, R1-R3) — which by
  // `12-live-map.md:668-671` disqualifies it from this bar's flat list outright, and by
  // `:751-753`'s "every command has exactly one surface" forbids offering it in both places.
  PlayEventCard:
    "editable aspect ('eventCardResolution') — has its own gesture-owned row, "
    + 'EventCardOptionsRow, in this bar, scoped to the card selected in the event-card tray '
    + '(hud/event/EventCardTray.tsx; iteration 11 doc 01 §2.2), not a plain candidate button',
  // Accelerated Progress's second half (rulesEngine cf028d6 —
  // `EventCardDecider.decideResolveDrawnEventCard`, `EventCardDecider.java:386`): the engine parks
  // a mid-resolution drawn card at `EventCardLocation.DrawnForImmediateExecution` and this command
  // is the only legal way to finish it. Its `resolutions` field is the exact same
  // `MapEntry<EventCardId, EventCardResolution>[]` shape `PlayEventCard.resolutions` uses, and
  // ui-console's `catalogOfCommands.ts:454-462` gives it the identical
  // `editable: ['eventCardResolution']` aspect — same editor (resolutionEditor.ts), same reason
  // for exclusion as its sibling immediately above. Not a BattleFrame command (it's
  // Regrouping-phase, RuleId REGR_BG_140), so it plays no part in the `commandBridge.ts`
  // viewport/console battle-union alarm.
  // [Iteration 11, M4] Same surface as its sibling above, and for the same reason: the drawn card
  // is a selection in the SAME tray, classified by the SAME pure `live/eventCardPlay.ts` against
  // `@type === 'ResolveDrawnEventCard'`, and its options render in the SAME EventCardOptionsRow.
  ResolveDrawnEventCard:
    "editable aspect ('eventCardResolution') — Accelerated Progress's continuation of "
    + 'PlayEventCard (rulesEngine cf028d6); shares its sibling\'s gesture-owned row, '
    + 'EventCardOptionsRow in this bar, scoped to the drawn card shown in the event-card tray '
    + '(iteration 11 doc 01 §2.2), not a plain candidate button',
  // [Hand-discard hookup] The reason string, updated in the change that landed the surface rather
  // than as a follow-up — a reason that has stopped being true is exactly the drift the alarm above
  // cannot catch (the same discipline `PlayEventCard`'s own M3 note records). Still excluded, and
  // still NOT the Strategy-family bend: a `COMMANDS_AREA_TIERS` entry means "submit a legal
  // candidate VERBATIM as a plain button", and the engine's canonical offer is his lowest-`CardId`
  // cards (`LegalCommandGenerator.legalDiscardCombatCards`) — a button that pitched three cards the
  // player never chose. What changed is that the console's `CardSetEditor` is no longer the only way
  // in: the hand itself is now the editor (click cards in `hud/bottom/CardHand.tsx`), and this bar
  // hosts the third GESTURE-OWNED row, `live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow` —
  // rendered directly by the component from `liveReact.ts`'s `useHandDiscardRow()` (never sourced
  // from `commandsAreaEntries`/`legal`), disabled with an "X/Y selected" count until the selection
  // is exactly the owed size, and submitting through the dedicated `liveGestures.submitHandDiscard()`
  // path. Exactly `StartingForcesConfirmRow`'s precedent, one command over.
  DiscardCombatCards: "editable aspect ('cardSet') — has its own gesture-owned row, "
    + 'DiscardHandCardsRow, in this bar, composed by clicking cards in the hand (never a plain '
    + 'candidate button); the console CardSetEditor remains as the general editor',
  // [integration fix, this file's header CORRECTION] `UseIndustrialStrategy` briefly lived in
  // `COMMANDS_AREA_TIERS` (M11) alongside `UseSpecializedStrategy`, under the same Strategy-family
  // bend — but unlike `UseSpecializedStrategy`'s cardSet, its editable aspect IS a payment, and a
  // payment belongs on the overlay's Strategy page like every other payment command (doc 11 §2–§4),
  // not as a second bend of this bar's own rule.
  UseIndustrialStrategy: "has an editable payment; staged and submitted on the overlay's Strategy "
    + 'page, doc 11 §2–§4',
  // [integration fix, this file's header CORRECTION] No `editable` aspect at all — it only ever
  // landed in Tier 1 alongside its three Strategy-family siblings. The overlay's Strategy page
  // (doc 11 §2–§4, doc 05's acceptance checklist) renders its own Decline button next to
  // `UseIndustrialStrategy`'s Pay button; a bar entry here would be a second, duplicate Decline for
  // the same choice.
  DeclineStrategyChoice: "duplicate of the overlay's Strategy page Decline button, doc 11 §3 — one "
    + 'Decline surface, not two',

  // Moved to entity clicks (review decision 1, doc 08) — no destroy buttons anywhere in this bar.
  DestroyUnit: 'moved to entity clicks (doc 08) — clicking the unit opens the chooser with a Destroy row',
  DestroyBase: 'moved to entity clicks (doc 08)',
  DestroyTransport: 'moved to entity clicks (doc 08)',

  // BattleFrame (combat) — a dedicated combat UI is planned separately; every one of these 25
  // command types is excluded, deliberately listed by NAME rather than by `spec.phase === 'combat'`
  // (doc 07 §3.4 — the same reason UseRecall above is listed explicitly instead).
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
  UseEventCardStartOfBattleAbility: 'BattleFrame — the combat viewport owns it (step 2 ability cards)',
  UseRetreatEventCard: 'BattleFrame — combat UI planned separately',
  UseAdaptiveStrategy: 'BattleFrame — combat UI planned separately',
  ChooseAdaptiveStrategyCard: 'BattleFrame — combat UI planned separately',

  // ── Brood War (engine BW2–BW10.10) ──────────────────────────────────────────
  // Every one of the 33 commands the engine's expansion adds. NONE of them has a browser surface
  // yet, and that is the honest state of this repo — but each is listed here BY NAME with a real
  // reason, because that is the whole point of this table: the alarm above proves a command the
  // engine adds is accounted for, and a bulk "Brood War, skip it" entry would defeat it the moment
  // one of these does get a surface.
  //
  // All 33 excluded, and for one honest reason rather than 33 different ones: the live map/HUD has
  // no Brood War surface at all yet. Leadership cards are not drawn, installations and guard tokens
  // are not on the board, heroes have no marker, and the Defend order has no Planning-phase
  // affordance — so there is nothing on screen for any of these to be a click ON, and a plain
  // verbatim-submit button in this bar would be worse than nothing for the ones that need a target.
  // (Written before any of them had a surface. Several now do — the rows below say which — and
  // installations ARE on the board since sc-boardgame/ui-browser#100, as are heroes (#113), and
  // Tactical Mastery's conquest-point tokens, guard tokens and mind-control markers since the
  // board-tokens follow-up; every row stays in this table all the same, because none of them
  // belongs in the bar.)
  //
  // They ARE reachable today: the browser console panel is driven by `sc-console/core`'s
  // `COMMAND_SPECS`, which has a real spec, label and editor wiring for every one of them. This
  // table's job is only to say that the BAR does not own them, and to keep the drift alarm honest
  // about it.
  //
  // ⚠ CORRECTION (no console). The console is no longer the fallback: every row here that still has
  // no board surface is answered from the Commands area's decision panel
  // ({@link DECISION_PANEL_COMMANDS}, §1b), and the Brood War battle rows from the combat
  // viewport's own decision panel.
  //
  // Each entry names the surface it will need, so the eventual milestone has a work list rather
  // than a rediscovery exercise. The prose behind these one-liners — and the milestones that will
  // move them out of this table — is `docs/agents/tasks/iteration17/`, whose `03-new-surfaces.md`
  // is kept in agreement with this table on purpose.
  //
  // When a milestone DOES move one of these, it must either move it into `COMMANDS_AREA_TIERS` or
  // leave it here with a REWRITTEN reason. A reason that has stopped being true is exactly the
  // drift the alarm above cannot catch — the same discipline `PlayEventCard`'s and
  // `DiscardCombatCards`'s own notes record.
  //
  // The ten `BattleFrame` rows below are additionally classified in
  // `commandBridge.ts`'s `PANEL_BATTLE_COMMANDS`, so the combat viewport's stall banner
  // NAMES them instead of showing an empty bar — the two-link chain `commandBridge.test.ts`'s own
  // alarm asserts. The rest are outside a battle and have no banner to appear in.

  // Setup / Planning surfaces of their own, mirroring their base-game counterparts above.
  ChooseLeadershipCard: 'picker UI of its own — hud/setup/LeadershipSelect.tsx owns every stage: '
    + "Stage I at Setup and Stage II/III at Regrouping's CHOOSE_LEADERSHIP_CARDS step",
  PlaceInstallation: 'map gesture — the owed token dragged from its staging tile onto a lit area, or a tap on '
    + 'that area (hud/installation/InstallationStaging.tsx); Setup and Regrouping alike',
  UseDefendOrder: 'Planning order-placement UI of its own (mirrors PlaceOrder) — still missing; the guard '
    + 'tokens it places are drawn on the map (scene/map/tokens/BoardTokenMarkers.tsx), render only',
  MoveUnitForDefend: 'map gesture — unit drag into the defended area (mirrors MoveUnit)',
  TransportUnitForDefend: 'map gesture — unit drag across a route (mirrors TransportUnit)',
  PassDefendMoveUnits: 'Defend order close-out — belongs with the Defend surface above, not a bare button',

  // Build/Mobilize overlays own these, exactly as they own their base-game counterparts.
  BuildUnitOntoLeadershipCard: 'build-cart unit dragged onto the Leadership card in the own in-play panel '
    + '(hud/inplay/PlayerInPlayPanel.tsx)',
  MoveUnitsFromLeadershipCard: 'map gesture — the held-units tile dragged from the in-play panel onto an area '
    + "(hud/inplay/PlayerInPlayPanel.tsx); console editable aspect ('unitList') stays",

  // Execution — the order-reveal reaction window (engine Decision D12).
  DeclineOrderRevealReaction: 'order-reveal reaction window — belongs beside the reveal it answers, not a bare button',
  UseMaelstromReaction: 'order-reveal reaction window — names a play-area Technology card',
  UseConclaveFleetReaction: 'map gesture — the held-units tile dragged from the in-play panel onto a base area '
    + "(hud/inplay/PlayerInPlayPanel.tsx); console editable aspect ('unitList') stays",

  // Regrouping — the hero and Leadership-card windows.
  PlaceHero: 'map gesture — the hero staging tile dragged onto an area (hud/hero/HeroStaging.tsx)',
  RespawnHero: 'map gesture — the hero staging tile dragged onto an area (hud/hero/HeroStaging.tsx)',
  DeclineHeroRespawn: 'the hero staging panel\'s Decline button, beside RespawnHero (hud/hero/HeroStaging.tsx)',
  ResearchFreeHeroTechnology: "belongs on the Technology overlay beside PurchaseTechnology (doc 10)",
  DeclineFreeHeroTechnology: 'belongs beside ResearchFreeHeroTechnology, so there is one place to say yes or no',
  SearchCombatDeck: 'a card CHOICE from the draw pile — a card surface, never a plain candidate button',
  ChooseRegroupingResourceTokens: 'composed split, not a candidate button — CommandsArea.tsx renders its own '
    + 'RegroupingTokensRow over the offered cap (live/leadershipResolution.ts)',
  UndepleteResourceCards: "editable aspect (a resource-card set) — belongs on a resource-card surface",
  UseWarpGateRelocation: "editable aspect ('unitList') — units plus a destination area",
  DeclineWarpGateRelocation: 'belongs beside UseWarpGateRelocation, so there is one place to say yes or no',

  // HeroRetaliationFrame — its OWN frame, not a `BattleFrame`, and deliberately not labelled as one:
  // the engine pushes it from every unit-destruction site (combat, Scourge, Sacrifice, Consume, a
  // voluntary destroy, a Build order's destroy cost), so it can be open with no battle at all.
  ChooseHeroRetaliationTarget: 'HeroRetaliationFrame — its own frame, reachable outside a battle; needs a target picker',
  DeclineHeroRetaliation: 'HeroRetaliationFrame — belongs beside ChooseHeroRetaliationTarget',

  // BattleFrame — the ten Brood War battle commands, same treatment as the 25 above.
  UseGuardToken: 'BattleFrame — combat UI planned separately (Step 2, Defend order)',
  UseHeroStartOfBattleAbility: 'BattleFrame — combat UI planned separately (Step 2, heroes)',
  ChooseStartOfBattleForcedDestroyTarget: 'BattleFrame — combat UI planned separately (Step 2, forced destroy)',
  UseDefensiveModule: 'BattleFrame — combat UI planned separately (Step 5, Defensive module)',
  ChooseCollateralDamageTarget: 'BattleFrame — combat UI planned separately (Step 7, Collateral Damage)',
  ChooseForcedDestroyTarget: 'BattleFrame — combat UI planned separately (Step 7, forced destroy)',
  UseRecharge: 'BattleFrame — combat UI planned separately (Step 7, Recharge)',
  DeclineRecharge: 'BattleFrame — combat UI planned separately (Step 7, Recharge)',
  UseInfestCommandCenterSwap: 'BattleFrame — combat UI planned separately (Step 9, Infest Command Center)',
  DeclineInfestCommandCenterSwap: 'BattleFrame — combat UI planned separately (Step 9, Infest Command Center)',

  // ── Brood War, continued (engine BW10.11–BW11; ui-console #21/#22) ──────────────────────────
  // The remaining Stage II and all Stage III Leadership cards, plus the Brood War Event cards'
  // own commands — 13 more, same one honest reason as the block above (no Brood War surface on the
  // map/HUD yet; every one is reachable through the console panel's `COMMAND_SPECS`), each still
  // naming the surface it will need.
  BuildFreeWorker: 'Build overlay owns it — a BuildWorkers of one, free (Make Do With Little)',
  BuildFreeTransport: 'Build overlay owns it — a BuildTransport onto a route, free (Make Do With Little)',
  PlaceConquestPointToken: 'map gesture — an owed token dragged from its staging tile onto a lit area, or a tap '
    + 'on that area (hud/staging/ConquestPointTokenStaging.tsx; Tactical Mastery)',
  RotateOrderStack: 'map gesture — an order-stack click, like RevealOrder (Khala Devotee)',
  DeclineOrderStackRotation: 'belongs beside RotateOrderStack, so there is one place to say yes or no',
  PlaceFreeLeadershipUnit: 'map gesture — a friendly area click with a unit type to pick (Scorched Earth Policy)',
  ChoosePsiDisruptorPlanet: 'map gesture — a planet click (Psi-Disruptor), liveGestures.handlePlanetClick',
  RetreatFromPsiDisruptor: 'map gesture — a unit drag off the chosen planet, like Retreat (matchPsiDisruptorRetreatDrop)',
  UseReturnToAiur: 'editable aspect (a route set, plus own transports to destroy first) — a route-picking surface',
  UseUltimateSacrifice: 'map gesture — a unit click plus a target area (Ultimate Sacrifice)',
  DeclineBonusOrderPlacement: 'Planning order-placement UI of its own — belongs beside PlaceOrder (The Will Of The Conclave)',
  UseDesperateMeasures: 'names a play-area Event card and a revealed gold order — belongs on the event-card tray',
  UseSubtlePlanning: 'names a play-area Event card — belongs on the event-card tray beside the Leadership picker',
}

// ── §1b: the decision panel — commands with no board surface yet ─────────────────────────────
//
// The maintainer: *"We don't want to have to use the console anymore, we want to have ui
// integration for everything."* Every command below is still listed in
// {@link EXCLUDED_COMMAND_TYPES} (the bar's tiers do not own it), but until it has a gesture of its
// own it is answered from the Commands area's decision panel: one heading per command type, one
// button per candidate the server offers, submitted verbatim. Each candidate is complete as offered
// (an editable field carries the server's canonical value), so nothing here composes a command.
//
// Not listed, because another surface owns them: the hero-placement trio (`PlaceHero`,
// `RespawnHero`, `DeclineHeroRespawn`), `PlaceConquestPointToken` (its staging tile),
// `ChooseRegroupingResourceTokens` (the Storage Facilities
// token picker) and every `BattleFrame` command (the combat viewport's own decision panel).

/** Command type → the decision panel's heading for it. A Use/Decline pair shares one heading. */
export const DECISION_PANEL_COMMANDS: Readonly<Record<string, string>> = {
  // Planning
  UsePreemptiveAction: 'Preemptive Action: place an extra order',
  UseUnexpectedAction: 'Unexpected Action: place an extra order',
  UseDefendOrder: 'Defend order: choose the area to defend',
  MoveUnitForDefend: 'Defend order: move units into the defended area',
  TransportUnitForDefend: 'Defend order: move units into the defended area',
  PassDefendMoveUnits: 'Defend order: move units into the defended area',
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
  UseUltimateSacrifice: 'Ultimate Sacrifice',
  UseWarpGateRelocation: 'Warp Gate: relocate units',
  DeclineWarpGateRelocation: 'Warp Gate: relocate units',
  // Heroes
  ChooseHeroRetaliationTarget: 'Hero retaliation',
  DeclineHeroRetaliation: 'Hero retaliation',
  ResearchFreeHeroTechnology: 'Free hero technology',
  DeclineFreeHeroTechnology: 'Free hero technology',
  SearchCombatDeck: 'Search your combat deck for a card',
  // Regrouping
  UndepleteResourceCards: 'Undeplete resource cards',
}

/**
 * Commands answered by a board gesture rather than a button, and the line that tells the player
 * which gesture. Shown in the Commands area while `legal` offers the type, so a decision that has
 * moved onto the map still says what is owed.
 */
export const BOARD_GESTURE_HINTS: Readonly<Record<string, string>> = {
  ChoosePsiDisruptorPlanet:
    'Psi-Disruptor: click a planet where you have units. Opponents there must retreat.',
  RetreatFromPsiDisruptor:
    'Psi-Disruptor: drag one of your units off the planet onto a highlighted area. All your units there retreat with it.',
}

/** The {@link BOARD_GESTURE_HINTS} lines for the types `legal` offers, in table order. */
export function boardGestureHints(legal: readonly Command[]): string[] {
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
  for (const cmd of legal) {
    const title = DECISION_PANEL_COMMANDS[cmd['@type']]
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

// ── §2: promptedCommandTypes — the one genuinely new piece of logic (doc 07 §3.3) ─────────────

const EMPTY_PROMPTED: ReadonlySet<CommandType> = new Set()

/**
 * Which Tier-1 command types the CURRENT top frame is prompting THIS seat for, right now — a
 * seat-aware read of server-provided state, never a rule (doc 07 §3.3's own framing: "It never
 * decides whether a command is legal — `legal` has already decided that. It only decides whether
 * to show a command the server offered above the fold or below it.").
 *
 * Keyed on `topFrame(view)['@kind']` — SERVER TRUTH — never on `COMMAND_SPECS[type].phase` (doc 07
 * §3.4's drift trap: `UseRecall` is declared `phase: 'combat'` but is genuinely MobilizeFrame-gated
 * — keying this switch on `phase` would misclassify it. `UseRecall` never appears in any branch
 * below; it stays excluded via {@link EXCLUDED_COMMAND_TYPES} for its own, correct reason).
 *
 * Mirrors `src/console/contextBanner.ts`'s per-frame field reads (doc 07 §3.1's inventory table)
 * but for a different purpose — that banner is a human-readable "why," this is a machine-readable
 * "which types" — and cannot live beside it (this file's header comment explains the import-
 * boundary reason). The duplication is deliberate, not an oversight.
 */
export function promptedCommandTypes(view: WirePlayerView, seat: PlayerId): ReadonlySet<CommandType> {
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
      // `order.owner` is the structural ownership test doc 07 §3.2's table specifies for this
      // frame — an `OrderId`'s owner/type/index identity is never redacted (`PLAN-BG-060`; only
      // which PLANET a face-down order sits on is withheld), so this is a public-field read, not a
      // guess. `PassResearchStep` is refused outright (not merely hidden) at SPECIAL_CAPABILITY —
      // doc 07 §4's "no pass" note — so it is never added alongside
      // `ChooseSpecialResearchCapability`.
      if (frame.order.owner === seat) {
        if (frame.step === 'SPECIAL_CAPABILITY') result.add('ChooseSpecialResearchCapability')
        else result.add('PassResearchStep')
        if (frame.step === 'COMBAT_CARDS') result.add('DrawResearchCombatCards')
      }
      break
    case 'MobilizeFrame':
      // A MobilizeFrame has no "pending" field at all (doc 07 §3.1's inventory) — the frame's own
      // existence, for its owner, IS the prompt.
      if (frame.order.owner === seat) result.add('PassMobilizeStep')
      break
    case 'RegroupingFrame':
      // `DeclineEventCards` has no roster to check against (doc 07 §4: "fields beyond player:
      // (none)") — the step alone is the signal; `legal` has already decided whether THIS seat
      // still owes the decision.
      if (frame.step === 'PLAY_EVENT_CARDS') result.add('DeclineEventCards')
      if (frame.pendingStrategyChoices.includes(seat)) {
        result.add('UseProgressiveStrategy')
        // M11 (doc 07 §4(b)), narrowed by the integration fix (this file's header CORRECTION):
        // `UseIndustrialStrategy` and `DeclineStrategyChoice` used to be added alongside
        // `UseProgressiveStrategy`/`UseSpecializedStrategy` here — same roster, same reasoning —
        // but both moved to the overlay's Strategy page (doc 11 §2–§4), so this branch no longer
        // prompts them in the bar at all (they're not in `COMMANDS_AREA_TIERS`, so
        // `commandsAreaEntries` would drop them regardless — this comment records WHY, not merely
        // that it does).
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

// ── §3: commandsAreaEntries — narrow `legal` to what this bar shows (doc 07 §5) ────────────────

export interface CommandsAreaEntries {
  /** Tier 1 — auto-expanded, shown whenever non-empty. */
  prompted: Command[]
  /** Tier 2 — shown only once the "Commands ▲" toggle is clicked. */
  common: Command[]
}

/**
 * Filter `legal` down to what the Commands area shows, split by tier. Every entry returned is a
 * command straight out of `legal`, unmodified — this function only ever SELECTS, never constructs
 * (hookup guide §3.1). A command type not in {@link COMMANDS_AREA_TIERS} is dropped regardless of
 * `promptedTypes` (so a stray/forced-true prompted flag can never surface an excluded type — e.g.
 * a destroy command, doc 07 §4). A `'prompted'`-tier type is only kept when `promptedTypes` also
 * names it; a `'common'`-tier type is kept unconditionally whenever legal (Tier 2 has no
 * frame-based gating — it's "common but rare," not "prompted").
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
  for (const cmd of legal) {
    if (researchCardPick && cmd['@type'] === 'ChooseSpecialResearchCapability') continue
    const tier = COMMANDS_AREA_TIERS[cmd['@type']]
    if (tier === 'prompted') {
      if (promptedTypes.has(cmd['@type'])) prompted.push(cmd)
    } else if (tier === 'common') {
      common.push(cmd)
    }
  }
  return { prompted, common }
}

// ── §4: visibility (doc 07 §5) ──────────────────────────────────────────────────────────────

export interface CommandsAreaVisibility {
  /** Whether the bar exists on screen at all. `false` ⇒ the component renders nothing — the
   *  empty-case doc 05 §4 step 12 calls out as "the most likely way this ships wrong." */
  visible: boolean
  /** Whether the "Commands ▲" toggle itself should render. Per doc 07 §4: absent while Tier 2 is
   *  empty, regardless of whether Tier 1 has entries. */
  tier2Available: boolean
}

/** Pure extraction of doc 07 §5's visibility rule, kept out of the component per the repo's
 *  standing preference for a pure policy function over a component-level decision (hookup guide
 *  §4.4 — `resourceModalPolicy.ts` is the cited textbook example). */
export function commandsAreaVisibility(entries: CommandsAreaEntries): CommandsAreaVisibility {
  return {
    visible: entries.prompted.length > 0 || entries.common.length > 0,
    tier2Available: entries.common.length > 0,
  }
}
