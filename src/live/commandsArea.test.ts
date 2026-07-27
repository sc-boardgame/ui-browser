import { describe, expect, it } from 'vitest'
import { ALL_COMMAND_TYPES } from 'sc-console/core'
import type { Command, CommandType, PlayerView as WirePlayerView } from 'sc-console/core'
import { commandTypeNeedsConfirm } from './commandBridge'
import {
  COMMANDS_AREA_TIERS,
  EXCLUDED_COMMAND_TYPES,
  commandsAreaEntries,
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

  // [M11] The Strategy family bend (doc 07 §4(b), README §5 decision 4) means the "no editable
  // aspect" rule is no longer exceptionless — it now has EXACTLY two named exceptions. Asserting
  // the exception set by name (not just "some entries may be editable") keeps this a drift alarm
  // rather than a rule that quietly stopped meaning anything.
  const STRATEGY_BEND_EXCEPTIONS = new Set<CommandType>(['UseIndustrialStrategy', 'UseSpecializedStrategy'])

  it('no COMMANDS_AREA_TIERS entry carries an editable aspect, EXCEPT the two named Strategy-bend exceptions (doc 07 §1\'s rule, M11)', () => {
    for (const type of Object.keys(COMMANDS_AREA_TIERS)) {
      const needsConfirm = commandTypeNeedsConfirm(type as CommandType)
      if (STRATEGY_BEND_EXCEPTIONS.has(type as CommandType)) {
        expect(needsConfirm, `${type} was expected to carry an editable aspect (it's the M11 bend) — spec drifted?`).toBe(true)
      } else {
        expect(needsConfirm, `${type} has an editable aspect but is in the bar`).toBe(false)
      }
    }
  })

  it('UseIndustrialStrategy/UseSpecializedStrategy are classified prompted — the Strategy-family bend (M11, doc 07 §4(b))', () => {
    expect(COMMANDS_AREA_TIERS.UseIndustrialStrategy).toBe('prompted')
    expect(COMMANDS_AREA_TIERS.UseSpecializedStrategy).toBe('prompted')
  })

  it('DiscardCombatCards is excluded, never admitted alongside its Strategy siblings (decision 4 names it as the exception)', () => {
    expect(Object.hasOwn(COMMANDS_AREA_TIERS, 'DiscardCombatCards')).toBe(false)
    expect(Object.hasOwn(EXCLUDED_COMMAND_TYPES, 'DiscardCombatCards')).toBe(true)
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

  it('RegroupingFrame: DeclineStrategyChoice/UseProgressiveStrategy share pendingStrategyChoices', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('DeclineStrategyChoice')).toBe(true)
    expect(mine.has('UseProgressiveStrategy')).toBe(true)
    expect(promptedCommandTypes(wireViewWithFrame(frame), 'p2').has('DeclineStrategyChoice')).toBe(false)
  })

  // [M11, doc 07 §4(b)] UseIndustrialStrategy/UseSpecializedStrategy share the SAME roster as
  // DeclineStrategyChoice/UseProgressiveStrategy — pendingStrategyChoices names the player who
  // owes the whole 4-way choice, not a per-command field.
  it('RegroupingFrame: UseIndustrialStrategy/UseSpecializedStrategy are prompted off the SAME pendingStrategyChoices roster (M11)', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: ['p1'],
    }
    const mine = promptedCommandTypes(wireViewWithFrame(frame), 'p1')
    expect(mine.has('UseIndustrialStrategy')).toBe(true)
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
      { '@kind': 'ExecutionFrame', current: 'p1', revealed: null },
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

  it('two DeclineStrategyChoice candidates (different cards) yield two entries, not one', () => {
    const a = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 'ec-1' })
    const b = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 'ec-2' })
    const prompted = new Set<CommandType>(['DeclineStrategyChoice'])
    expect(commandsAreaEntries([a, b], prompted)).toEqual({ prompted: [a, b], common: [] })
  })

  it('a Tier-2 (common) type is kept unconditionally whenever legal — not gated by promptedTypes', () => {
    const legal = [cmd({ '@type': 'UseDoubleTime', player: 'p1', order: { owner: 'p1' }, card: 'ec-9' })]
    expect(commandsAreaEntries(legal, new Set())).toEqual({ prompted: [], common: legal })
  })

  // [M11] The bar's two new command types derive their entries from `legal` exactly like every
  // other Tier-1 type — the classification table change is the only thing that made this possible,
  // `commandsAreaEntries` itself needed no new branch.
  it('UseIndustrialStrategy/UseSpecializedStrategy are only kept when promptedTypes names them (M11)', () => {
    const industrial = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 'ec-1', payment: [] })
    const specialized = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [1, 2] })
    const legal = [industrial, specialized]

    expect(commandsAreaEntries(legal, new Set())).toEqual({ prompted: [], common: [] })
    expect(
      commandsAreaEntries(legal, new Set<CommandType>(['UseIndustrialStrategy', 'UseSpecializedStrategy'])),
    ).toEqual({ prompted: legal, common: [] })
  })

  it('a destroy command is NEVER promoted to the prompted tier, even when 30 are legal (doc 07 §4)', () => {
    const legal = Array.from({ length: 30 }, (_, i) => cmd({ '@type': 'DestroyUnit', player: 'p1', unit: `u${i}` }))
    const maximal = new Set<CommandType>(ALL_COMMAND_TYPES) // as generous as promptedTypes can be
    expect(commandsAreaEntries(legal, maximal)).toEqual({ prompted: [], common: [] })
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
