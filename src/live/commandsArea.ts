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
 * `UseSpecializedStrategy` are two of the four Strategy-choice commands, and under a strict
 * reading of §1's "no `editable` aspect" rule both would be excluded like any other payment/
 * cardSet command. The maintainer decision was to bend that rule for the Strategy family ONLY —
 * explicitly NOT `DiscardCombatCards`, which stands alone and keeps its own console editor — and
 * to put whatever refinement UI each needs IN THE BAR, never behind a console hand-off (doc 07 §1,
 * README §5's governing principle). Concretely: both moved from `EXCLUDED_COMMAND_TYPES` to
 * `COMMANDS_AREA_TIERS` (tier `'prompted'`); their `promptedCommandTypes` predicates live under
 * `RegroupingFrame`, on the SAME `pendingStrategyChoices.includes(seat)` roster
 * `DeclineStrategyChoice`/`UseProgressiveStrategy` already used. `UseIndustrialStrategy` renders as
 * a plain button — the engine supplies a canonical payment, so a plain click submits it verbatim —
 * while `live/hud/CommandsArea.tsx` gives `UseSpecializedStrategy` a small in-bar card-set menu
 * (reusing `sc-console/core`'s pure `recoverableCardChoices`/`withCards`, the same helpers
 * `CardSetEditor.tsx` drives). Neither path ever calls `openConfirmFor`/opens the console panel:
 * both submit through `liveGestures.submitStrategyChoice`, a verbatim-submit path that — unlike
 * the general `submitAndReport` — does NOT redirect an editable-aspect command to the console
 * confirm/editor flow, deliberately scoped to only these two command types (see that function's
 * own doc comment for why `submitAndReport` itself could not be reused unmodified: M9's own seam
 * note assumed a plain `CommandRow` click would stay console-free automatically, but
 * `submitAndReport` treats ANY `editable`-aspect command, including these two, as a
 * `openConfirmFor` candidate — bending the tier-table rule without a matching submit-path bend
 * would have silently reopened the console this whole iteration exists to close).
 */
import { topFrame } from 'sc-console/core'
import type { Command, CommandType, Frame, PlayerId, PlayerView as WirePlayerView } from 'sc-console/core'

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
 * Twelve Tier-1 entries, five of them literally zero-field beyond the injected `player` (doc 07
 * §4); one Tier-2 entry — `UseDoubleTime` is the only survivor of the original Tier-2 roster now
 * that `DestroyUnit`/`DestroyBase`/`DestroyTransport` moved to entity clicks (review decision 1,
 * doc 08). Two of the twelve — `UseIndustrialStrategy`/`UseSpecializedStrategy` — carry an
 * `editable` aspect and are here ONLY because of the Strategy-family rule bend (doc 07 §4(b),
 * README §5 decision 4, M11); every other entry is genuinely zero-`editable`, and
 * `commandsArea.test.ts` asserts the exception is exactly those two, never a third.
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
  DeclineStrategyChoice: 'prompted',
  UseProgressiveStrategy: 'prompted',
  // The Strategy family's other two members (M11, doc 07 §4(b), README §5 decision 4) — the ONE
  // deliberate bend of §1's "no editable aspect" rule, scoped to this family alone.
  // `DiscardCombatCards` is NOT admitted here; it keeps its own console editor (decision 4 names
  // it explicitly as the exception that does not get this treatment — see EXCLUDED_COMMAND_TYPES
  // below). `UseIndustrialStrategy` renders as a plain button (canonical payment, submitted
  // verbatim); `UseSpecializedStrategy` gets `CommandsArea.tsx`'s small in-bar card-set menu. Both
  // submit through `liveGestures.submitStrategyChoice`, never `submitAndReport`'s
  // `openConfirmFor`/console path (see this file's header comment).
  UseIndustrialStrategy: 'prompted',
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

  // Editable-aspect commands (doc 07 §1's rule). `UseIndustrialStrategy`/`UseSpecializedStrategy`
  // used to be listed here too (pre-M11) but are NOT exceptions to this rule staying general —
  // they are the ONE named, deliberate bend (doc 07 §4(b), README §5 decision 4) and now live in
  // `COMMANDS_AREA_TIERS` instead. `DiscardCombatCards` is explicitly NOT part of that bend — the
  // decision names it by name as the one that stands alone, still routed through its own console
  // editor (`CardSetEditor`) via the ordinary `openConfirmFor` path.
  PlaceStartingForces: "editable aspect ('areaList') — Setup's own UI besides",
  PurchaseTechnology: "editable aspect ('payment') — part three's Technology overlay (doc 10)",
  PlayEventCard: "editable aspect ('eventCardResolution')",
  DiscardCombatCards: "editable aspect ('cardSet') — has its own editor (CardSetEditor); named "
    + 'explicitly (README §5 decision 4) as the exception that does NOT get the Strategy-family '
    + 'bend, unlike its sibling UseSpecializedStrategy',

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
  PassStartOfBattleAbilities: 'BattleFrame — combat UI planned separately',
  UseStartOfBattleAbility: 'BattleFrame — combat UI planned separately',
  UseConsume: 'BattleFrame — combat UI planned separately',
  WithdrawCloakedUnit: 'BattleFrame — combat UI planned separately',
  DeclineCloakWithdrawal: 'BattleFrame — combat UI planned separately',
  ChooseEndOfDestroyUnitsCasualty: 'BattleFrame — combat UI planned separately',
  ChooseSplashCasualty: 'BattleFrame — combat UI planned separately',
  UseEventCardStartOfBattleAbility: 'BattleFrame — combat UI planned separately',
  UseRetreatEventCard: 'BattleFrame — combat UI planned separately',
  UseAdaptiveStrategy: 'BattleFrame — combat UI planned separately',
  ChooseAdaptiveStrategyCard: 'BattleFrame — combat UI planned separately',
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
        result.add('DeclineStrategyChoice')
        result.add('UseProgressiveStrategy')
        // M11 (doc 07 §4(b)): the Strategy family's other two members share this SAME roster —
        // `pendingStrategyChoices` names the player who owes the whole 4-way choice, not a
        // per-command field, so all four add together here. `DiscardCombatCards` is a different
        // frame field (`owesDiscard`) entirely and is never added by this branch.
        result.add('UseIndustrialStrategy')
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
  for (const cmd of legal) {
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
