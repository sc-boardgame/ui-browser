import { BASE_RULESET_EXECUTION } from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import { ALL_COMMAND_TYPES, NO_PAYMENT } from 'sc-console/core'
import type { Command, CommandType, PlayerView as WirePlayerView } from 'sc-console/core'
import { commandTypeNeedsConfirm } from './commandBridge'
import {
  BOARD_GESTURE_HINTS,
  COMMANDS_AREA_TIERS,
  DECISION_PANEL_COMMANDS,
  boardGestureHints,
  EXCLUDED_COMMAND_TYPES,
  commandsAreaEntries,
  decisionPanelGroups,
  commandsAreaVisibility,
  promptedCommandTypes,
} from './commandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Mirrors `buildStepFlow.test.ts`/`commandBridge.test.ts`'s minimal wire-view builder — a
 *  `PlayerView` carrying only what `topFrame` reads. */
function wireViewWithFrame(frame: Record<string, unknown> | undefined): WirePlayerView {
  const stack = frame ? [frame] : []
  return { state: { flow: { stack } } } as unknown as WirePlayerView
}

const ALL_TYPES_SET = new Set<CommandType>(ALL_COMMAND_TYPES)

describe('COMMANDS_AREA_TIERS / EXCLUDED_COMMAND_TYPES — the drift alarm (doc 07 §3.4/§8)', () => {
  it('classifies or explicitly excludes every ALL_COMMAND_TYPES entry, never both', () => {
    for (const type of ALL_COMMAND_TYPES) {
      const classified = Object.hasOwn(COMMANDS_AREA_TIERS, type)
      const excluded = Object.hasOwn(EXCLUDED_COMMAND_TYPES, type)
      expect(classified || excluded, `${type} is neither classified nor excluded`).toBe(true)
      expect(classified && excluded, `${type} is both classified AND excluded`).toBe(false)
    }
  })

  it('contains no stale/typo entry outside ALL_COMMAND_TYPES in either table', () => {
    for (const type of Object.keys(COMMANDS_AREA_TIERS)) {
      expect(ALL_TYPES_SET.has(type as CommandType), `${type} in COMMANDS_AREA_TIERS is not a real command type`).toBe(true)
    }
    for (const type of Object.keys(EXCLUDED_COMMAND_TYPES)) {
      expect(ALL_TYPES_SET.has(type as CommandType), `${type} in EXCLUDED_COMMAND_TYPES is not a real command type`).toBe(true)
    }
  })

  // [M11, narrowed by the iteration6 integration fix — two-surfaces defect, commandsArea.ts's
  // header CORRECTION] The Strategy family bend (doc 07 §4(b), README §5 decision 4) means the "no
  // editable aspect" rule is no longer exceptionless — but it now has EXACTLY ONE named exception,
  // not two: `UseIndustrialStrategy` moved back out to `EXCLUDED_COMMAND_TYPES` (its editable
  // aspect is a PAYMENT, which belongs on the overlay's Strategy page, doc 11 §2–§4 — see
  // commandsArea.ts's header for the full account of the two-Decline-buttons/two-submit-paths
  // defect this fixes). Asserting the exception set by name (not just "some entries may be
  // editable") keeps this a drift alarm rather than a rule that quietly stopped meaning anything.
  const STRATEGY_BEND_EXCEPTIONS = new Set<CommandType>(['UseSpecializedStrategy'])

  it('no COMMANDS_AREA_TIERS entry carries an editable aspect, EXCEPT the one named Strategy-bend exception (doc 07 §1\'s rule, M11, narrowed by the integration fix)', () => {
    for (const type of Object.keys(COMMANDS_AREA_TIERS)) {
      const needsConfirm = commandTypeNeedsConfirm(type as CommandType)
      if (STRATEGY_BEND_EXCEPTIONS.has(type as CommandType)) {
        expect(needsConfirm, `${type} was expected to carry an editable aspect (it's the M11 bend) — spec drifted?`).toBe(true)
      } else {
        expect(needsConfirm, `${type} has an editable aspect but is in the bar`).toBe(false)
      }
    }
  })

  // [integration fix, commandsArea.ts's header CORRECTION] Deliberately changed from the M11
  // version of this test, which asserted BOTH `UseIndustrialStrategy` and `UseSpecializedStrategy`
  // were classified `'prompted'`. `UseIndustrialStrategy` moved to `EXCLUDED_COMMAND_TYPES` — its
  // payment belongs on the overlay's Strategy page (doc 11 §2–§4), and offering it as a bar button
  // too was a second, independent submit path for the same command plus a duplicate Decline button
  // (see this file's own "each Strategy command exactly one surface" describe block below for the
  // full pin).
  it('UseSpecializedStrategy is classified prompted — the Strategy-family bend (M11, doc 07 §4(b)); UseIndustrialStrategy/DeclineStrategyChoice are NOT (integration fix)', () => {
    expect(COMMANDS_AREA_TIERS.UseSpecializedStrategy).toBe('prompted')
    expect(Object.hasOwn(COMMANDS_AREA_TIERS, 'UseIndustrialStrategy')).toBe(false)
    expect(Object.hasOwn(COMMANDS_AREA_TIERS, 'DeclineStrategyChoice')).toBe(false)
    expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, 'UseIndustrialStrategy')).toBe(true)
    expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, 'DeclineStrategyChoice')).toBe(true)
  })

  it('DiscardCombatCards is excluded, never admitted alongside its Strategy siblings (decision 4 names it as the exception)', () => {
    expect(Object.hasOwn(COMMANDS_AREA_TIERS, 'DiscardCombatCards')).toBe(false)
    expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, 'DiscardCombatCards')).toBe(true)
  })

  // [Hand-discard hookup] The same pin the overlay's two commands get below: the reason string must
  // name the SURFACE that owns the command now, so it cannot quietly go stale the way
  // `PlayEventCard`'s did before Iteration 11 M3 rewrote it. `DiscardCombatCards` is still excluded
  // — but no longer because the console is its only home; it has a gesture-owned row here, composed
  // by clicking cards in the hand.
  it("DiscardCombatCards' reason names its gesture-owned row, not merely its editable aspect", () => {
    expect(EXCLUDED_COMMAND_TYPES.DiscardCombatCards).toMatch(/DiscardHandCardsRow/)
    expect(EXCLUDED_COMMAND_TYPES.DiscardCombatCards).toMatch(/hand/)
  })

  it('UseRecall is excluded, never classified — and not via spec.phase (doc 07 §3.4)', () => {
    expect(Object.hasOwn(COMMANDS_AREA_TIERS, 'UseRecall')).toBe(false)
    expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, 'UseRecall')).toBe(true)
  })

  it('the three destroy commands are excluded (moved to entity clicks, doc 08)', () => {
    for (const type of ['DestroyUnit', 'DestroyBase', 'DestroyTransport']) {
      expect(Object.hasOwn(COMMANDS_AREA_TIERS, type)).toBe(false)
      expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, type)).toBe(true)
    }
  })
})

describe('promptedCommandTypes — the seat-aware read (doc 07 §3.3)', () => {
  it('returns ∅ when there is no open frame at all', () => {
    expect(promptedCommandTypes(wireViewWithFrame(undefined), 'p1').size).toBe(0)
  })

  it('SetupFrame: prompts DeclineBasePlacement only for the named player', () => {
    const frame = {
      '@kind': 'SetupFrame',
      step: 'PLACE_PLANETS_ROUND_1',
      pendingBaseDecision: { player: 'p2', planet: 'tarsonis' },
      pendingZAxisRoutePlacement: [],
    }
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').has('DeclineBasePlacement')).toBe(false)
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p2').has('DeclineBasePlacement')).toBe(true)
  })

  it('SetupFrame: ∅ when there is no pending base decision at all', () => {
    const frame = {
      '@kind': 'SetupFrame',
      step: 'PLACE_PLANETS_ROUND_1',
      pendingBaseDecision: null,
      pendingZAxisRoutePlacement: [],
    }
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').size).toBe(0)
  })

  // The test doc 07 §8 calls out by name: "returns ∅ when the roster names another player, non-∅
  // when it names me" — PlanningFrame's two independent rosters are the clearest case, since a
  // single frame kind here prompts two DIFFERENT command types off two DIFFERENT fields.
  it('PlanningFrame: DeclinePreemptiveAction/DeclineUnexpectedAction follow their OWN roster, independently', () => {
    const frame = {
      '@kind': 'PlanningFrame',
      pending: [],
      pendingPreemptiveActionChoices: ['p2'],
      pendingUnexpectedActionChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('DeclinePreemptiveAction')).toBe(false) // roster names p2, not me
    expect(mine.has('DeclineUnexpectedAction')).toBe(true) // roster names me

    const theirs = promptedCommandTypes(wireViewWithFrame(frame), 'p2')
    expect(theirs.has('DeclinePreemptiveAction')).toBe(true)
    expect(theirs.has('DeclineUnexpectedAction')).toBe(false)
  })

  it('ResearchFrame: PassResearchStep/DrawResearchCombatCards at COMBAT_CARDS, owner-gated', () => {
    const order = { owner: 'p1', type: 'RESEARCH', special: false, index: 0 }
    const frame = { '@kind': 'ResearchFrame', order, planet: 'tarsonis', step: 'COMBAT_CARDS', purchasedCombatDeckCards: [] }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('PassResearchStep')).toBe(true)
    expect(mine.has('DrawResearchCombatCards')).toBe(true)
    expect(mine.has('ChooseSpecialResearchCapability')).toBe(false)
    // Someone else's order: nothing prompted, even though the frame is on top.
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p2').size).toBe(0)
  })

  it('ResearchFrame: ChooseSpecialResearchCapability at SPECIAL_CAPABILITY, and PassResearchStep is withheld (no pass at this step, doc 07 §4)', () => {
    const order = { owner: 'p1', type: 'RESEARCH', special: true, index: 0 }
    const frame = { '@kind': 'ResearchFrame', order, planet: 'tarsonis', step: 'SPECIAL_CAPABILITY', purchasedCombatDeckCards: [] }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('ChooseSpecialResearchCapability')).toBe(true)
    expect(mine.has('PassResearchStep')).toBe(false)
    expect(mine.has('DrawResearchCombatCards')).toBe(false)
  })

  it('MobilizeFrame: PassMobilizeStep is owner-gated — the frame\'s own existence is the prompt (doc 07 §3.1)', () => {
    const order = { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 }
    const frame = { '@kind': 'MobilizeFrame', order, planet: 'tarsonis', recallUsed: false }
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').has('PassMobilizeStep')).toBe(true)
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p2').has('PassMobilizeStep')).toBe(false)
  })

  it('RegroupingFrame: DeclineEventCards keys on step alone (no roster field exists for it)', () => {
    const frame = { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').has('DeclineEventCards')).toBe(true)
    const otherStep = { ...frame, step: 'RETRIEVE_WORKERS' }
    expect(promptedCommandTypes(wireViewWithFrame(otherStep), 'p1').has('DeclineEventCards')).toBe(false)
  })

  // [integration fix, commandsArea.ts's header CORRECTION] Deliberately changed from the M11
  // version of this test, which also asserted `DeclineStrategyChoice` was prompted off this same
  // roster. `DeclineStrategyChoice` no longer is — it duplicated the overlay Strategy page's own
  // Decline button (doc 11 §3); that page is now its one surface. `UseProgressiveStrategy` needs
  // no editable aspect and keeps its bar button unchanged.
  it('RegroupingFrame: UseProgressiveStrategy is prompted off pendingStrategyChoices; DeclineStrategyChoice is NOT (integration fix)', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('UseProgressiveStrategy')).toBe(true)
    expect(mine.has('DeclineStrategyChoice')).toBe(false)
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p2').has('UseProgressiveStrategy')).toBe(false)
  })

  // [M11, doc 07 §4(b), narrowed by the integration fix] UseSpecializedStrategy shares the SAME
  // roster as UseProgressiveStrategy — pendingStrategyChoices names the player who owes SOME
  // Strategy decision, not a per-command field. UseIndustrialStrategy no longer shares this
  // treatment (see this file's own "each Strategy command exactly one surface" describe block
  // below): it moved to the overlay's Strategy page, whose OWN gate additionally checks presence
  // in `legal` (`buildStepFlow.overlayPageForFrame`) because this roster alone can't tell the
  // Industrial sub-case apart from Specialized/Progressive.
  it('RegroupingFrame: UseSpecializedStrategy is prompted off the pendingStrategyChoices roster; UseIndustrialStrategy is NOT (integration fix)', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('UseIndustrialStrategy')).toBe(false)
    expect(mine.has('UseSpecializedStrategy')).toBe(true)

    const theirs = promptedCommandTypes(wireViewWithFrame(frame), 'p2')
    expect(theirs.has('UseIndustrialStrategy')).toBe(false)
    expect(theirs.has('UseSpecializedStrategy')).toBe(false)
  })

  it('RegroupingFrame: an empty pendingStrategyChoices prompts none of the four Strategy commands, even for the owesDiscard player', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: ['p1'], // DiscardCombatCards' OWN roster — a different field entirely
      pendingStrategyChoices: [],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('UseIndustrialStrategy')).toBe(false)
    expect(mine.has('UseSpecializedStrategy')).toBe(false)
    expect(mine.has('DeclineStrategyChoice')).toBe(false)
    expect(mine.has('UseProgressiveStrategy')).toBe(false)
  })

  it('never classifies UseRecall under any frame kind (doc 07 §3.4\'s drift trap)', () => {
    const frames = [
      { '@kind': 'SetupFrame', step: 'PLACE_PLANETS_ROUND_1', pendingBaseDecision: { player: 'p1', planet: 'x' }, pendingZAxisRoutePlacement: [] },
      { '@kind': 'PlanningFrame', pending: [], pendingPreemptiveActionChoices: ['p1'], pendingUnexpectedActionChoices: ['p1'] },
      { '@kind': 'MobilizeFrame', order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 }, planet: 'x', recallUsed: false },
      { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: ['p1'] },
    ]
    for (const frame of frames) {
      expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').has('UseRecall')).toBe(false)
    }
  })

  it('BattleFrame/ExecutionFrame/BuildFrame/GameOverFrame never prompt anything (excluded outright)', () => {
    const kinds = [
      { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION },
      { '@kind': 'BuildFrame', step: 'UNITS', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, planet: 'x', unitsBuilt: 0, baseBuilt: false, buildingPurchased: false, modulePurchased: false, specialDiscountUsed: false },
      { '@kind': 'BattleFrame', step: 'START_OF_BATTLE_ABILITIES', awaiting: null, order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 }, planet: 'x', areaIndex: 0, attacker: 'p1', defender: 'p2', skirmishes: [], pending: null, battleWideDetector: [], triggeredSplash: [], battleWideBonus: [], mustPlayCardsFirstFaceUp: null, pendingAdaptiveDraw: null },
      { '@kind': 'GameOverFrame', kind: 'MILITARY', winners: ['p1'] },
    ]
    for (const frame of kinds) {
      expect(promptedCommandTypes(wireViewWithFrame(frame), 'p1').size).toBe(0)
    }
  })
})

describe('commandsAreaEntries — filtering `legal` (doc 07 §5/§7)', () => {
  it('returns {prompted: [], common: []} for an empty legal set', () => {
    expect(commandsAreaEntries([], new Set())).toEqual({ prompted: [], common: [] })
  })

  it('a command absent from COMMANDS_AREA_TIERS is dropped, even when "prompted" (build/combat/etc.)', () => {
    const legal = [
      cmd({ '@type': 'BuildUnit', player: 'p1' }),
      cmd({ '@type': 'PairSkirmish', player: 'p1' }),
      cmd({ '@type': 'PurchaseTechnology', player: 'p1' }),
    ]
    // Maximal prompted set (every real command type) — proves the exclusion is by TABLE
    // membership, not merely by an empty promptedTypes.
    const maximal = new Set<CommandType>(ALL_COMMAND_TYPES)
    expect(commandsAreaEntries(legal, maximal)).toEqual({ prompted: [], common: [] })
  })

  it('an editable-aspect command (PurchaseTechnology) is never returned, even forced "prompted"', () => {
    const legal = [cmd({ '@type': 'PurchaseTechnology', player: 'p1' })]
    expect(commandsAreaEntries(legal, new Set<CommandType>(['PurchaseTechnology']))).toEqual({
      prompted: [],
      common: [],
    })
  })

  it('a Tier-1 type is only kept when promptedTypes names it — not by legal presence alone', () => {
    const legal = [cmd({ '@type': 'PassMobilizeStep', player: 'p1', order: { owner: 'p1' } })]
    expect(commandsAreaEntries(legal, new Set())).toEqual({ prompted: [], common: [] })
    expect(commandsAreaEntries(legal, new Set<CommandType>(['PassMobilizeStep']))).toEqual({
      prompted: legal,
      common: [],
    })
  })

  // [integration fix, commandsArea.ts's header CORRECTION] Deliberately changed from the M11
  // version of this test, which used two `DeclineStrategyChoice` candidates as the "one button per
  // candidate" example. `DeclineStrategyChoice` is excluded from the bar now (its own Decline
  // button lives on the overlay's Strategy page, doc 11 §3), so it can no longer demonstrate this
  // property; `ChooseSpecialResearchCapability`'s two-candidate closed enum (doc 07 §4's own "no
  // pass" note) still can and is still Tier-1 'prompted', unaffected by this fix.
  it('two ChooseSpecialResearchCapability candidates (different choices) yield two entries, not one', () => {
    const order = { owner: 'p1' }
    const a = cmd({ '@type': 'ChooseSpecialResearchCapability', player: 'p1', order, choice: 'DRAW_EVENT_CARD' })
    const b = cmd({ '@type': 'ChooseSpecialResearchCapability', player: 'p1', order, choice: 'TECH_CARD_TO_HAND' })
    const prompted = new Set<CommandType>(['ChooseSpecialResearchCapability'])
    expect(commandsAreaEntries([a, b], prompted)).toEqual({ prompted: [a, b], common: [] })
  })

  // [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M1, doc 01 §2.3/D2] R7 —
  // `DeclineEventCards` — is a VERIFICATION-ONLY task for this iteration: it is already
  // `'prompted'` (`COMMANDS_AREA_TIERS.DeclineEventCards`, `:107`) and already prompted whenever
  // the top frame is `RegroupingFrame`/`PLAY_EVENT_CARDS` (`promptedCommandTypes`, `:307-311`,
  // pinned above). This test closes the loop end-to-end: given a `legal` set containing the
  // command AND the seat-derived `promptedTypes` for that exact frame, `commandsAreaEntries`
  // actually surfaces it in `prompted` — the same array element, by reference (`toBe`), never a
  // reconstructed lookalike. No production code changes for this — see the tray/options-row
  // milestones (M2/M3) for why a SECOND Decline surface must never be added alongside this one.
  it('DeclineEventCards is prompted at RegroupingFrame/PLAY_EVENT_CARDS and appears in commandsAreaEntries\' output (R7 verification, M1)', () => {
    const frame = { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }
    const prompted = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(prompted.has('DeclineEventCards')).toBe(true)

    const declineEventCards = cmd({ '@type': 'DeclineEventCards', player: 'p1' })
    const legal = [declineEventCards]
    const entries = commandsAreaEntries(legal, prompted)
    expect(entries.prompted).toHaveLength(1)
    expect(entries.prompted[0]).toBe(declineEventCards) // selected, not reconstructed
    expect(entries.common).toEqual([])
  })

  // [integration fix] DeclineStrategyChoice is now excluded from COMMANDS_AREA_TIERS entirely
  // (commandsArea.ts's header CORRECTION) — a stray/forced-true prompted flag naming it must still
  // never surface it, the same table-membership-gates-everything property §1's own drift alarm
  // relies on (mirrors the "editable-aspect command never returned, even forced prompted" case
  // above).
  it('DeclineStrategyChoice is never returned even when promptedTypes forces it (integration fix — moved to the overlay Strategy page)', () => {
    const legal = [cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 'ec-1' })]
    expect(commandsAreaEntries(legal, new Set<CommandType>(['DeclineStrategyChoice']))).toEqual({
      prompted: [],
      common: [],
    })
  })

  it('a Tier-2 (common) type is kept unconditionally whenever legal — not gated by promptedTypes', () => {
    const legal = [cmd({ '@type': 'UseDoubleTime', player: 'p1', order: { owner: 'p1' }, card: 'ec-9' })]
    expect(commandsAreaEntries(legal, new Set())).toEqual({ prompted: [], common: legal })
  })

  // [M11, narrowed by the integration fix — commandsArea.ts's header CORRECTION] Deliberately
  // changed from the version of this test that also asserted `UseIndustrialStrategy` was kept when
  // forced-prompted. It is excluded now (`Object.hasOwn(COMMANDS_AREA_TIERS, 'UseIndustrialStrategy')
  // === false`, pinned above), so even naming it in `promptedTypes` can never surface it —
  // `UseSpecializedStrategy` alone derives its entry from `legal` exactly like every other Tier-1
  // type.
  it('UseSpecializedStrategy is only kept when promptedTypes names it; UseIndustrialStrategy never is, even forced (integration fix)', () => {
    const industrial = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 'ec-1', payment:NO_PAYMENT })
    const specialized = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [1, 2] })
    const legal = [industrial, specialized]

    expect(commandsAreaEntries(legal, new Set())).toEqual({ prompted: [], common: [] })
    expect(
      commandsAreaEntries(legal, new Set<CommandType>(['UseIndustrialStrategy', 'UseSpecializedStrategy'])),
    ).toEqual({ prompted: [specialized], common: [] })
  })

  it('a destroy command is NEVER promoted to the prompted tier, even when 30 are legal (doc 07 §4)', () => {
    const legal = Array.from({ length: 30 }, (_, i) => cmd({ '@type': 'DestroyUnit', player: 'p1', unit: `u${i}` }))
    const maximal = new Set<CommandType>(ALL_COMMAND_TYPES) // as generous as promptedTypes can be
    expect(commandsAreaEntries(legal, maximal)).toEqual({ prompted: [], common: [] })
  })
})

// ── Each Strategy command has exactly ONE surface (iteration6 integration fix) ─────────────────
//
// The defect this fix closes: `UseIndustrialStrategy` and `DeclineStrategyChoice` used to be
// offered BOTH by this bar (`COMMANDS_AREA_TIERS`) AND by the overlay's Strategy page
// (`hud/build/BuildingModal.tsx`'s `StrategyPage`, doc 11 §2–§4) at the same time — two Decline
// buttons on screen, two independent submit paths for the payment command. This describe block
// pins the bar's half of the fix directly: of the four Strategy-choice command types, exactly two
// belong here (`UseProgressiveStrategy`, `UseSpecializedStrategy` — no `editable` payment, or an
// `editable` cardSet an in-bar menu can compose) and exactly two do not
// (`UseIndustrialStrategy`, `DeclineStrategyChoice` — the overlay's Strategy page is their one
// surface, verified from that page's side by `buildStepFlow.test.ts`'s own presence-check tests).
describe('each Strategy-choice command type has exactly one surface (iteration6 integration fix)', () => {
  const STRATEGY_FAMILY: CommandType[] = [
    'UseIndustrialStrategy',
    'UseProgressiveStrategy',
    'UseSpecializedStrategy',
    'DeclineStrategyChoice',
  ]
  const BAR_SURFACE = new Set<CommandType>(['UseProgressiveStrategy', 'UseSpecializedStrategy'])
  const OVERLAY_SURFACE = new Set<CommandType>(['UseIndustrialStrategy', 'DeclineStrategyChoice'])

  it('the bar and the overlay partition the Strategy family — no overlap, no gap', () => {
    for (const type of STRATEGY_FAMILY) {
      const inBar = Object.hasOwn(COMMANDS_AREA_TIERS, type)
      const inOverlayOnly = Object.hasOwn(EXCLUDED_COMMAND_TYPES, type)
      expect(inBar, `${type} bar membership`).toBe(BAR_SURFACE.has(type))
      expect(inOverlayOnly, `${type} excluded-from-bar membership`).toBe(OVERLAY_SURFACE.has(type))
      // Every command type is in exactly one of the two tables (the drift alarm above already
      // proves this generally); restated here per-type for the Strategy family specifically, since
      // that is the exact defect being fixed.
      expect(inBar !== inOverlayOnly, `${type} must be in exactly one of the two tables`).toBe(true)
    }
  })

  it("the overlay's two commands carry a NAMED reason pointing at doc 11's Strategy page, not a generic editable-aspect reason", () => {
    expect(EXCLUDED_COMMAND_TYPES.UseIndustrialStrategy).toMatch(/doc 11/)
    expect(EXCLUDED_COMMAND_TYPES.DeclineStrategyChoice).toMatch(/doc 11|overlay/)
  })

  it('promptedCommandTypes never adds either overlay-owned type, even when the roster names the viewer', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    for (const type of OVERLAY_SURFACE) expect(mine.has(type)).toBe(false)
    for (const type of BAR_SURFACE) expect(mine.has(type)).toBe(true)
  })
})

describe('commandsAreaVisibility — doc 07 §5\'s render-nothing rule', () => {
  it('both tiers empty ⇒ invisible, and the toggle is absent', () => {
    expect(commandsAreaVisibility({ prompted: [], common: [] })).toEqual({
      visible: false,
      tier2Available: false,
    })
  })

  it('prompted non-empty, common empty ⇒ visible, but the toggle is absent (doc 07 §4 checklist item)', () => {
    const prompted = [cmd({ '@type': 'DeclineEventCards', player: 'p1' })]
    expect(commandsAreaVisibility({ prompted, common: [] })).toEqual({
      visible: true,
      tier2Available: false,
    })
  })

  it('prompted empty, common non-empty ⇒ visible, and the toggle is available', () => {
    const common = [cmd({ '@type': 'UseDoubleTime', player: 'p1' })]
    expect(commandsAreaVisibility({ prompted: [], common })).toEqual({
      visible: true,
      tier2Available: true,
    })
  })

  it('both non-empty ⇒ visible, toggle available', () => {
    const prompted = [cmd({ '@type': 'DeclineEventCards', player: 'p1' })]
    const common = [cmd({ '@type': 'UseDoubleTime', player: 'p1' })]
    expect(commandsAreaVisibility({ prompted, common })).toEqual({ visible: true, tier2Available: true })
  })
})

describe('DECISION_PANEL_COMMANDS — commands answered by the decision panel', () => {
  it('names only real command types, every one of them excluded from the bar tiers', () => {
    for (const type of Object.keys(DECISION_PANEL_COMMANDS)) {
      expect(ALL_TYPES_SET.has(type as CommandType), type).toBe(true)
      expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, type), type).toBe(true)
      expect(Object.hasOwn(COMMANDS_AREA_TIERS, type), type).toBe(false)
    }
  })

  it('groups candidates by heading in legal order and ignores everything else', () => {
    const rotate = cmd({ '@type': 'RotateOrderStack', player: 'p1', planet: 'a' })
    const pass = cmd({ '@type': 'PassMobilizeStep', player: 'p1' })
    const decline = cmd({ '@type': 'DeclineOrderStackRotation', player: 'p1' })
    expect(decisionPanelGroups([rotate, pass, decline])).toEqual([
      { title: 'Khala Devotee: rotate an order stack', candidates: [rotate, decline] },
    ])
    expect(decisionPanelGroups([pass])).toEqual([])
  })
})

describe('BOARD_GESTURE_HINTS — decisions answered on the map', () => {
  it('names real excluded types that the decision panel does not also list', () => {
    for (const type of Object.keys(BOARD_GESTURE_HINTS)) {
      expect(ALL_TYPES_SET.has(type as CommandType), type).toBe(true)
      expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, type), type).toBe(true)
      expect(Object.hasOwn(DECISION_PANEL_COMMANDS, type), type).toBe(false)
    }
  })

  it('shows the Psi-Disruptor lines only while legal offers them', () => {
    const retreat = cmd({ '@type': 'RetreatFromPsiDisruptor', player: 'p1', units: [], route: 1, destAreaIndex: 0 })
    expect(boardGestureHints([retreat])).toEqual([BOARD_GESTURE_HINTS.RetreatFromPsiDisruptor])
    expect(boardGestureHints([])).toEqual([])
  })
})
