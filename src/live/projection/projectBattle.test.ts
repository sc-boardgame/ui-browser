/**
 * `projectBattle` — Iteration 9, milestone **A.1**.
 *
 * ## Why this fixture looks the way it does (H5)
 *
 * The repo has twice shipped derivations whose fixtures only ever exercised the **identity case**;
 * iteration 7's negative control measured 192 of 256 cases disagreeing, and the 64 that agreed were
 * exactly the identity. So nothing here is symmetric or identity-spelled by default:
 *
 *  - the planet is `bhekar_ro`, whose **ui spelling differs** (`bhekarro`);
 *  - `areaIndex` is 1, not 0;
 *  - the **viewer is the DEFENDER**, so `viewer`/`opponent` is not `attacker`/`defender`;
 *  - every `PlayerId` **contains a dash**, so an id-parsing bug in the `bu-…|…|…` encoding shows up;
 *  - the two sides have **different unit types, different races and asymmetric supporter counts**;
 *  - one attacker unit is a type the catalog does not carry at all;
 *  - the wire's `skirmishes` array is **shorter than `skirmishCount`**, the live turn-1 shape;
 *  - one row names a **destroyed** front-line unit and a **destroyed** supporter;
 *  - a third player's unit stands in the contested area, and two more units stand one area / one
 *    planet away.
 *
 * Every case is additionally re-run with the viewer as ATTACKER and as a SPECTATOR.
 *
 * ## The four negative controls
 *
 * `describe('negative controls')` at the bottom pins, per defect, the exact number of cases in an
 * 81-cell matrix (9 steps × 3 seats × 3 wire-row-counts) on which the plausible-but-wrong
 * projection disagrees with this one — including the case that matters most, that the raw-`planetId`
 * copy disagrees on **all 81** for `bhekar_ro` and on **none** for `tarsonis`.
 */
import { BASE_RULESET_BATTLE, BASE_RULESET_EXECUTION, BASE_RULESET_PLAYER, BASE_RULESET_SKIRMISH, BASE_RULESET_SKIRMISH_RESOLUTION, BASE_RULESET_STATE, forcedDestroyPause } from '../../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import type {
  AdaptiveStrategyDraw,
  BattleFrame,
  BattleSide,
  BattleStep,
  CardPlacement,
  Faction,
  MapEntry,
  PendingBattleDecision,
  Player,
  PlayerView,
  Skirmish,
  TriggeredSplash,
  Unit,
  UnitId,
} from 'sc-console/core'
import { planetId } from '../../engine/types'
import type { Catalog } from '../../engine/types'
import type { CombatState } from '../../state/combatTypes'
import {
  combatLayoutInput,
  playerIdForSide,
  sideOfUnit,
  skirmishCount,
  supportersBySide,
  viewerBattleSide,
} from '../../state/combatModel'
import { projectCatalog } from './projectCatalog'
import { projectBattle, projectBattleIndex, combatUnitId, withConcludedTombstones } from './projectBattle'
import type { BattleUnitCarryOver, ProjectedCombatState } from './projectBattle'
import { sampleCatalog } from './__fixtures__/sampleWireView'

const catalog: Catalog = projectCatalog(sampleCatalog(), false)

// =================================================================================================
// Fixture
// =================================================================================================

const ATTACKER = 'kerri-gan' // KERRIGAN / zerg — a dashed PlayerId on purpose
const DEFENDER = 'ray-nor' // RAYNOR / terran
const THIRD = 'tass-adar' // TASSADAR / protoss — never in the battle

function entry<K, V>(key: K, value: V): MapEntry<K, V> {
  return { key, value }
}

function uid(owner: string, type: string, index: number): UnitId {
  return { owner, type, index }
}

/** The contested area's attacker units. `zerg_hydralisk` is deliberately a type `sampleCatalog()`
 *  does NOT carry, so the `catalog.units[...]?.assist ?? false` degrade is exercised for real. */
const Z1 = uid(ATTACKER, 'zerg_zergling', 1)
const Z2 = uid(ATTACKER, 'zerg_zergling', 2)
const Z3 = uid(ATTACKER, 'zerg_zergling', 3)
const H4 = uid(ATTACKER, 'zerg_hydralisk', 4)
const QUEEN = uid(ATTACKER, 'zerg_queen', 1) // the one Assist unit in the fixture
/** The contested area's defender units. */
const M1 = uid(DEFENDER, 'terran_marine', 1)
const M2 = uid(DEFENDER, 'terran_marine', 2)
const M3 = uid(DEFENDER, 'terran_marine', 3)
const M4 = uid(DEFENDER, 'terran_marine', 4)
/** Ids the frame names but `state.units` does NOT carry — units resolution has destroyed.
 *
 *  > **CORRECTION (A.1) to `combatTypes.ts`'s `CombatSkirmish.attackerUnit` note.** It says the wire
 *  > has `attackerUnit: UnitId`, *"always present"*, and that a projected frame therefore never
 *  > produces the widened `null`. Measured against `../ui-console`'s real `Skirmish`: the field is
 *  > indeed non-nullable on the wire (a `null` here does not even type-check, which is why this
 *  > fixture cannot express one) — **and that is exactly why the projection produces `null` anyway**.
 *  > `BattleApplier.applySkirmishResolved` rebuilds a resolved row with its unit ids untouched and
 *  > only the two `CardPlacement`s emptied, so a step-7 frame keeps naming units that have left
 *  > `state.units`. The widening stays, for a reason nobody anticipated. */
const GHOST_FRONT = uid(ATTACKER, 'zerg_zergling', 99)
const GHOST_SUPPORT = uid(DEFENDER, 'terran_marine', 98)

const BATTLE_UNITS: UnitId[] = [Z1, Z2, Z3, H4, QUEEN, M1, M2, M3, M4]

function player(id: string, faction: Faction, hand: number[], modules: MapEntry<string, number>[]): Player {
  return {
    id,
    faction,
    conquestPoints: 0,
    workerPool: { available: 0, unavailable: 0, working: [] },
    buildingLevels: [],
    moduleCounts: modules as Player['moduleCounts'],
    combatCardDrawPile: [],
    hand,
    discardPile: [],
    technologyDeck: [],
    playAreaTechnologies: [],
    eliminated: false,
      ...BASE_RULESET_PLAYER,
  }
}

function placement(standard: number | null, over: Partial<CardPlacement> = {}): CardPlacement {
  return { standard, reinforcement: null, standardFromDeck: false, faceUp: false, ...over }
}

function skirmish(over: Partial<Skirmish> = {}): Skirmish {
  return {
    attackerUnit: Z1,
    defenderUnit: M1,
    supportingUnits: [],
    attackerCards: placement(null),
    defenderCards: placement(null),
    splashTriggeredBy: [],
        ...BASE_RULESET_SKIRMISH,
    ...over,
  }
}

/**
 * The four canonical rows. Row 0 is fully populated with **asymmetric** supporter counts (two
 * opponent-side supporters, one viewer-side) and no cards; row 1 names a **destroyed** front-line
 * unit plus a **destroyed** supporter and has both standards placed; rows 2/3 are already-resolved
 * rows whose front lines were destroyed outright — the shape a real step-7 frame carries, and the
 * only shape the wire's non-nullable `Skirmish.attackerUnit` even allows for an empty row.
 */
function rows(): Skirmish[] {
  return [
    skirmish({ attackerUnit: Z1, defenderUnit: M1, supportingUnits: [Z2, Z3, M2] }),
    skirmish({
      attackerUnit: GHOST_FRONT,
      defenderUnit: M3,
      supportingUnits: [QUEEN, GHOST_SUPPORT],
      attackerCards: placement(7),
      defenderCards: placement(9),
    }),
    skirmish({ attackerUnit: uid(ATTACKER, 'zerg_zergling', 96), defenderUnit: uid(DEFENDER, 'terran_marine', 95) }),
    skirmish({ attackerUnit: uid(ATTACKER, 'zerg_zergling', 94), defenderUnit: uid(DEFENDER, 'terran_marine', 93) }),
  ]
}

interface BattleOpts {
  viewer?: string
  step?: BattleStep
  awaiting?: BattleSide | null
  planet?: string
  areaIndex?: number
  /** How many of `rows()` the wire actually carries — the live "grows from zero" shape. */
  wireRows?: number
  skirmishes?: Skirmish[]
  pending?: PendingBattleDecision | null
  mustPlayCardsFirstFaceUp?: BattleSide | null
  battleWideDetector?: BattleSide[]
  triggeredSplash?: TriggeredSplash[]
  pendingAdaptiveDraw?: AdaptiveStrategyDraw | null
  /** Drop the `BattleFrame` below an `ExecutionFrame`, to prove `topFrame` and not `findFrame`. */
  battleNotOnTop?: boolean
  noBattle?: boolean
  extraUnits?: Unit[]
  /** Units to take OFF the board entirely — the wire shape of "the engine destroyed this"
   *  (`Applier.applyUnitDestroyed` is `state.units().minus(event.unit())`, nothing more). Used by
   *  the splash block below, which needs to destroy a unit no skirmish row names. */
  withoutUnits?: UnitId[]
}

function battleView(opts: BattleOpts = {}): PlayerView {
  const {
    viewer = DEFENDER,
    step = 'ASSIGN_SUPPORT',
    awaiting = 'DEFENDER',
    planet = 'bhekar_ro',
    areaIndex = 1,
    wireRows = 2,
    skirmishes = rows().slice(0, wireRows),
    pending = null,
    mustPlayCardsFirstFaceUp = null,
    battleWideDetector = [],
    triggeredSplash = [],
    pendingAdaptiveDraw = null,
    battleNotOnTop = false,
    noBattle = false,
    extraUnits = [],
    withoutUnits = [],
  } = opts
  const gone = new Set(withoutUnits.map(combatUnitId))

  const frame: BattleFrame = {
    '@kind': 'BattleFrame',
    step,
    awaiting,
    order: { owner: ATTACKER, type: 'MOBILIZE', special: false, index: 0 },
    planet,
    areaIndex,
    attacker: ATTACKER,
    defender: DEFENDER,
    skirmishes,
    pending,
    battleWideDetector,
    triggeredSplash,
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp,
    pendingAdaptiveDraw,
    ...BASE_RULESET_BATTLE,
  }
  const execution = { '@kind': 'ExecutionFrame' as const, current: ATTACKER, revealed: null, ...BASE_RULESET_EXECUTION }
  const stack = noBattle ? [execution] : battleNotOnTop ? [execution, frame] : [frame]

  const units: Unit[] = [
    // ⚠ `withoutUnits` is applied HERE, to the standing army only, and `extraUnits` is appended
    // AFTER it. That ordering is the whole point of the pair: "destroyed" and "retreated" differ
    // only in whether the same `UnitId` reappears somewhere else on the board, so the retreat case
    // is written as `withoutUnits: [X]` PLUS `extraUnits: [{id: X, …another area}]`. Filtering the
    // concatenation instead would delete the re-added entry too and silently turn every retreat
    // test into a destruction test that passes for the wrong reason.
    ...BATTLE_UNITS.map((id) => unitAt(id, planet, areaIndex)).filter((u) => !gone.has(combatUnitId(u.id))),
    // Noise the contested-area filter must exclude: same planet one area away, another planet
    // entirely, and a third player standing right in the contested area.
    unitAt(uid(DEFENDER, 'terran_marine', 50), planet, areaIndex + 1),
    unitAt(uid(ATTACKER, 'zerg_zergling', 51), 'tarsonis', areaIndex),
    unitAt(uid(THIRD, 'protoss_zealot', 52), planet, areaIndex),
    ...extraUnits,
  ]

  const hands: Record<string, number[]> = { [ATTACKER]: [], [DEFENDER]: [], [THIRD]: [] }
  hands[viewer] = [11, 22, 33] // only the viewer's own hand is ever unredacted

  return {
    player: viewer,
    state: {
      flow: { round: 3, firstPlayer: ATTACKER, turnOrder: [ATTACKER, DEFENDER, THIRD], stack },
      rng: null,
      ruleset: { broodWar: false, variants: [] },
      players: [
        entry(ATTACKER, player(ATTACKER, 'KERRIGAN', hands[ATTACKER]!, [entry('SUPPLY', 2), entry('AIR_SUPPORT', 1)])),
        entry(DEFENDER, player(DEFENDER, 'RAYNOR', hands[DEFENDER]!, [entry('RESEARCH_AND_DEVELOPMENT', 1)])),
        entry(THIRD, player(THIRD, 'TASSADAR', hands[THIRD]!, [])),
      ],
      planets: [],
      routes: [],
      units: units.map((u) => entry(u.id, u)),
      orders: [],
      orderStacks: [],
      bases: [],
      transports: [],
      resourceCards: [],
      eventCards: [],
      eventDeck: [],
      ...BASE_RULESET_STATE,
    },
    orderStacks: [],
    drawnEventCardCounts: [],
    // `PlayerView.handSizes` omits the viewer's OWN entry — mirrored faithfully.
    handSizes: [entry(ATTACKER, 5), entry(DEFENDER, 4), entry(THIRD, 9)].filter((e) => e.key !== viewer),
    combatCardDrawPileSizes: [],
    technologyDeckSizes: [],
    eventDeckSize: 0,
  }
}

const project = (opts: BattleOpts = {}) => projectBattle(battleView(opts), catalog)
const stateOf = (opts: BattleOpts = {}): ProjectedCombatState => {
  const projection = project(opts)
  if (!projection) throw new Error('expected a battle projection')
  return projection.state
}

/** The projected state as the store will hold it, so `combatModel`'s real functions can be run
 *  against it. `open` is the one field `openCombat` forces itself. */
const asCombatState = (s: ProjectedCombatState): CombatState => ({ ...s, open: true })

const id = combatUnitId

// =================================================================================================

describe('projectBattle — the null contract', () => {
  it('returns null when no BattleFrame is open at all', () => {
    expect(project({ noBattle: true })).toBeNull()
  })

  it('returns null when a BattleFrame sits BELOW the top frame (topFrame, not findFrame)', () => {
    // `Rejection.CannotDestroyDuringBattle` exists precisely because this state is reachable; every
    // engine battle guard keys on stack position 0. `findFrame` would open the viewport for a
    // battle that is not the thing currently being asked about.
    const view = battleView({ battleNotOnTop: true })
    expect(view.state.flow.stack.some((f) => f['@kind'] === 'BattleFrame')).toBe(true)
    expect(projectBattle(view, catalog)).toBeNull()
    expect(projectBattleIndex(view)).toBeNull()
  })

  it('returns null for an empty frame stack rather than throwing', () => {
    const view = battleView()
    view.state.flow.stack = []
    expect(projectBattle(view, catalog)).toBeNull()
  })
})

describe('projectBattle — the direct copies', () => {
  it('copies step, areaIndex (0-based), attacker and defender verbatim, and takes viewer from wire.player', () => {
    const s = stateOf()
    expect(s.step).toBe('ASSIGN_SUPPORT')
    expect(s.areaIndex).toBe(1)
    expect(s.attacker).toBe(ATTACKER)
    expect(s.defender).toBe(DEFENDER)
    expect(s.viewer).toBe(DEFENDER)
  })

  it('copies awaiting verbatim EVEN WHEN STALE — the projection never second-guesses the wire', () => {
    // The engine never clears `awaiting` on a step advance and emits no `BattleSideAwaited` entering
    // ESTABLISH_SKIRMISHES, so a live frame really does carry a leftover DEFENDER here.
    // `combatModel.actingBattleSide` is the only legitimate reader and hard-codes ATTACKER for this
    // step; a projection that "helpfully" corrected the field would hide the staleness from it.
    const s = stateOf({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(s.awaiting).toBe('DEFENDER')
    expect(stateOf({ awaiting: null }).awaiting).toBeNull()
  })

  it('mustPlayCardsFirstFaceUp is projected verbatim (unaffected by the pending-shape change)', () => {
    expect(stateOf().mustPlayCardsFirstFaceUp).toBeNull()
    expect(stateOf({ mustPlayCardsFirstFaceUp: 'DEFENDER' }).mustPlayCardsFirstFaceUp).toBe('DEFENDER')
  })
})

// -------------------------------------------------------------------------------------------------
// `pending` — the real shape (iteration 10, S.1), not `pendingDecision`'s boolean collapse
// -------------------------------------------------------------------------------------------------

describe('projectBattle — pending is null when nothing is pending', () => {
  it('is null, never false or undefined', () => {
    expect(stateOf().pending).toBeNull()
  })
})

describe('projectBattle — a SkirmishResolution pending', () => {
  it('projects ALL FOUR FACETS at once, populated simultaneously (H5 — one facet proves nothing)', () => {
    // `PendingBattleDecision.java:14-22`, verbatim: the four Step-7 concerns are NOT mutually
    // exclusive alternatives — one `decide` call can open a cloak-withdrawal pause for one side and
    // a target choice for the other, on the SAME skirmishIndex, simultaneously. A fixture that only
    // ever sets one facet cannot distinguish a correct "four independent fields" projection from a
    // wrong "one facet wins" one — so this fixture sets all four, non-trivially, at once.
    const pending: PendingBattleDecision = {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 2,
      awaitingCancelReplacement: ['ATTACKER'],
      awaitingTargetChoice: ['DEFENDER'],
      awaitingCloakWithdrawal: [entry('ATTACKER', Z2), entry('DEFENDER', M2)],
      awaitingAbilityChoice: forcedDestroyPause('ATTACKER'),
      awaitingRechargeChoice: null,
    }
    const s = stateOf({ pending })
    expect(s.pending).toEqual({
      '@kind': 'SkirmishResolution',
      skirmishIndex: 2,
      awaitingCancelReplacement: ['ATTACKER'],
      awaitingTargetChoice: ['DEFENDER'],
      awaitingCloakWithdrawal: { ATTACKER: id(Z2), DEFENDER: id(M2) },
      // The projection keeps the DERIVED `awaitingEndOfDestroyChoice` (engine `315ff9c` folded it
      // into the tagged `AbilityPause` slot, and `FORCED_DESTROY` is exactly what it used to mean)
      // alongside the raw pause, so every existing reader keeps its precise old meaning.
      awaitingEndOfDestroyChoice: 'ATTACKER',
      awaitingAbilityChoice: forcedDestroyPause('ATTACKER'),
      awaitingRechargeChoice: null,
    })
  })

  it('a facet with nothing owed projects as empty/null, not dropped', () => {
    const pending: PendingBattleDecision = {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: [],
      ...BASE_RULESET_SKIRMISH_RESOLUTION,
    }
    expect(stateOf({ pending }).pending).toEqual({
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: {},
      awaitingEndOfDestroyChoice: null,
      ...BASE_RULESET_SKIRMISH_RESOLUTION,
    })
  })

  it('does NOT flip awaitingEndOfDestroyChoice to the actor — it stays the ABILITY OWNER verbatim', () => {
    // The trap the plan names explicitly: this field holds the side whose ability triggered, not
    // the side that must act (that is the opponent). A projection that "helpfully" flips it would
    // silently encode a rule this layer must not know.
    const pending: PendingBattleDecision = {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: [],
      awaitingAbilityChoice: forcedDestroyPause('DEFENDER'),
        awaitingRechargeChoice: null,
    }
    const s = stateOf({ pending })
    expect(s.pending).toMatchObject({ awaitingEndOfDestroyChoice: 'DEFENDER' })
  })

  it('the cloak-withdrawal unit id is never a dangling id crash — combatUnitId is pure formatting', () => {
    // The id format never looks anything up, so it never throws whatever it is handed. Two ids
    // prove it, on opposite sides of the tombstone rule: GHOST_FRONT is destroyed AND named by the
    // frame, so it resolves to a tombstone; UNNAMED is named by nothing at all, so it resolves to
    // nothing — and `awaitingCloakWithdrawal` carries either one verbatim, unfiltered.
    const UNNAMED = uid(ATTACKER, 'zerg_zergling', 97)
    const pendingOf = (unit: UnitId): PendingBattleDecision => ({
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: [entry('ATTACKER', unit)],
      ...BASE_RULESET_SKIRMISH_RESOLUTION,
    })
    for (const unit of [GHOST_FRONT, UNNAMED]) {
      expect(() => stateOf({ pending: pendingOf(unit) })).not.toThrow()
      expect(stateOf({ pending: pendingOf(unit) }).pending).toMatchObject({
        awaitingCloakWithdrawal: { ATTACKER: id(unit) },
      })
    }
    // No skirmish names UNNAMED, so nothing tombstones it — the projection does not invent units
    // for ids that only a `pending` facet mentions.
    expect(stateOf({ pending: pendingOf(UNNAMED) }).units[id(UNNAMED)]).toBeUndefined()
    expect(stateOf({ pending: pendingOf(GHOST_FRONT) }).units[id(GHOST_FRONT)]).toMatchObject({
      destroyed: true,
    })
  })
})

describe('projectBattle — a Retreat pending', () => {
  it('projects side and requiredCount verbatim', () => {
    const pending: PendingBattleDecision = { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 2 }
    expect(stateOf({ pending }).pending).toEqual({ '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 2 })
  })
})

// -------------------------------------------------------------------------------------------------
// The splash queue, adaptive draw, battle-wide detector — the dropped fields the resolution UI needs
// -------------------------------------------------------------------------------------------------

describe('projectBattle — triggeredSplash, the step-8 stall signal', () => {
  it('projects the queue in WIRE ORDER, verbatim, with pending null throughout', () => {
    // `frame.pending` stays `null` at RESOLVE_SPLASH_DAMAGE even while a splash casualty is owed
    // (doc 01 §A.2 row 3) — `triggeredSplash` is the ONLY signal. This fixture proves both halves:
    // pending really is null here, and the queue really does carry the entries, in order.
    const triggeredSplash: TriggeredSplash[] = [
      { '@kind': 'CardTriggered', side: 'ATTACKER', card: 7 },
      { '@kind': 'ExtraCasualty', side: 'DEFENDER' },
    ]
    const s = stateOf({ step: 'RESOLVE_SPLASH_DAMAGE', triggeredSplash })
    expect(s.pending).toBeNull()
    expect(s.triggeredSplash).toEqual([
      { '@kind': 'CardTriggered', side: 'ATTACKER', card: 7 },
      { '@kind': 'ExtraCasualty', side: 'DEFENDER' },
    ])
  })

  it('is an empty array, not null or undefined, when nothing has triggered', () => {
    expect(stateOf().triggeredSplash).toEqual([])
  })
})

describe('projectBattle — pendingAdaptiveDraw', () => {
  it('is null until Adaptive Strategy is used', () => {
    expect(stateOf().pendingAdaptiveDraw).toBeNull()
  })

  it('projects the draw verbatim, candidate ids included (upstream does not redact them either)', () => {
    const pendingAdaptiveDraw: AdaptiveStrategyDraw = {
      side: 'DEFENDER',
      skirmishIndex: 1,
      candidateA: 3,
      candidateB: 9,
    }
    expect(stateOf({ pendingAdaptiveDraw }).pendingAdaptiveDraw).toEqual({
      side: 'DEFENDER',
      skirmishIndex: 1,
      candidateA: 3,
      candidateB: 9,
    })
  })
})

describe('projectBattle — battleWideDetector', () => {
  it('projects the side list verbatim', () => {
    expect(stateOf().battleWideDetector).toEqual([])
    expect(stateOf({ battleWideDetector: ['ATTACKER'] }).battleWideDetector).toEqual(['ATTACKER'])
  })
})

describe('projectBattle — Skirmish.splashTriggeredBy, per row', () => {
  it('is projected verbatim per skirmish row', () => {
    const custom = rows()
    custom[0]!.splashTriggeredBy = ['ATTACKER']
    const s = stateOf({ skirmishes: custom.slice(0, 2) })
    expect(s.skirmishes[0]!.splashTriggeredBy).toEqual(['ATTACKER'])
    expect(s.skirmishes[1]!.splashTriggeredBy).toEqual([])
  })

  it('a padded row carries an empty splashTriggeredBy, never undefined', () => {
    expect(stateOf({ wireRows: 0 }).skirmishes[0]!.splashTriggeredBy).toEqual([])
  })
})

describe('projectBattle — planetId is MAPPED, never copied', () => {
  it('resolves an engine id whose ui spelling differs to a NON-NULL planetsMeta name', () => {
    const s = stateOf({ planet: 'bhekar_ro' })
    expect(s.planetId).toBe('bhekarro')
    // Read from the projected catalog, not a literal — this is the lookup CombatHeader performs.
    expect(catalog.planetsMeta[planetId(s.planetId)]?.name).toBe('Bhekar Ro')
  })

  it('NEGATIVE CONTROL: the raw engine id resolves to NOTHING in planetsMeta', () => {
    // The silent degrade the mapping exists to prevent: `combatTitle(null, n)` would render the bare
    // word "Combat" instead of "Combat — Bhekar Ro Area 2", on data that was never absent.
    expect(catalog.planetsMeta[planetId('bhekar_ro')]).toBeUndefined()
  })

  it('is identical for an identity-spelled planet — which is exactly why the identity case proves nothing', () => {
    const s = stateOf({ planet: 'tarsonis' })
    expect(s.planetId).toBe('tarsonis')
    expect(catalog.planetsMeta[planetId(s.planetId)]?.name).toBe('Tarsonis')
  })

  it('falls back to the raw engine id for an unknown planet rather than emitting an empty string', () => {
    expect(stateOf({ planet: 'not_a_planet' }).planetId).toBe('not_a_planet')
  })
})

describe('projectBattle — units are filtered to the contested area', () => {
  it('keeps only the two battle owners’ units in (planet, areaIndex), plus the frame’s tombstones', () => {
    const s = stateOf()
    // The nine LIVE units are exactly the contested-area filter's output, and every one of them is
    // alive — no live unit is ever marked destroyed.
    const live = Object.values(s.units).filter((u) => !u.destroyed)
    expect(live.map((u) => u.id).sort()).toEqual(BATTLE_UNITS.map(id).sort())
    // The two the frame still names but the board no longer carries are tombstones — see the crash
    // -class describe block below for the whole contract.
    const wrecks = Object.values(s.units).filter((u) => u.destroyed)
    expect(wrecks.map((u) => u.id).sort()).toEqual([id(GHOST_FRONT), id(GHOST_SUPPORT)].sort())
  })

  it('excludes a third player standing in the contested area, and both off-area/off-planet units', () => {
    const s = stateOf()
    expect(Object.keys(s.units).some((k) => k.includes(THIRD))).toBe(false)
    expect(s.units[id(uid(DEFENDER, 'terran_marine', 50))]).toBeUndefined() // one area away
    expect(s.units[id(uid(ATTACKER, 'zerg_zergling', 51))]).toBeUndefined() // another planet
  })

  it('carries the RAW wire def id, the owner’s race, and assist read from the catalog', () => {
    const s = stateOf()
    expect(s.units[id(M1)]).toEqual({
      id: id(M1),
      owner: DEFENDER,
      unitDefId: 'terran_marine', // raw, never the stripped model-registry id
      race: 'terran',
      assist: false,
    })
    expect(s.units[id(QUEEN)]).toMatchObject({ race: 'zerg', assist: true })
    expect(s.units[id(Z1)]).toMatchObject({ race: 'zerg', assist: false })
  })

  it('[ui-browser#101] flags a hero (wire heroFrom set) so it renders on its hero token; ordinary units carry no flag', () => {
    const heroM1: Unit = { ...unitAt(M1, 'bhekar_ro', 1), heroFrom: 'some_hero_card' as never }
    const s = stateOf({ withoutUnits: [M1], extraUnits: [heroM1] })
    expect(s.units[id(M1)]).toMatchObject({ unitDefId: 'terran_marine', hero: true })
    expect(s.units[id(Z1)]).not.toHaveProperty('hero')
  })

  it('degrades assist to false for a unit type the catalog does not carry', () => {
    expect(catalog.units[('zerg_hydralisk' as unknown) as never]).toBeUndefined()
    expect(stateOf().units[id(H4)]).toMatchObject({ unitDefId: 'zerg_hydralisk', assist: false })
  })

  it('emits ids in the wire UnitId’s own components, separated by | and never parsed back', () => {
    // Both PlayerIds contain a dash; a `-` separator here would be ambiguous.
    expect(id(M1)).toBe(`bu-${DEFENDER}|terran_marine|1`)
    const index = projectBattleIndex(battleView())!
    expect(index.unitIdByCombatUnitId.get(id(M1))).toEqual(M1)
    expect(index.unitIdByCombatUnitId.size).toBe(BATTLE_UNITS.length)
  })

  it('is stable across reseeds — same input, same ids and same order', () => {
    expect(Object.keys(stateOf().units)).toEqual(Object.keys(stateOf().units))
    expect(project()!.index.unitIdByCombatUnitId).toEqual(projectBattleIndex(battleView())!.unitIdByCombatUnitId)
  })
})

describe('projectBattle — skirmishes are padded to skirmishCount', () => {
  const targetRows = (includeDestroyed = false) => {
    const s = stateOf()
    const owned = (o: string) =>
      Object.values(s.units).filter((u) => u.owner === o && (includeDestroyed || !u.destroyed))
    return skirmishCount(owned(ATTACKER), owned(DEFENDER))
  }

  it('the fixture is genuinely asymmetric in TYPE while its eligible counts tie at 4', () => {
    // 4 non-Assist attacker units (the Queen's Assist excludes her) vs 4 marines.
    expect(targetRows()).toBe(4)
  })

  it('NEGATIVE CONTROL: counting the destroyed tombstones as fighters pads a phantom fifth row', () => {
    // `skirmishCount` counts units that can still FIGHT. The tombstones this projection now puts in
    // `units` must be excluded from it, or every casualty would ADD a row to the board instead of
    // eventually removing one. The production filter is `projectBattle`'s own `unitsOf`.
    expect(targetRows(true)).toBe(5)
    expect(stateOf({ wireRows: 2 }).skirmishes).toHaveLength(targetRows())
  })

  it('pads a SHORT wire array to exactly skirmishCount rows', () => {
    expect(stateOf({ wireRows: 2 }).skirmishes).toHaveLength(4)
    expect(stateOf({ wireRows: 1 }).skirmishes).toHaveLength(4)
  })

  it('gives turn 1 drop targets when the wire array is still EMPTY', () => {
    // The live shape of `ESTABLISH_SKIRMISHES`: a wire Skirmish exists only once PairSkirmish has
    // created it. Unpadded, turn 1 would have zero drop targets and therefore no gesture at all.
    const s = stateOf({ step: 'ESTABLISH_SKIRMISHES', wireRows: 0 })
    expect(s.skirmishes).toHaveLength(4)
    expect(s.skirmishes.every((r) => r.attackerUnit === null && r.defenderUnit === null)).toBe(true)
  })

  it('a padded row is fully empty and never aliases another row’s placements', () => {
    const s = stateOf({ wireRows: 0 })
    expect(s.skirmishes[0]).toEqual({
      attackerUnit: null,
      defenderUnit: null,
      supportingUnits: [],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      splashTriggeredBy: [],
    })
    expect(s.skirmishes[0]!.attackerCards).not.toBe(s.skirmishes[1]!.attackerCards)
    expect(s.skirmishes[0]!.supportingUnits).not.toBe(s.skirmishes[1]!.supportingUnits)
  })

  it('never TRUNCATES: a wire array longer than skirmishCount keeps every server row', () => {
    // Reachable once resolution destroys units: skirmishCount falls below the rows the frame carries.
    const s = stateOf({ wireRows: 4, extraUnits: [] })
    expect(s.skirmishes).toHaveLength(4)
    const fewer = projectBattle(battleView({ wireRows: 4 }), {
      ...catalog,
      // Every unit prints Assist ⇒ frontLineEligibleCount is 1 a side ⇒ skirmishCount 1.
      units: Object.fromEntries(
        Object.entries(catalog.units).map(([k, v]) => [k, { ...v, assist: true }]),
      ) as Catalog['units'],
    })!
    expect(fewer.state.skirmishes).toHaveLength(4)
  })
})

describe('projectBattle — cards', () => {
  it('copies the four CardPlacement fields, faceUp included', () => {
    const custom = rows()
    custom[0]!.attackerCards = placement(7, { reinforcement: 8, standardFromDeck: true, faceUp: true })
    const s = stateOf({ skirmishes: custom.slice(0, 2) })
    expect(s.skirmishes[0]!.attackerCards).toEqual({
      standard: 7,
      reinforcement: 8,
      standardFromDeck: true,
      faceUp: true,
    })
  })

  it('faceUp is projected verbatim and is NOT re-derived from the step', () => {
    // `faceUp` records a forced-face-up PLACEMENT (Advanced Reconnaissance / Parasite), carried
    // through redaction untouched. Resolution reveals cards by a different mechanism and never sets
    // it — so a resolution step must not manufacture a `true` here.
    const custom = rows()
    custom[1]!.attackerCards = placement(7, { faceUp: false })
    const s = stateOf({ step: 'RESOLVE_SKIRMISHES', skirmishes: custom.slice(0, 2) })
    expect(s.skirmishes[1]!.attackerCards.faceUp).toBe(false)
  })
})

// -------------------------------------------------------------------------------------------------
// ⚠⚠ The crash class
// -------------------------------------------------------------------------------------------------

describe('projectBattle — a destroyed unit the frame still names (the blank-page crash class)', () => {
  it('the fixture really does name units absent from state.units', () => {
    const view = battleView({ wireRows: 2 })
    const named = view.state.flow.stack[0] as BattleFrame
    expect(named.skirmishes[1]!.attackerUnit).toEqual(GHOST_FRONT)
    expect(named.skirmishes[1]!.supportingUnits).toContainEqual(GHOST_SUPPORT)
    expect(view.state.units.some((e) => e.value.id.index === 99)).toBe(false)
  })

  it('does not throw, and KEEPS the destroyed front-line unit as a resolvable tombstone', () => {
    // > **CORRECTION (this task — maintainer requirement).** This test used to read
    // > `expect(s.skirmishes[1]!.attackerUnit).toBeNull() // destroyed → null, never a tombstone id`.
    // > The maintainer has asked for the destroyed unit's own model, lying on its side — so the row
    // > must go on naming it and `units` must resolve it. A.1's rejection of a tombstone is
    // > overturned on the record; see `projectBattle.ts`'s header CORRECTION. **The invariant that
    // > mattered is unchanged and is asserted harder below: no emitted id is unresolvable.**
    const s = stateOf({ wireRows: 2 })
    expect(s.skirmishes[1]!.attackerUnit).toBe(id(GHOST_FRONT))
    expect(s.units[id(GHOST_FRONT)]).toBeDefined() // …and it resolves, which is the whole point
    expect(s.skirmishes[1]!.defenderUnit).toBe(id(M3)) // the surviving half is untouched
  })

  it('keeps the destroyed supporter in the row, in wire order, beside the survivors', () => {
    const s = stateOf({ wireRows: 2 })
    expect(s.skirmishes[1]!.supportingUnits).toEqual([id(QUEEN), id(GHOST_SUPPORT)])
  })

  it('derives the tombstone from the UnitId itself — nothing about it is fabricated', () => {
    // The acceptance that stops a tombstone being a lie: `unitDefId` is the `UnitId`'s own `type`
    // and `owner` its own `owner`, so a wreck renders the model that unit rendered while it stood.
    // Asserted against the LIVE units of the same type in the same fixture, never against a literal.
    const s = stateOf({ wireRows: 2 })
    const wreckFront = s.units[id(GHOST_FRONT)]!
    const wreckSupport = s.units[id(GHOST_SUPPORT)]!
    // GHOST_FRONT is `uid(ATTACKER, 'zerg_zergling', 99)`; Z1 is a live `zerg_zergling` of the same
    // owner. Every field but the id must match — that is what "same model, same colour" means.
    expect(wreckFront).toEqual({ ...s.units[id(Z1)]!, id: id(GHOST_FRONT), destroyed: true })
    expect(wreckSupport).toEqual({ ...s.units[id(M1)]!, id: id(GHOST_SUPPORT), destroyed: true })
    expect(wreckFront.unitDefId).toBe(GHOST_FRONT.type)
    expect(wreckFront.owner).toBe(GHOST_FRONT.owner)
    expect(wreckFront.race).toBe('zerg') // the OWNER's faction race, not a default
    expect(wreckSupport.race).toBe('terran')
    // …and a live unit is untouched: no `destroyed` key at all, not `destroyed: false`.
    expect(Object.hasOwn(s.units[id(Z1)]!, 'destroyed')).toBe(false)
  })

  it('a unit that left the contested area ALIVE is dropped, never tombstoned', () => {
    // ⚠ The distinction that makes the destruction signal complete. A Step-9 retreat / cloak
    // withdrawal MOVES a unit the frame still names; it stays in `wire.state.units` at another
    // area. Tombstoning on this projection's own contested-area filter would lay a living,
    // retreated unit on its side. Only absence from the WHOLE board is destruction.
    const RETREATED = uid(DEFENDER, 'terran_marine', 77)
    const custom = rows()
    custom[0]!.supportingUnits = [...custom[0]!.supportingUnits, RETREATED]
    const s = stateOf({
      skirmishes: custom.slice(0, 2),
      // Same planet, a DIFFERENT area — alive, off the battlefield.
      extraUnits: [unitAt(RETREATED, 'bhekar_ro', 0)],
    })
    expect(s.units[id(RETREATED)]).toBeUndefined() // not projected — it is not in this battle
    expect(s.skirmishes[0]!.supportingUnits).not.toContain(id(RETREATED)) // and not named either
    // The genuinely destroyed one in the same frame IS tombstoned — the two paths are distinguished
    // by the board, not by the local filter.
    expect(s.units[id(GHOST_SUPPORT)]).toMatchObject({ destroyed: true })
    expect(() => combatLayoutInput(asCombatState(s))).not.toThrow()
  })

  it('a named unit whose owner is neither participant is dropped, never tombstoned', () => {
    // `sideOfUnit` throws on exactly this owner case, so a tombstone here would REOPEN the crash
    // class rather than close it. Degrade to the old behaviour instead.
    // Index 5, deliberately NOT the third player's unit 52 that already stands in the contested
    // area — this one is absent from the board entirely, so only the owner check can save it.
    const THIRD_UNIT = uid(THIRD, 'protoss_zealot', 5)
    const custom = rows()
    custom[0]!.attackerUnit = THIRD_UNIT
    const s = stateOf({ skirmishes: custom.slice(0, 2) })
    expect(s.units[id(THIRD_UNIT)]).toBeUndefined()
    expect(s.skirmishes[0]!.attackerUnit).toBeNull() // the A.1 degrade, still exactly as it was
    expect(() => combatLayoutInput(asCombatState(s))).not.toThrow()
  })

  it('a tombstone the frame NAMES is never staged, and no tombstone is ever nameable by a command', () => {
    // > **CORRECTION (splash fix).** This row used to claim *"never staged"* of every tombstone,
    // > and proved it with `for (…of s.staging[side]) expect(…destroyed).toBeFalsy()`. That is no
    // > longer true and must not be re-asserted: a unit killed by splash while standing UNASSIGNED
    // > is a wreck whose only home is a staging panel, and `projectBattle.ts`'s `stagingFor` no
    // > longer filters wrecks out — see the splash block below, and that function's own comment for
    // > where the "never a drag source" half went (to the affordance, `CombatStagingArea`).
    // >
    // > What this row is actually about is preserved exactly: a tombstone the frame NAMES sits in
    // > the slot it died in, never in a panel, because `assigned` holds its id.
    const s = stateOf({ wireRows: 2 })
    for (const side of ['viewer', 'opponent'] as const) {
      expect(s.staging[side]).not.toContain(id(GHOST_FRONT))
      expect(s.staging[side]).not.toContain(id(GHOST_SUPPORT))
    }
    // The command bridge's reverse lookup carries LIVE units only — so no battle command can even
    // be addressed to a wreck. Both projection entry points agree, which is what stops them
    // drifting.
    const index = project({ wireRows: 2 })!.index
    expect(index.unitIdByCombatUnitId.has(id(GHOST_FRONT))).toBe(false)
    expect(index.unitIdByCombatUnitId.has(id(GHOST_SUPPORT))).toBe(false)
    expect(index.unitIdByCombatUnitId).toEqual(projectBattleIndex(battleView({ wireRows: 2 }))!.unitIdByCombatUnitId)
  })

  it('emits NO id anywhere that state.units cannot resolve', () => {
    const s = stateOf({ wireRows: 4 })
    for (const row of s.skirmishes) {
      for (const unitId of [row.attackerUnit, row.defenderUnit, ...row.supportingUnits]) {
        if (unitId !== null) expect(s.units[unitId]).toBeDefined()
      }
    }
    for (const side of ['viewer', 'opponent'] as const) {
      for (const unitId of s.staging[side]) expect(s.units[unitId]).toBeDefined()
    }
  })

  it('survives the REAL throwing functions the viewport calls inside its render', () => {
    // `combatLayoutInput` → `supportersBySide` → `sideOfUnit` all throw on an unknown unit id, and
    // they run from `CombatViewport`'s useMemo. One destroyed supporter blanks the whole viewport.
    // This is the assertion the acceptance line is actually about.
    const s = asCombatState(stateOf({ wireRows: 4, step: 'RESOLVE_SKIRMISHES' }))
    expect(() => combatLayoutInput(s)).not.toThrow()
    expect(() => s.skirmishes.forEach((_, row) => supportersBySide(s, row))).not.toThrow()
    // Row 1's viewer-side count is 1, not 0: GHOST_SUPPORT (a DEFENDER unit, so viewer-side here)
    // is a tombstone now and takes the support slot it died in, which is where its wreck is drawn.
    expect(combatLayoutInput(s).supportCounts).toEqual({ viewer: [1, 1, 0, 0], opponent: [2, 1, 0, 0] })
  })

  it('NEGATIVE CONTROL: an id state.units cannot resolve DOES still throw', () => {
    // > **CORRECTION (this task).** This control used to re-inject `GHOST_SUPPORT` — which the
    // > projection now legitimately resolves, as a tombstone, so it would no longer throw. The
    // > control's MEANING is unchanged and is what is preserved here: an id `state.units` cannot
    // > resolve blanks the viewport, so a genuinely unaccountable id is used instead. Both halves of
    // > the pair still hold — this is the crash class's live tripwire and it must never go green by
    // > accident.
    const s = asCombatState(stateOf({ wireRows: 2 }))
    const NOWHERE = id(uid(DEFENDER, 'terran_marine', 91)) // named by no frame, on no board
    expect(s.units[NOWHERE]).toBeUndefined()
    const unresolvable: CombatState = {
      ...s,
      skirmishes: s.skirmishes.map((row, i) =>
        i === 1 ? { ...row, supportingUnits: [...row.supportingUnits, NOWHERE] } : row,
      ),
    }
    expect(() => combatLayoutInput(unresolvable)).toThrow(/unknown unit id/)
    // And the paired positive: the projection's own output on the same frame does not.
    expect(() => combatLayoutInput(s)).not.toThrow()
  })
})

// -------------------------------------------------------------------------------------------------
// Splash — the casualty no skirmish row names
// -------------------------------------------------------------------------------------------------

/**
 * Reported from real use: *"in combat ui, when splash damage is resolved, the unit does not flip on
 * its side (destroyed)."*
 *
 * `H4` is the attacker's one unassigned unit in this fixture at `wireRows: 2` (the staging block
 * below asserts exactly that, independently), which makes it a legal
 * `BattleQuery.splashCasualtyCandidates` pick and a unit **no skirmish row mentions**. Destroying it
 * is `withoutUnits: [H4]` — the whole wire shape of a destruction. The block above cannot see it:
 * that loop only ever walks `frame.skirmishes`.
 *
 * Each test states its own carry-over explicitly rather than sharing one, so what the projection is
 * being told is visible at the assertion.
 */
describe('projectBattle — a unit destroyed by splash, named by no skirmish row', () => {
  /** The previous frame's projection, as `liveReact.ts` hands it back. */
  const carryOverFrom = (opts: BattleOpts = {}): BattleUnitCarryOver => {
    const p = project(opts)!
    return { battleKey: p.battleKey, units: p.state.units }
  }
  const withCarryOver = (opts: BattleOpts, carry: BattleUnitCarryOver | null): ProjectedCombatState => {
    const p = projectBattle(battleView(opts), catalog, carry)
    if (!p) throw new Error('expected a battle projection')
    return p.state
  }

  it('the fixture really does leave H4 unassigned — no row names it', () => {
    const view = battleView({ wireRows: 2 })
    const frame = view.state.flow.stack[0] as BattleFrame
    for (const sk of frame.skirmishes) {
      expect([sk.attackerUnit, sk.defenderUnit, ...sk.supportingUnits]).not.toContainEqual(H4)
    }
    expect(stateOf({ wireRows: 2 }).staging.opponent).toContain(id(H4))
  })

  it('REGRESSION — with no carry-over the wreck does not exist at all (the shipped defect)', () => {
    // The exact behaviour that was reported. Kept as a test, not deleted, because it is what the
    // frame ALONE can support: a client that has never seen this battle before genuinely cannot
    // know H4 was ever there, and must not invent it.
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, null)
    expect(s.units[id(H4)]).toBeUndefined()
    expect(s.staging.opponent).not.toContain(id(H4))
  })

  it('with the previous frame carried over, it becomes a wreck', () => {
    const before = carryOverFrom({ wireRows: 2 })
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, before)
    expect(s.units[id(H4)]).toMatchObject({ destroyed: true })
  })

  it('the wreck is the unit it was — nothing about it is fabricated, or re-derived', () => {
    // Same acceptance the frame-named tombstones get: a wreck renders the model that unit rendered
    // while it stood. Here it is stronger still — the entry is the PREVIOUS projection's own object
    // plus `destroyed`, so there is no second derivation that could disagree with the first.
    const before = carryOverFrom({ wireRows: 2 })
    const alive = before.units[id(H4)]!
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, before)
    expect(s.units[id(H4)]).toEqual({ ...alive, destroyed: true })
    expect(s.units[id(H4)]!.unitDefId).toBe(H4.type)
    expect(s.units[id(H4)]!.race).toBe('zerg') // the OWNER's faction race
  })

  it('it stays in the staging panel it died in, so the wreck is actually rendered somewhere', () => {
    // The half of this fix that is easy to miss: a tombstone nothing renders is not a fix. H4 was
    // never in a slot, so staging is its ONLY home — `stagingFor`'s `!destroyed` filter had to go.
    const before = carryOverFrom({ wireRows: 2 })
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, before)
    expect(s.staging.opponent).toContain(id(H4))
    expect(s.staging.viewer).not.toContain(id(H4))
  })

  it('a wreck never pads a phantom skirmish row — skirmishCount still counts fighters only', () => {
    const before = carryOverFrom({ wireRows: 2 })
    const withWreck = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, before)
    const withoutIt = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, null)
    expect(withWreck.skirmishes.length).toBe(withoutIt.skirmishes.length)
  })

  it('the wreck is STICKY — it survives every later frame of the same battle', () => {
    let carry = carryOverFrom({ wireRows: 2 })
    for (const step of ['RESOLVE_SKIRMISHES', 'DESTROY_UNITS', 'RETREAT'] as BattleStep[]) {
      const opts: BattleOpts = { wireRows: 2, withoutUnits: [H4], step }
      const s = withCarryOver(opts, carry)
      expect(s.units[id(H4)], `wreck vanished at ${step}`).toMatchObject({ destroyed: true })
      const p = projectBattle(battleView(opts), catalog, carry)!
      carry = { battleKey: p.battleKey, units: p.state.units }
    }
  })

  it('re-projecting the SAME frame with its own output is idempotent (StrictMode double-invoke)', () => {
    const before = carryOverFrom({ wireRows: 2 })
    const opts: BattleOpts = { wireRows: 2, withoutUnits: [H4] }
    const once = projectBattle(battleView(opts), catalog, before)!
    const twice = withCarryOver(opts, { battleKey: once.battleKey, units: once.state.units })
    expect(twice.units).toEqual(once.state.units)
  })

  it('a RETREAT is still not a death — a unit alive elsewhere on the board is not tombstoned', () => {
    // The rule the frame-named loop already had, now load-bearing for a much wider candidate set:
    // the carry-over remembers every unit that ever stood here, so without the whole-board test
    // every retreat in the game would lay a living unit on its side.
    const before = carryOverFrom({ wireRows: 2 })
    const s = withCarryOver(
      {
        wireRows: 2,
        withoutUnits: [H4], // taken off the contested area…
        extraUnits: [unitAt(H4, 'bhekar_ro', 0)], // …but alive one area over
      },
      before,
    )
    expect(s.units[id(H4)]).toBeUndefined()
    for (const side of ['viewer', 'opponent'] as const) expect(s.staging[side]).not.toContain(id(H4))
  })

  it("a DIFFERENT battle's carry-over is refused — the same area, a later round", () => {
    // `combatStore` latches its last state rather than clearing it, so "the units I saw last time"
    // is not on its own a statement about this battle. Two orders, one planet+area.
    const before = carryOverFrom({ wireRows: 2 })
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4] }, { ...before, battleKey: 'other-order|bhekar_ro|1' })
    expect(s.units[id(H4)]).toBeUndefined()
  })

  it('battleKey names the ORDER, not just the planet and area', () => {
    // If it did not, the refusal above would be unreachable: a second battle on the same ground
    // would inherit the first one's dead.
    // `OrderId` is a RECORD, so this also pins that it is spelled out rather than interpolated —
    // `${frame.order}` is `[object Object]` for every order in the game, which would collapse the
    // key to planet+area and make the refusal above unreachable.
    const key = project({ wireRows: 2 })!.battleKey
    expect(key).toContain('bhekar_ro')
    expect(key).toContain('MOBILIZE')
    expect(key).not.toContain('[object Object]')
    expect(project({ areaIndex: 2 })!.battleKey).not.toBe(key)
  })

  it('no wreck is ever nameable by a command, however it was found', () => {
    const before = carryOverFrom({ wireRows: 2 })
    const opts: BattleOpts = { wireRows: 2, withoutUnits: [H4] }
    const p = projectBattle(battleView(opts), catalog, before)!
    expect(p.state.units[id(H4)]).toMatchObject({ destroyed: true })
    expect(p.index.unitIdByCombatUnitId.has(id(H4))).toBe(false)
    // …and the index still matches the other entry point's, which is what stops the two drifting.
    expect(p.index.unitIdByCombatUnitId).toEqual(projectBattleIndex(battleView(opts))!.unitIdByCombatUnitId)
  })

  it('the viewport still renders — every emitted id resolves, wreck included', () => {
    const before = carryOverFrom({ wireRows: 2 })
    const s = withCarryOver({ wireRows: 2, withoutUnits: [H4], step: 'RESOLVE_SKIRMISHES' }, before)
    for (const side of ['viewer', 'opponent'] as const) {
      for (const unitId of s.staging[side]) expect(s.units[unitId]).toBeDefined()
    }
    expect(() => combatLayoutInput(asCombatState(s))).not.toThrow()
  })
})

/**
 * Maintainer, from live play: *"on the last skirmish that's resolved, no destroyed unit flips on the
 * side."*
 *
 * Structural rather than a missed case, which is why it needed its own entry point: `projectBattle`
 * only ever runs on a FRAME, and when the final skirmish resolves the destruction and the battle's
 * conclusion land in the same reduce — so the frame carrying the post-destruction board never
 * exists. `useCombatLifecycle` latches the store at its last reseed (deliberately, so the final
 * position stays on screen) and that reseed was taken while the casualties were still standing.
 *
 * `withConcludedTombstones` is the same rule applied once more at that moment, against the board
 * alone: what is missing at a conclusion is the frame, and the frame contributes nothing to
 * "seen here before AND absent from the board now".
 */
describe('withConcludedTombstones — the battle`s last casualties, after the frame is gone', () => {
  /** The battle's units as the store holds them, taken from a real projection. */
  const latched = (opts: BattleOpts = { wireRows: 2 }) => project(opts)!.state.units

  it('tombstones a unit that is no longer anywhere on the board', () => {
    const units = latched()
    expect(units[id(H4)]).toBeDefined()
    expect(units[id(H4)]!.destroyed).toBeFalsy()

    const settled = withConcludedTombstones(units, battleView({ withoutUnits: [H4] }))

    expect(settled[id(H4)]).toMatchObject({ destroyed: true })
  })

  it('is the unit it was — only `destroyed` is added', () => {
    const units = latched()
    const alive = units[id(H4)]!
    const settled = withConcludedTombstones(units, battleView({ withoutUnits: [H4] }))
    expect(settled[id(H4)]).toEqual({ ...alive, destroyed: true })
  })

  it('a RETREAT is still not a death — alive elsewhere on the board is left alone', () => {
    const units = latched()
    const settled = withConcludedTombstones(
      units,
      battleView({
        withoutUnits: [H4], // off the contested area…
        extraUnits: [unitAt(H4, 'bhekar_ro', 0)], // …but alive one area over
      }),
    )
    expect(settled[id(H4)]!.destroyed).toBeFalsy()
  })

  it('leaves an EXISTING wreck exactly as it was — no double-marking, no new object', () => {
    // The frame-named tombstones are already `destroyed: true` when the battle ends; re-marking
    // them would churn objects for no change and defeat the identity check below.
    const units = latched()
    expect(units[id(GHOST_FRONT)]).toMatchObject({ destroyed: true })
    const settled = withConcludedTombstones(units, battleView({ withoutUnits: [H4] }))
    expect(settled[id(GHOST_FRONT)]).toBe(units[id(GHOST_FRONT)])
  })

  it('returns the SAME object when nothing died — the ordinary conclusion writes nothing', () => {
    // Load-bearing: the caller skips the store write on identity, so a battle that ends with no new
    // casualties must not re-render the whole viewport at the moment it is settling.
    const units = latched()
    expect(withConcludedTombstones(units, battleView())).toBe(units)
  })

  it('every emitted id still resolves, so the latched viewport still renders', () => {
    const s = stateOf({ wireRows: 4, step: 'RESOLVE_SKIRMISHES' })
    const settled = withConcludedTombstones(s.units, battleView({ wireRows: 4, withoutUnits: [H4] }))
    expect(() => combatLayoutInput(asCombatState({ ...s, units: settled }))).not.toThrow()
  })

  it('tolerates a view with no state at all rather than throwing at the worst moment', () => {
    // A conclusion is exactly when an incomplete view is most likely (the stack is changing under
    // the client), and this runs inside an effect — a throw here blanks the app.
    const units = latched()
    expect(() => withConcludedTombstones(units, {} as never)).not.toThrow()
  })
})

// -------------------------------------------------------------------------------------------------
// The side axis
// -------------------------------------------------------------------------------------------------

describe('projectBattle — staging, and the side axis for all three seats', () => {
  it('excludes every front-line and supporting unit — a set difference, not a rule', () => {
    const s = stateOf({ wireRows: 2 })
    // Assigned: Z1/M1 + Z2,Z3,M2 (row 0), M3 + QUEEN (row 1). Left over: H4 and M4.
    expect(s.staging.viewer).toEqual([id(M4)]) // viewer is the DEFENDER here
    expect(s.staging.opponent).toEqual([id(H4)])
  })

  it('puts every unit in staging when no row has been paired yet', () => {
    const s = stateOf({ step: 'ESTABLISH_SKIRMISHES', wireRows: 0 })
    expect(s.staging.viewer.length + s.staging.opponent.length).toBe(BATTLE_UNITS.length)
  })

  it('a dangling id in the frame does not leak a survivor out of staging', () => {
    // GHOST_SUPPORT/GHOST_FRONT are excluded from staging because they are not in `units` at all —
    // not because the frame named them. QUEEN, which the frame also names, is correctly absent.
    const s = stateOf({ wireRows: 2 })
    expect(s.staging.opponent).not.toContain(id(QUEEN))
  })

  it.each([
    ['viewer as DEFENDER', DEFENDER, 'DEFENDER'],
    ['viewer as ATTACKER', ATTACKER, 'ATTACKER'],
    ['spectator', THIRD, null],
  ] as const)('%s: the projection agrees with combatModel’s own axis bridge', (_label, viewer, expected) => {
    const s = asCombatState(stateOf({ viewer, wireRows: 2 }))
    expect(viewerBattleSide(s)).toBe(expected)
    // The one thing that must hold: whichever player `playerIdForSide` puts on a screen side is the
    // owner of every unit the projection staged there, and `sideOfUnit` agrees with both.
    for (const side of ['viewer', 'opponent'] as const) {
      const owner = playerIdForSide(s, side)
      for (const unitId of s.staging[side]) {
        expect(s.units[unitId]!.owner).toBe(owner)
        expect(sideOfUnit(s, unitId)).toBe(side)
      }
    }
  })

  it('a spectator sees the ATTACKER on the right, and nothing throws', () => {
    const s = stateOf({ viewer: THIRD, wireRows: 2 })
    expect(s.viewer).toBe(THIRD)
    expect(s.staging.viewer).toEqual([id(H4)]) // the attacker's leftover unit
    expect(s.staging.opponent).toEqual([id(M4)])
    expect(() => combatLayoutInput(asCombatState(s))).not.toThrow()
  })
})

describe('projectBattle — hands and modules', () => {
  it('takes the viewer’s own hand and the OPPONENT’s count, and never the opponent’s ids', () => {
    const s = stateOf()
    expect(s.hands.viewer).toEqual([11, 22, 33])
    expect(s.hands.opponentCount).toBe(5) // ATTACKER's handSizes entry
    // `hands.opponent` no longer exists on `CombatState` at all (deleted this task, ahead of
    // iteration 9's X.1 — see `state/combatTypes.ts`'s own CORRECTION), so there is nothing left to
    // assert here beyond the type system already guaranteeing it.
  })

  it('reads the count for the OPPONENT even though handSizes omits the viewer’s own entry', () => {
    const view = battleView({ viewer: ATTACKER })
    expect(view.handSizes.some((e) => e.key === ATTACKER)).toBe(false)
    const s = projectBattle(view, catalog)!.state
    expect(s.hands.viewer).toEqual([11, 22, 33])
    expect(s.hands.opponentCount).toBe(4) // DEFENDER's entry
  })

  it('degrades a missing handSizes entry to 0 rather than NaN or undefined', () => {
    const view = battleView()
    view.handSizes = []
    expect(projectBattle(view, catalog)!.state.hands.opponentCount).toBe(0)
  })

  it('expands moduleCounts into one ModuleRef per module, per side, in a fixed order', () => {
    const s = stateOf()
    expect(s.modules.viewer).toEqual([{ race: 'terran', type: 'RESEARCH_AND_DEVELOPMENT' }])
    expect(s.modules.opponent).toEqual([
      { race: 'zerg', type: 'SUPPLY' },
      { race: 'zerg', type: 'SUPPLY' },
      { race: 'zerg', type: 'AIR_SUPPORT' },
    ])
  })

  it('swaps the module strips with the seat, keeping the race attached to its owner', () => {
    const s = stateOf({ viewer: ATTACKER })
    expect(s.modules.viewer.every((m) => m.race === 'zerg')).toBe(true)
    expect(s.modules.opponent).toEqual([{ race: 'terran', type: 'RESEARCH_AND_DEVELOPMENT' }])
  })
})

// -------------------------------------------------------------------------------------------------
// resolvedRows
// -------------------------------------------------------------------------------------------------

describe('projectBattle — resolvedRows is derived, and step-gated', () => {
  const resolved = (opts: BattleOpts) => stateOf({ step: 'RESOLVE_SKIRMISHES', wireRows: 4, ...opts }).resolvedRows

  it('a row with both standards empty is resolved; one with a standard placed is not', () => {
    // Row 1 is the only one still holding cards.
    expect(resolved({})).toEqual([0, 2, 3])
  })

  it('holds for the viewer as ATTACKER and as DEFENDER alike', () => {
    expect(resolved({ viewer: ATTACKER })).toEqual([0, 2, 3])
    expect(resolved({ viewer: DEFENDER })).toEqual([0, 2, 3])
  })

  it('a SPECTATOR gets an empty list and no throw — both sides are redacted', () => {
    expect(resolved({ viewer: THIRD })).toEqual([])
    expect(() => stateOf({ viewer: THIRD, step: 'RESOLVE_SKIRMISHES', wireRows: 4 })).not.toThrow()
  })

  it('⚠ is EMPTY before the resolution steps, however empty the card slots look', () => {
    // The correction to doc 01 §A.5: cards are placed in PLACE_COMBAT_CARDS, so before step 7 every
    // row has two empty standards. An ungated port would report the whole board resolved at the
    // exact step the player is meant to be arranging it.
    for (const step of ['ESTABLISH_SKIRMISHES', 'ASSIGN_SUPPORT', 'PLACE_COMBAT_CARDS'] as const) {
      expect(stateOf({ step, wireRows: 4 }).resolvedRows).toEqual([])
    }
  })

  it('stays populated through the two out-of-scope resolution steps', () => {
    expect(resolved({ step: 'RESOLVE_SPLASH_DAMAGE' })).toEqual([0, 2, 3])
    expect(resolved({ step: 'RESOLVE_RETREATS' })).toEqual([0, 2, 3])
  })

  it('excludes the row the frame is CURRENTLY resolving — the stored cursor beats the derived proxy', () => {
    const pending: PendingBattleDecision = {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 2,
      awaitingCancelReplacement: ['ATTACKER'],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: [],
      ...BASE_RULESET_SKIRMISH_RESOLUTION,
    }
    expect(resolved({ pending })).toEqual([0, 3])
  })

  it('excludes a row whose OWN side played its standard from the deck and has not been shown it', () => {
    const custom = rows()
    custom[0]!.defenderCards = placement(null, { standardFromDeck: true })
    expect(resolved({ skirmishes: custom, viewer: DEFENDER })).toEqual([2, 3])
    // …and the attacker's seat is unaffected by the DEFENDER's deck draw.
    expect(resolved({ skirmishes: custom, viewer: ATTACKER })).toEqual([0, 2, 3])
  })

  it('never marks a PADDED row resolved — a padded row is not a server row', () => {
    const s = stateOf({ step: 'RESOLVE_SKIRMISHES', wireRows: 1 })
    expect(s.skirmishes).toHaveLength(4)
    expect(s.resolvedRows).toEqual([0])
  })
})

// =================================================================================================
// Negative controls (H5)
// =================================================================================================

const ALL_STEPS: BattleStep[] = [
  'PLACE_ORDER_TOKEN',
  'START_OF_BATTLE_ABILITIES',
  'DRAW_COMBAT_CARDS',
  'ESTABLISH_SKIRMISHES',
  'ASSIGN_SUPPORT',
  'PLACE_COMBAT_CARDS',
  'RESOLVE_SKIRMISHES',
  'RESOLVE_SPLASH_DAMAGE',
  'RESOLVE_RETREATS',
]
const ALL_SEATS = [ATTACKER, DEFENDER, THIRD]
const ALL_WIRE_ROWS = [0, 2, 4]

/** The 81-cell matrix: 9 steps × 3 seats × 3 wire-row counts. */
function matrix(planet = 'bhekar_ro'): BattleOpts[] {
  const cases: BattleOpts[] = []
  for (const step of ALL_STEPS) {
    for (const viewer of ALL_SEATS) {
      for (const wireRows of ALL_WIRE_ROWS) cases.push({ step, viewer, wireRows, planet })
    }
  }
  return cases
}

/** How many matrix cells the plausible-but-wrong value disagrees with the projected one on. */
function disagreements<T>(
  cases: BattleOpts[],
  correct: (s: ProjectedCombatState) => T,
  naive: (frame: BattleFrame, opts: BattleOpts) => T,
): number {
  let count = 0
  for (const opts of cases) {
    const view = battleView(opts)
    const frame = view.state.flow.stack[0] as BattleFrame
    const s = projectBattle(view, catalog)!.state
    if (JSON.stringify(correct(s)) !== JSON.stringify(naive(frame, opts))) count++
  }
  return count
}

describe('projectBattle — negative controls (H5: a plausible-but-wrong projection must disagree)', () => {
  it('the matrix is 81 cells', () => {
    expect(matrix()).toHaveLength(ALL_STEPS.length * ALL_SEATS.length * ALL_WIRE_ROWS.length)
    expect(matrix()).toHaveLength(81)
  })

  it('planetId: a raw copy disagrees on ALL 81 cells — and on NONE of them for an identity-spelled planet', () => {
    const raw = (frame: BattleFrame) => frame.planet
    expect(disagreements(matrix('bhekar_ro'), (s) => s.planetId, raw)).toBe(81)
    // The whole point of H5: a suite whose only fixture is `tarsonis` proves exactly nothing here.
    expect(disagreements(matrix('tarsonis'), (s) => s.planetId, raw)).toBe(0)
  })

  it('skirmishes: an unpadded projection disagrees on 54 of 81 — every cell whose wire array is short', () => {
    const unpadded = (frame: BattleFrame) => frame.skirmishes.length
    expect(disagreements(matrix(), (s) => s.skirmishes.length, unpadded)).toBe(54)
    // 2 of the 3 row-counts (0 and 2) are below skirmishCount 4, independently of step and seat.
    expect(54).toBe((81 / ALL_WIRE_ROWS.length) * 2)
  })

  it('destroyed ids: A.1’s DROPPING projection disagrees on 54 of 81 — every cell carrying the destroyed rows', () => {
    // > **CORRECTION (this task).** This cell used to measure the opposite defect: it named the
    // > *unfiltered* projection the plausible-but-wrong one, because A.1 dropped destroyed ids. The
    // > maintainer requirement inverts which of the two is correct — a destroyed unit is KEPT now,
    // > as a tombstone — so the naive arm below is A.1's own dropping behaviour. **The count is
    // > unchanged at 54, on the same cells, for the same reason**: 2 of the 3 wire-row counts carry
    // > the destroyed rows. What is measured is still purely "did the destroyed unit ids survive".
    //
    // Compared over the rows the WIRE carried, so the padding defect above cannot leak into this
    // count.
    const wireRowCount = (opts: BattleOpts) => opts.wireRows ?? 2
    const emitted = (s: ProjectedCombatState, opts: BattleOpts) =>
      s.skirmishes.slice(0, wireRowCount(opts)).map((row) => [row.attackerUnit, ...row.supportingUnits])
    // A.1's rule, verbatim: an id `wire.state.units` does not carry becomes `null` / is dropped.
    const dropping = (frame: BattleFrame, view: PlayerView) => {
      const onBoard = new Set(view.state.units.map((e) => id(e.value.id)))
      return frame.skirmishes.map((sk) => [
        onBoard.has(id(sk.attackerUnit)) ? id(sk.attackerUnit) : null,
        ...sk.supportingUnits.map(id).filter((u) => onBoard.has(u)),
      ])
    }

    let count = 0
    let throws = 0
    for (const opts of matrix()) {
      const view = battleView(opts)
      const frame = view.state.flow.stack[0] as BattleFrame
      const s = projectBattle(view, catalog)!.state
      if (JSON.stringify(emitted(s, opts)) !== JSON.stringify(dropping(frame, view))) count++
      // ⚠⚠ The crash class, swept across all 81 cells rather than one fixture. The OTHER plausible
      // -but-wrong projection is "keep the ids, add no tombstone" — which is the blank page. Every
      // cell whose rows name a destroyed unit must throw without the tombstones, and must not throw
      // with them.
      const live = Object.fromEntries(Object.entries(s.units).filter(([, u]) => !u.destroyed))
      const tombstoneless = asCombatState({ ...s, units: live })
      expect(() => combatLayoutInput(asCombatState(s))).not.toThrow()
      try {
        combatLayoutInput(tombstoneless)
      } catch {
        throws++
      }
    }
    expect(count).toBe(54)
    expect(throws).toBe(54)
    // 2 of the 3 row-counts (2 and 4) include the destroyed rows, independently of step and seat.
    expect(54).toBe((81 / ALL_WIRE_ROWS.length) * 2)
  })

  it('resolvedRows: an ungated port disagrees on 24 of 81 — every pre-resolution cell with empty slots', () => {
    const ungated = (frame: BattleFrame, opts: BattleOpts): number[] => {
      const seat = opts.viewer ?? DEFENDER
      if (seat !== ATTACKER && seat !== DEFENDER) return [] // keeps the spectator rule, drops the step gate
      const own = seat === ATTACKER ? 'attackerCards' : 'defenderCards'
      const out: number[] = []
      frame.skirmishes.forEach((sk, i) => {
        if (sk[own].standard !== null || sk[own].standardFromDeck) return
        if (sk.attackerCards.standard !== null || sk.defenderCards.standard !== null) return
        out.push(i)
      })
      return out
    }
    expect(disagreements(matrix(), (s) => s.resolvedRows, ungated)).toBe(24)
    // 6 non-resolution steps × 2 participant seats × 2 non-empty row counts.
    expect(24).toBe(6 * 2 * 2)
  })
})
/**
 * A unit standing in an area. Engine BW3.1 (Decision D11) turned `Unit`'s flat `planet`/`areaIndex`
 * into the sealed `UnitLocation`, because Covert Operations and Conclave Fleet hold built units
 * off-board on the card itself; `InArea` is the only location a base-ruleset unit can have.
 */
function unitAt(id: Unit['id'], planet: string, areaIndex: number): Unit {
  return { id, location: { '@kind': 'InArea', planet, areaIndex }, mindControlledBy: null, heroFrom: null }
}

