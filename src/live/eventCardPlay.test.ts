/**
 * eventCardPlay — the classifier's colocated test.
 *
 * What this file does NOT test: `sc-console/core`'s own helpers.
 */
import { describe, expect, it } from 'vitest'
import { needsResolution, needsResolutionEditor } from 'sc-console/core'
import type { Command, EventCardDefJson, EventCardResolution, LabelCtx } from 'sc-console/core'
import {
  HINT_GRANTED_UNIT_STAGING,
  HINT_PURCHASE,
  REASON_NEEDS_EDITOR,
  REASON_NON_EXHAUSTIVE_CANDIDATES,
  REASON_NOT_OFFERED,
  REASON_NO_CANDIDATES,
  REASON_UNKNOWN_DESIGN,
  commandsInPlan,
  eventCardPlanIsActionable,
  eventCardPlayPlan,
} from './eventCardPlay'

// ── the taxonomy table ──

type Bucket = 'A' | 'B' | 'C'

interface TaxonomyRow {
  name: string
  stage: 'I' | 'II' | 'III'
  copies: number
  /** The design's `EventCardEffect` kinds + their fields, exactly as the catalog JSON carries
   *  them. The four battle-modifier designs carry `abilities` instead and an EMPTY `effects`. */
  effects: EventCardDefJson['effects']
  bucket: Bucket
}

const NONE: EventCardDefJson['effects'] = []

const TAXONOMY: TaxonomyRow[] = [
  // ── Stage I (EventCardFixtures.java:85-129) — 13 designs, 25 copies ──
  { name: 'Advanced Reconnaissance', stage: 'I', copies: 2, effects: NONE, bucket: 'A' },
  {
    name: 'Aggressive Strategy',
    stage: 'I',
    copies: 2,
    effects: [
      { kind: 'IncreasesCombatCardHandLimit', amount: 1 },
      { kind: 'GrantsBonusCombatCardDrawWhenStartingBattle', amount: 1 },
    ],
    bucket: 'A',
  },
  {
    name: 'Base Construction',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'GrantsBuildingOrModule', free: false }],
    bucket: 'C',
  },
  {
    name: 'Defensive Strategy',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'GrantsBonusCombatCardDrawWhenBattledAgainst', amount: 2 }],
    bucket: 'A',
  },
  {
    name: 'Emergency Rerouting',
    stage: 'I',
    copies: 2,
    effects: [
      { kind: 'RelocatesOrGrantsTransports', maxTransportsToRelocate: 2, transportRouteCount: 1 },
    ],
    bucket: 'C',
  },
  { name: 'Flawless Defense Plan', stage: 'I', copies: 2, effects: NONE, bucket: 'A' },
  {
    name: 'Navigation Error',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'SwapsZAxisRouteEndpoints' }],
    bucket: 'C',
  },
  {
    name: 'Preemptive Action',
    stage: 'I',
    copies: 1,
    effects: [{ kind: 'GrantsBonusOrderAtPlanningPhaseOpen' }],
    bucket: 'A',
  },
  {
    name: 'Refinery Bombardement',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'DepleteAreas', maxAreas: 1, optional: false }],
    bucket: 'B',
  },
  { name: 'Retreat (stage I print)', stage: 'I', copies: 2, effects: NONE, bucket: 'A' },
  {
    name: 'Scouting Party',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'GainUnits', options: [{}, {}, {}] }],
    bucket: 'C',
  },
  {
    name: 'Technological Advance',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'GrantsTechnology', free: false }],
    bucket: 'C',
  },
  {
    name: 'Versatile Strategy',
    stage: 'I',
    copies: 2,
    effects: [{ kind: 'IncreasesEventCardsExecutedPerRegroupingPhase', amount: 1 }],
    bucket: 'A',
  },

  // ── Stage II (EventCardFixtures.java:132-186) — 15 designs, 25 copies ──
  {
    name: 'Adaptive Strategy',
    stage: 'II',
    copies: 1,
    effects: [{ kind: 'OffersDrawTwoChooseOneFromDeck' }],
    bucket: 'A',
  },
  {
    name: 'Air Support',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'GainUnits', options: [{}, {}, {}] }],
    bucket: 'C',
  },
  {
    name: 'Brilliant Engineering',
    stage: 'II',
    copies: 1,
    effects: [{ kind: 'GrantsBuildingOrModule', free: true }],
    bucket: 'C',
  },
  { name: 'Flawless Attack Plan', stage: 'II', copies: 2, effects: NONE, bucket: 'A' },
  {
    name: 'Industrial Strategy',
    stage: 'II',
    copies: 1,
    effects: [
      {
        kind: 'OffersConquestPointForResourceCostAtRegroupingOpen',
        cost: { mineral: 1, gas: 1 },
        conquestPoints: 1,
      },
    ],
    bucket: 'A',
  },
  {
    name: 'Invasion Preparation',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'GainUnitsOrTransports', unitOptions: [{}, {}, {}], transportRouteCount: 2 }],
    bucket: 'C',
  },
  {
    name: 'Progressive Strategy',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'OffersEventCardDrawAtRegroupingOpen' }],
    bucket: 'A',
  },
  {
    name: 'Refinery Sabotage',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'DepleteAreas', maxAreas: 2, optional: true }],
    bucket: 'C',
  },
  {
    name: 'Reinforcements',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'GainUnits', options: [{}, {}, {}] }],
    bucket: 'C',
  },
  { name: 'Retreat (stage II print)', stage: 'II', copies: 2, effects: NONE, bucket: 'A' },
  {
    name: 'Rich Vein',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'GrantsWorkersAndOptionallyUndepletesArea', amount: 2 }],
    bucket: 'B',
  },
  {
    name: 'Saboteur',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'DiscardsOpponentsEventCard' }],
    bucket: 'B',
  },
  {
    name: 'Specialized Strategy',
    stage: 'II',
    copies: 1,
    effects: [{ kind: 'OffersCombatCardRecoveryAtRegroupingOpen', maxCards: 2 }],
    bucket: 'A',
  },
  {
    name: 'Stellar Maelstrom',
    stage: 'II',
    copies: 2,
    effects: [{ kind: 'DestroysTransportsOnChosenRoute' }],
    bucket: 'B',
  },
  {
    name: 'Unexpected Action',
    stage: 'II',
    copies: 1,
    effects: [{ kind: 'GrantsBonusOrderAtPlanningPhaseClose' }],
    bucket: 'A',
  },

  // ── Stage III (EventCardFixtures.java:189-223) — 10 designs, 20 copies ──
  {
    name: 'Accelerated Progress',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'DrawsAndExecutesTopEventCard' }],
    bucket: 'A',
  },
  {
    name: 'Double Time',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'AllowsWorkersRecalledBeforeOrderExecution' }],
    bucket: 'A',
  },
  {
    name: 'Flagship',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'GainUnits', options: [{}, {}, {}] }],
    bucket: 'C',
  },
  {
    name: 'Informant',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'StealsAndExecutesOpponentsEventCard' }],
    bucket: 'B',
  },
  {
    name: 'Materials Shortage',
    stage: 'III',
    copies: 1,
    effects: [{ kind: 'DepleteAreas', maxAreas: 3, optional: true }],
    bucket: 'C',
  },
  {
    name: 'Stalling Tactic',
    stage: 'III',
    copies: 3,
    effects: [{ kind: 'GrantsConquestPointAndReshufflesIntoDeck', amount: 1 }],
    bucket: 'A',
  },
  {
    name: 'Surprise Assault',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'RelocatesUpToNUnitsToAnyPlanet', maxUnits: 2 }],
    bucket: 'C',
  },
  {
    name: 'Technological Breakthrough',
    stage: 'III',
    copies: 2,
    effects: [{ kind: 'GrantsTechnology', free: true }],
    bucket: 'C',
  },
  {
    name: 'The End Draws Near',
    stage: 'III',
    copies: 3,
    effects: [{ kind: 'OffersConquestPointOrExecutesAnotherEventCard', conquestPoints: 1 }],
    bucket: 'B',
  },
  {
    name: 'Unconventional Strategy',
    stage: 'III',
    copies: 1,
    effects: [{ kind: 'IgnoresResearchModuleCapForSpecialOrders' }],
    bucket: 'A',
  },
]

// ── fixtures ────────────────────────────────────────────────────────────────────────────────

const CARD = 7

function defOf(row: TaxonomyRow, id = CARD): EventCardDefJson {
  return {
    id,
    printedName: row.name,
    kind: 'NORMAL',
    stage: row.stage,
    keepInPlayArea: false,
    cardText: '',
    abilities: row.effects.length === 0 ? [{}] : [],
    strategy: false,
    effects: row.effects,
  } as unknown as EventCardDefJson
}

/** A `LabelCtx` with just enough catalog for `labelCommand`/`describeResolution` to name things —
 *  never a hand-written label anywhere in the production path, so the tests use the same source. */
const CTX: LabelCtx = {
  catalog: {
    eventCardName: (id: number) => `card#${id}`,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  } as unknown as NonNullable<LabelCtx['catalog']>,
}

/** A `PlayEventCard` over `cards`, optionally carrying `resolutions` for `CARD`. */
function play(cards: number[], resolutions: EventCardResolution[] = []): Command {
  return {
    '@type': 'PlayEventCard',
    player: 'p1',
    cards,
    resolutions: resolutions.map((value) => ({ key: cards[0]!, value })),
  } as unknown as Command
}

/** A `ResolveDrawnEventCard` — note `card`, SINGULAR (`catalogOfCommands.ts:464`'s `groupBy`). */
function resolveDrawn(card: number, resolutions: EventCardResolution[] = []): Command {
  return {
    '@type': 'ResolveDrawnEventCard',
    player: 'p1',
    card,
    resolutions: resolutions.map((value) => ({ key: card, value })),
  } as unknown as Command
}

function depleteArea(planet: string, areaIndex: number): EventCardResolution {
  return {
    '@kind': 'DepleteAreasChoice',
    areas: [{ planet, areaIndex }],
  } as unknown as EventCardResolution
}

function planFor(
  row: TaxonomyRow,
  legal: readonly Command[],
  type: 'PlayEventCard' | 'ResolveDrawnEventCard' = 'PlayEventCard',
) {
  return eventCardPlayPlan({ legal, card: CARD, type, def: defOf(row), labelCtx: CTX })
}

function row(name: string): TaxonomyRow {
  const found = TAXONOMY.find((r) => r.name === name)
  if (!found) throw new Error(`no taxonomy row named ${name}`)
  return found
}

/** One offered command per candidate — the shape `LegalCommandGenerator` actually produces for a
 *  pick card: N `PlayEventCard`s over the same `cards`, each with a different resolution. */
function pickLegal(candidates: EventCardResolution[]): Command[] {
  return candidates.map((c) => play([CARD], [c]))
}

// ── the arithmetic check ────────────────────────────────────────────────────────────────────

describe('the taxonomy table itself (02-card-taxonomy.md §3, recounted from EventCardFixtures.java)', () => {
  it('is 38 designs whose printed copy counts sum to exactly 70', () => {
    expect(TAXONOMY).toHaveLength(38)
    expect(TAXONOMY.reduce((n, r) => n + r.copies, 0)).toBe(70)
  })

  it('splits 18/6/14 designs and 31/13/26 copies across buckets A/B/C', () => {
    const designs = (b: Bucket) => TAXONOMY.filter((r) => r.bucket === b).length
    const copies = (b: Bucket) =>
      TAXONOMY.filter((r) => r.bucket === b).reduce((n, r) => n + r.copies, 0)
    expect([designs('A'), designs('B'), designs('C')]).toEqual([18, 6, 14])
    expect([copies('A'), copies('B'), copies('C')]).toEqual([31, 13, 26])
    expect(designs('A') + designs('B')).toBe(24)
    expect(copies('A') + copies('B')).toBe(44)
  })

  it('agrees with sc-console/core: the bucket is exactly what needsResolution/needsResolutionEditor say', () => {
    for (const r of TAXONOMY) {
      const def = defOf(r)
      const expected: Bucket = !needsResolution(def) ? 'A' : needsResolutionEditor(def) ? 'C' : 'B'
      expect(expected, `${r.name} (stage ${r.stage})`).toBe(r.bucket)
    }
  })
})

// ── bucket A — R4a ──────────────────────────────────────────────────────────────────────────

describe('bucket A (R4a) — no resolution at all: one confirmation button', () => {
  for (const r of TAXONOMY.filter((x) => x.bucket === 'A')) {
    it(`${r.name} (stage ${r.stage}) shows exactly ONE button, submitting the legal element itself`, () => {
      const offered = play([CARD])
      const legal = [
        play([99]),
        offered,
        { '@type': 'DeclineEventCards', player: 'p1' } as unknown as Command,
      ]
      const plan = planFor(r, legal)
      expect(plan.kind).toBe('confirm')
      const commands = commandsInPlan(plan)
      expect(commands).toHaveLength(1)
      // `toBe`, not `toEqual` — the one assertion that distinguishes "selected from `legal`"
      // from "constructed and coincidentally right".
      expect(commands[0]).toBe(offered)
    })
  }

  it('lists one button per batch when the same card is offered inside more than one PlayEventCard.cards group', () => {
    const alone = play([CARD])
    const batched = play([CARD, 11])
    const plan = planFor(row('Stalling Tactic'), [alone, batched])
    expect(plan.kind).toBe('pick')
    expect(commandsInPlan(plan)).toEqual([alone, batched])
    expect(commandsInPlan(plan)[0]).toBe(alone)
    expect(commandsInPlan(plan)[1]).toBe(batched)
  })
})

describe('eventCardPlayPlan — several The End Draws Near together', () => {
  it('either of them offers the one benefit they give', () => {
    const point = { '@kind': 'GainConquestPointChoice' } as unknown as EventCardResolution
    for (const cards of [
      [CARD, 11],
      [11, CARD],
    ]) {
      const legal = [play(cards, [point])]
      const plan = planFor(row('The End Draws Near'), legal)
      expect(eventCardPlanIsActionable(plan)).toBe(true)
      expect(commandsInPlan(plan)).toEqual(legal)
    }
  })
})

// ── bucket B — R4b, and §2.1's named regression ─────────────────────────────────────────────

/**
 * `WIRED_TARGET_KINDS` now ships with `'area'` permanently in it, so the bucket-classification
 * regressions below — which are about `needsResolution` vs. `needsResolutionEditor` DISAGREEING,
 * not about which final surface (button vs. board) the bucket then renders through — would
 * otherwise start seeing `target` plans instead of the `pick` plans they were written to pin.
 */
function withAreaUnwired<T>(fn: () => T): T {
  const kinds = WIRED_TARGET_KINDS as Set<string>
  const had = kinds.has('area')
  kinds.delete('area')
  try {
    return fn()
  } finally {
    if (had) kinds.add('area')
  }
}

function withRouteUnwired<T>(fn: () => T): T {
  const kinds = WIRED_TARGET_KINDS as Set<string>
  const had = kinds.has('route')
  kinds.delete('route')
  try {
    return fn()
  } finally {
    if (had) kinds.add('route')
  }
}

describe('bucket B (R4b) — every candidate is already a complete answer: N buttons', () => {
  for (const r of TAXONOMY.filter((x) => x.bucket === 'B')) {
    it(`${r.name} (stage ${r.stage}) shows one button per offered candidate, each the legal element`, () => {
      // `chooseRoute`-shaped, not `depleteArea`-shaped: this is a GENERIC "N candidates ⇒ N
      // buttons" check applied uniformly to every bucket-B row regardless of its real effect.
      withRouteUnwired(() => {
        const legal = pickLegal([chooseRoute(4), chooseRoute(9), chooseRoute(11)])
        const plan = planFor(r, legal)
        expect(plan.kind).toBe('pick')
        const commands = commandsInPlan(plan)
        expect(commands).toHaveLength(3)
        commands.forEach((c, i) => expect(c).toBe(legal[i]))
      })
    })
  }

  it('§2.1 REGRESSION — Refinery Bombardement: N candidates ⇒ N buttons and NO editor handoff', () => {
    withAreaUnwired(() => {
      const candidates = Array.from({ length: 8 }, (_, i) => depleteArea('char', i))
      const legal = pickLegal(candidates)
      const plan = planFor(row('Refinery Bombardement'), legal)
      expect(plan.kind).toBe('pick')
      expect(commandsInPlan(plan)).toHaveLength(8)
      commandsInPlan(plan).forEach((c, i) => expect(c).toBe(legal[i]))
      // No editor, no unsupported line, no console redirect: the buttons ARE the resolution UI.
      expect(plan.kind).not.toBe('unsupported')
      expect(plan.kind).not.toBe('handoff')
    })
  })

  it('§2.1 NEGATIVE CONTROL — the same card classified off `needsResolution` DISAGREES', () => {
    const def = defOf(row('Refinery Bombardement'))
    // The two predicates give opposite answers for this design, which is the whole point: the
    // broad one is `true` (it does carry a resolution) and the narrow one is `false` (that
    // resolution has exactly ONE component to choose). Gating on the broad one is the defect.
    expect(needsResolution(def)).toBe(true)
    expect(needsResolutionEditor(def)).toBe(false)
    const byBroadPredicate = needsResolution(def) ? 'form' : 'pick'
    const byNarrowPredicate = needsResolutionEditor(def) ? 'form' : 'pick'
    expect(byBroadPredicate).not.toBe(byNarrowPredicate)
    // ...and the module follows the narrow one.
    withAreaUnwired(() => {
      expect(planFor(row('Refinery Bombardement'), pickLegal([depleteArea('char', 0)])).kind).toBe(
        'pick',
      )
    })
  })

  it("Rich Vein's optional 'no area' candidate is an ordinary button, not a special case", () => {
    withAreaUnwired(() => {
      const declineCandidate = {
        '@kind': 'UndepleteAreaChoice',
        area: null,
      } as unknown as EventCardResolution
      const areaCandidate = {
        '@kind': 'UndepleteAreaChoice',
        area: { planet: 'char', areaIndex: 1 },
      } as unknown as EventCardResolution
      const legal = pickLegal([declineCandidate, areaCandidate])
      const plan = planFor(row('Rich Vein'), legal)
      expect(plan.kind).toBe('pick')
      expect(commandsInPlan(plan)).toHaveLength(2)
      if (plan.kind === 'pick') {
        // Labelled by the candidate's OWN `describeResolution` — never a hand-written string here.
        expect(plan.options[0]!.label).toBe('undeplete nothing')
      }
    })
  })

  it('de-duplicates identical candidates the way candidateResolutionsFor does', () => {
    const same = depleteArea('char', 0)
    const legal = pickLegal([same, same, depleteArea('char', 1)])
    const plan = planFor(row('Refinery Bombardement'), legal)
    expect(commandsInPlan(plan)).toHaveLength(2)
  })

  it('degrades honestly when a resolution-bearing offer carries no candidate for this card', () => {
    const plan = planFor(row('Saboteur'), [play([CARD])])
    expect(plan).toEqual({ kind: 'unsupported', reason: REASON_NO_CANDIDATES, options: [] })
  })
})

// ── bucket C — honest degradation ───────────────────────────────────────────────────────────

describe('bucket C (R4c/R4d) — a form: no buttons are invented', () => {
  // Scouting Party/Air Support/Invasion Preparation/Reinforcements/ Flagship are likewise still
  // bucket C (`GainUnits`/`GainUnitsOrTransports` needs an editor by `needsResolutionEditor`'s
  // own answer), but now get a `handoff` to the staging area instead of "use the console for
  // now" — see the "the granted-unit staging handoff" describe block below.
  const HANDOFF_COVERED = new Set([
    'Technological Advance',
    'Technological Breakthrough',
    'Scouting Party',
    'Air Support',
    'Invasion Preparation',
    'Reinforcements',
    'Flagship',
    // Base Construction / Brilliant Engineering — see the dedicated "the buildings/modules
    // handoff" describe block below for their own assertions.
    'Base Construction',
    'Brilliant Engineering',
  ])
  // `depleteArea('char', 0)`, this loop's one fixed candidate, does not even carry the right
  // wire `@kind` for either of its two models, and that is fine: the branch decision is
  // `models.length > 1`, read off the DEF's effect alone (`resolutionModelsFor`'s own switch),
  // never off which candidates happened to be offered.
  const BRANCH_COVERED = new Set(['Emergency Rerouting'])
  const COMPOSE_COVERED = new Set(['Refinery Sabotage', 'Materials Shortage'])
  for (const r of TAXONOMY.filter(
    (x) =>
      x.bucket === 'C' &&
      !HANDOFF_COVERED.has(x.name) &&
      !BRANCH_COVERED.has(x.name) &&
      !COMPOSE_COVERED.has(x.name),
  )) {
    it(`${r.name} (stage ${r.stage}) degrades honestly, listing only the offered command verbatim`, () => {
      // A candidate of the wrong wire `@kind` for this design: no composer accepts it, so the
      // offer is listed as-is (by reference) under a plain reason — never invented, never dropped.
      const offered = play([CARD], [depleteArea('char', 0)])
      const plan = planFor(r, [offered])
      expect(plan.kind).toBe('unsupported')
      expect(commandsInPlan(plan)).toHaveLength(1)
      expect(commandsInPlan(plan)[0]).toBe(offered)
      if (plan.kind === 'unsupported') expect(plan.reason.length).toBeGreaterThan(0)
    })
  }

  it('[Iteration 12, M4] the multi-area DepleteAreas designs now COMPOSE instead of degrading — see the M4 block below for the full story', () => {
    for (const name of ['Refinery Sabotage', 'Materials Shortage']) {
      const plan = planFor(row(name), [play([CARD], [depleteArea('char', 0)])])
      expect(plan.kind, name).toBe('target')
      if (plan.kind !== 'target') continue
      expect(plan.compose, name).not.toBeNull()
    }
  })

  it('a form design no composer accepts gets the generic reason, with its offers as buttons', () => {
    const offered = play([CARD], [depleteArea('char', 0)])
    const plan = planFor(row('Surprise Assault'), [offered])
    expect(plan.kind).toBe('unsupported')
    if (plan.kind !== 'unsupported') return
    expect(plan.reason).toBe(REASON_NEEDS_EDITOR)
    expect(plan.reason).not.toMatch(/console/)
    expect(plan.options).toHaveLength(1)
    expect(plan.options[0]!.command).toBe(offered)
  })
})

// ── M5 — the technology handoff ──

describe('M5 — the technology handoff (Technological Advance / Technological Breakthrough)', () => {
  for (const name of ['Technological Advance', 'Technological Breakthrough']) {
    it(`${name} hands off to the overlay's Technology page instead of degrading`, () => {
      const offered = play([CARD])
      const plan = planFor(row(name), [play([99]), offered])
      expect(plan.kind).toBe('handoff')
      if (plan.kind === 'handoff') {
        expect(plan.target).toBe('overlayTechnology')
        expect(plan.hint).toBe(HINT_PURCHASE)
      }
      // A handoff selects no command of its own — opening an overlay page is not a submit.
      expect(commandsInPlan(plan)).toHaveLength(0)
    })
  }

  it('the `free` flag is NOT a branch: GrantsTechnology(false) and GrantsTechnology(true) hand off identically', () => {
    const legal = [play([CARD])]
    const advanceDef: EventCardDefJson = defOf(row('Technological Advance')) // free: false
    const breakthroughDef: EventCardDefJson = defOf(row('Technological Breakthrough')) // free: true
    const advancePlan = eventCardPlayPlan({
      legal,
      card: CARD,
      type: 'PlayEventCard',
      def: advanceDef,
      labelCtx: CTX,
    })
    const breakthroughPlan = eventCardPlayPlan({
      legal,
      card: CARD,
      type: 'PlayEventCard',
      def: breakthroughDef,
      labelCtx: CTX,
    })
    expect(advancePlan).toEqual(breakthroughPlan)
    expect(advancePlan).toEqual({
      kind: 'handoff',
      target: 'overlayTechnology',
      hint: HINT_PURCHASE,
    })
  })

  it('an unoffered technology card still says so plainly — the handoff never overrides REASON_NOT_OFFERED', () => {
    const plan = planFor(row('Technological Advance'), [])
    expect(plan).toEqual({ kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] })
  })

  it('classifies identically under ResolveDrawnEventCard — the same handoff, one @type over', () => {
    const plan = planFor(
      row('Technological Advance'),
      [resolveDrawn(CARD)],
      'ResolveDrawnEventCard',
    )
    expect(plan).toEqual({
      kind: 'handoff',
      target: 'overlayTechnology',
      hint: HINT_PURCHASE,
    })
  })
})

// ── the granted-unit staging handoff ──
// Two surfaces disagreeing about the same card.

describe('the granted-unit staging handoff (Scouting Party / Air Support / Invasion Preparation / Reinforcements / Flagship)', () => {
  const NAMES = [
    'Scouting Party',
    'Air Support',
    'Invasion Preparation',
    'Reinforcements',
    'Flagship',
  ]

  for (const name of NAMES) {
    it(`${name} hands off to the staging area instead of degrading`, () => {
      const offered = play([CARD])
      const plan = planFor(row(name), [play([99]), offered])
      expect(plan.kind).toBe('handoff')
      if (plan.kind === 'handoff') {
        expect(plan.target).toBe('grantedUnitStaging')
        expect(plan.hint).toBe(HINT_GRANTED_UNIT_STAGING)
      }
      // A handoff selects no command of its own — the staging area opening is not a submit.
      expect(commandsInPlan(plan)).toHaveLength(0)
    })
  }

  it('an unoffered granted-unit card still says so plainly — the handoff never overrides REASON_NOT_OFFERED', () => {
    const plan = planFor(row('Scouting Party'), [])
    expect(plan).toEqual({ kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] })
  })

  it('classifies identically under ResolveDrawnEventCard — the same handoff, one @type over', () => {
    const plan = planFor(row('Flagship'), [resolveDrawn(CARD)], 'ResolveDrawnEventCard')
    expect(plan).toEqual({
      kind: 'handoff',
      target: 'grantedUnitStaging',
      hint: HINT_GRANTED_UNIT_STAGING,
    })
  })

  it('GainUnits and GainUnitsOrTransports hand off identically — the kind is read, not the shape', () => {
    const legal = [play([CARD])]
    const gainUnitsPlan = planFor(row('Scouting Party'), legal) // GainUnits
    const gainUnitsOrTransportsPlan = planFor(row('Invasion Preparation'), legal) // GainUnitsOrTransports
    expect(gainUnitsPlan).toEqual(gainUnitsOrTransportsPlan)
    expect(gainUnitsPlan).toEqual({
      kind: 'handoff',
      target: 'grantedUnitStaging',
      hint: HINT_GRANTED_UNIT_STAGING,
    })
  })
})

// ── M6b — the buildings/modules handoff ──

describe('M6b — the buildings/modules handoff (Base Construction / Brilliant Engineering)', () => {
  for (const name of ['Base Construction', 'Brilliant Engineering']) {
    it(`${name} hands off to the overlay's Upgrades page instead of degrading`, () => {
      const offered = play([CARD])
      const plan = planFor(row(name), [play([99]), offered])
      expect(plan.kind).toBe('handoff')
      if (plan.kind === 'handoff') {
        expect(plan.target).toBe('overlayUpgrades')
        expect(plan.hint).toBe(HINT_PURCHASE)
      }
      // A handoff selects no command of its own — opening an overlay page is not a submit.
      expect(commandsInPlan(plan)).toHaveLength(0)
    })
  }

  it('the `free` flag is NOT a branch: GrantsBuildingOrModule(false) and (true) hand off identically', () => {
    const legal = [play([CARD])]
    const baseConstructionDef: EventCardDefJson = defOf(row('Base Construction')) // free: false
    const brilliantEngineeringDef: EventCardDefJson = defOf(row('Brilliant Engineering')) // free: true
    const baseConstructionPlan = eventCardPlayPlan({
      legal,
      card: CARD,
      type: 'PlayEventCard',
      def: baseConstructionDef,
      labelCtx: CTX,
    })
    const brilliantEngineeringPlan = eventCardPlayPlan({
      legal,
      card: CARD,
      type: 'PlayEventCard',
      def: brilliantEngineeringDef,
      labelCtx: CTX,
    })
    expect(baseConstructionPlan).toEqual(brilliantEngineeringPlan)
    expect(baseConstructionPlan).toEqual({
      kind: 'handoff',
      target: 'overlayUpgrades',
      hint: HINT_PURCHASE,
    })
  })

  it('an unoffered buildings/modules card still says so plainly — the handoff never overrides REASON_NOT_OFFERED', () => {
    const plan = planFor(row('Base Construction'), [])
    expect(plan).toEqual({ kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] })
  })

  it('classifies identically under ResolveDrawnEventCard — the same handoff, one @type over', () => {
    const plan = planFor(row('Base Construction'), [resolveDrawn(CARD)], 'ResolveDrawnEventCard')
    expect(plan).toEqual({
      kind: 'handoff',
      target: 'overlayUpgrades',
      hint: HINT_PURCHASE,
    })
  })
})

// ── the fail-safe polarity, and the "not offered" case ──────────────────────────────────────

describe('the fail-safe directions', () => {
  it('an unknown design is `unsupported`, NEVER `confirm` (needsResolutionEditor:543 polarity)', () => {
    const offered = play([CARD])
    const plan = eventCardPlayPlan({
      legal: [offered],
      card: CARD,
      type: 'PlayEventCard',
      def: undefined,
      labelCtx: CTX,
    })
    expect(plan.kind).toBe('unsupported')
    if (plan.kind === 'unsupported') {
      expect(plan.reason).toBe(REASON_UNKNOWN_DESIGN)
      // The offer is listed verbatim as a button of its own — still never a single `confirm`.
      expect(plan.options.map((o) => o.command)).toEqual([offered])
      expect(plan.options[0]!.command).toBe(offered)
    }
    expect(plan.kind).not.toBe('confirm')
    // `needsResolution(undefined)` is FALSE, so an unguarded bucket-A path would have made this a
    // confirm button — this assertion is exactly why the guard is placed before that branch.
    expect(needsResolution(undefined)).toBe(false)
  })

  it('a card `legal` is not offering says so, and offers nothing', () => {
    const plan = planFor(row('Stalling Tactic'), [play([99]), resolveDrawn(CARD)])
    expect(plan).toEqual({ kind: 'unsupported', reason: REASON_NOT_OFFERED, options: [] })
  })

  it('an empty legal set offers nothing for any design in the deck', () => {
    for (const r of TAXONOMY) {
      expect(planFor(r, []).kind, r.name).toBe('unsupported')
    }
  })
})

// ── §2.2 — the legality rule, as an executable statement over the whole table ────────────────

describe('§2.2 every command reachable from a plan is `toBe` an element of the input legal set', () => {
  it('holds for every design in the deck, under both @types', () => {
    for (const r of TAXONOMY) {
      for (const type of ['PlayEventCard', 'ResolveDrawnEventCard'] as const) {
        const offered =
          type === 'PlayEventCard'
            ? [
                play([CARD]),
                play([CARD], [depleteArea('char', 0)]),
                play([CARD], [depleteArea('char', 1)]),
              ]
            : [resolveDrawn(CARD), resolveDrawn(CARD, [depleteArea('char', 0)])]
        const legal = [play([99], [depleteArea('torus', 0)]), ...offered]
        const plan = planFor(r, legal, type)
        for (const command of commandsInPlan(plan)) {
          // Identity, not equality: `legal.includes` is `===`, so a hand-built lookalike fails.
          expect(legal.includes(command), `${r.name}/${type}`).toBe(true)
        }
      }
    }
  })
})

// ── §2.3 — the tray and the options row cannot disagree ─────────────────────────────────────

describe('§2.3 the tray and the options row cannot disagree', () => {
  it('a plan is NEVER an empty pick — every selectable card yields a button or a stated reason', () => {
    for (const r of TAXONOMY) {
      for (const legal of [
        [] as Command[],
        [play([CARD])],
        [play([CARD], [depleteArea('char', 0)])],
        [play([CARD], [depleteArea('char', 0)]), play([CARD], [depleteArea('char', 1)])],
        [play([99])],
      ]) {
        const plan = planFor(r, legal)
        if (plan.kind === 'pick') expect(plan.options.length, r.name).toBeGreaterThan(0)
        // The row always has SOMETHING honest to render: an affordance, or a non-empty reason.
        const actionable = eventCardPlanIsActionable(plan)
        const explained = plan.kind === 'unsupported' && plan.reason.length > 0
        expect(actionable || explained, `${r.name}: ${plan.kind}`).toBe(true)
      }
    }
  })

  it('a card whose plan is `unsupported` is still a card — nothing here removes it from the tray', () => {
    // The classifier's only output is a PLAN. It has no way to hide a card: the tray renders
    // `localPlayer.eventCardsInHand` (the projection), and this module never touches it. The
    // executable form of that is: an unsupported plan still carries a reason to show under the
    // card, and asking again for the same card is stable rather than degrading to nothing.
    const legal = [play([CARD], [depleteArea('char', 0)])]
    const first = planFor(row('Navigation Error'), legal)
    const second = planFor(row('Navigation Error'), legal)
    expect(first).toEqual(second)
    expect(first.kind).toBe('unsupported')
    if (first.kind === 'unsupported') expect(first.reason).not.toBe('')
  })
})

// ── M4 — ResolveDrawnEventCard, the same classifier one @type over ──

describe('M4 — ResolveDrawnEventCard', () => {
  it('classifies identically to its PlayEventCard sibling despite `groupBy: [card]` being SINGULAR', () => {
    for (const r of TAXONOMY) {
      const asPlay = planFor(r, [play([CARD], [depleteArea('char', 0)])], 'PlayEventCard')
      const asDrawn = planFor(
        r,
        [resolveDrawn(CARD, [depleteArea('char', 0)])],
        'ResolveDrawnEventCard',
      )
      expect(asDrawn.kind, r.name).toBe(asPlay.kind)
    }
  })

  it('a bucket-A drawn card is one confirm button submitting the ResolveDrawnEventCard itself', () => {
    const offered = resolveDrawn(CARD)
    const plan = planFor(row('Stalling Tactic'), [play([CARD]), offered], 'ResolveDrawnEventCard')
    expect(plan.kind).toBe('confirm')
    expect(commandsInPlan(plan)[0]).toBe(offered)
  })

  it('cf028d6 HAZARD — a card offered under BOTH @types produces two DISTINCT plans, never one merged', () => {
    const asPlay = play([CARD], [depleteArea('char', 0)])
    const asDrawn = resolveDrawn(CARD, [depleteArea('torus', 1), depleteArea('torus', 2)])
    const legal = [asPlay, asDrawn]
    const playPlan = planFor(row('Refinery Bombardement'), legal, 'PlayEventCard')
    const drawnPlan = planFor(row('Refinery Bombardement'), legal, 'ResolveDrawnEventCard')
    // Two offers, not one union of three candidates.
    expect(commandsInPlan(playPlan)).toHaveLength(1)
    expect(commandsInPlan(playPlan)[0]).toBe(asPlay)
    expect(commandsInPlan(drawnPlan)).toHaveLength(2)
    for (const c of commandsInPlan(drawnPlan)) expect(c).toBe(asDrawn)
    // And neither plan's options mention the other's candidates.
    if (playPlan.kind === 'pick' && drawnPlan.kind === 'pick') {
      const playLabels = playPlan.options.map((o) => o.label)
      const drawnLabels = drawnPlan.options.map((o) => o.label)
      expect(playLabels.some((l) => drawnLabels.includes(l))).toBe(false)
    }
  })

  it('the two @types never leak into each other when only one is offered', () => {
    const onlyDrawn = [resolveDrawn(CARD)]
    expect(planFor(row('Stalling Tactic'), onlyDrawn, 'PlayEventCard')).toEqual({
      kind: 'unsupported',
      reason: REASON_NOT_OFFERED,
      options: [],
    })
    const onlyPlay = [play([CARD])]
    expect(planFor(row('Stalling Tactic'), onlyPlay, 'ResolveDrawnEventCard')).toEqual({
      kind: 'unsupported',
      reason: REASON_NOT_OFFERED,
      options: [],
    })
  })
})

// ── [, M1] The targeting layer ──

import { afterEach } from 'vitest'
import {
  HINT_TARGET_BY_KIND,
  eventCardPlanUsesAnotherSurface,
  eventCardPlanWantsTheBoard,
} from './eventCardPlay'
import { WIRED_TARGET_KINDS } from './eventCardTargets'

const chooseRoute = (route: number): EventCardResolution =>
  ({ '@kind': 'ChooseRouteChoice', route }) as unknown as EventCardResolution
const undepleteNothing = (): EventCardResolution =>
  ({ '@kind': 'UndepleteAreaChoice', area: null }) as unknown as EventCardResolution
const undepleteArea = (planet: string, areaIndex: number): EventCardResolution =>
  ({
    '@kind': 'UndepleteAreaChoice',
    area: { planet, areaIndex },
  }) as unknown as EventCardResolution
const opponentsCard = (card: number): EventCardResolution =>
  ({ '@kind': 'ChooseOpponentsEventCardChoice', card }) as unknown as EventCardResolution
const conquestPoint = (): EventCardResolution =>
  ({ '@kind': 'GainConquestPointChoice' }) as unknown as EventCardResolution
const executeAnother = (card: number): EventCardResolution =>
  ({ '@kind': 'ExecuteAnotherEventCardChoice', card }) as unknown as EventCardResolution
const purchaseTechnology = (): EventCardResolution =>
  ({
    '@kind': 'PurchaseTechnologyChoice',
    techName: 'x',
    payment: {},
    addOneToHand: false,
  }) as unknown as EventCardResolution

describe('M1 — the app is unchanged, because WIRED_TARGET_KINDS is empty', () => {
  it('no design produces a `target` plan while WIRED_TARGET_KINDS is cleared, and only Emergency Rerouting branches', () => {
    // `target` stays gated on `WIRED_TARGET_KINDS`. Every other design is still unaffected.
    const kinds = WIRED_TARGET_KINDS as Set<string>
    const saved = [...kinds]
    for (const k of saved) kinds.delete(k)
    try {
      expect([...WIRED_TARGET_KINDS]).toEqual([])
      for (const r of TAXONOMY) {
        for (const legal of [
          [play([CARD])],
          pickLegal([depleteArea('char', 0), depleteArea('char', 1)]),
          pickLegal([chooseRoute(4), chooseRoute(9)]),
          pickLegal([undepleteNothing(), undepleteArea('char', 2)]),
          pickLegal([opponentsCard(21)]),
          pickLegal([conquestPoint(), executeAnother(34)]),
        ]) {
          const plan = planFor(r, legal)
          expect(plan.kind, `${r.name}: ${plan.kind}`).not.toBe('target')
          if (r.name === 'Emergency Rerouting') {
            expect(plan.kind, `${r.name}: ${plan.kind}`).toBe('branch')
          } else {
            expect(plan.kind, `${r.name}: ${plan.kind}`).not.toBe('branch')
          }
        }
      }
    } finally {
      for (const k of saved) kinds.add(k)
    }
  })

  // The fully-cleared case is still covered generically by the loop just above (which includes
  // Stellar Maelstrom via `TAXONOMY`); the real, wired behaviour has its own dedicated test
  // below ("Stellar Maelstrom becomes a ROUTE target") and its board wiring is proven in
  // `RouteMarkers.eventCardTargeting.test.tsx`.
})

describe('M1 — the WIRED_TARGET_KINDS gate, in BOTH directions (05-testing.md §2 M1)', () => {
  // The set is a real `Set` behind a `ReadonlySet` type, so a test can flip one entry and put it
  // back. Driving the REAL object (rather than mocking the module) is the point: it proves the
  // classifier reads this exact set, which is the fact the whole sequencing device rests on.
  const wired = WIRED_TARGET_KINDS as Set<'area' | 'route'>

  afterEach(() => {
    wired.delete('area')
    wired.delete('route')
  })

  it("Refinery Bombardement is `pick` with 'area' OUT, and `target` with 'area' IN", () => {
    wired.delete('area')
    const legal = pickLegal([
      depleteArea('char', 0),
      depleteArea('char', 1),
      depleteArea('torus', 0),
    ])

    expect(planFor(row('Refinery Bombardement'), legal).kind).toBe('pick')

    wired.add('area')
    const plan = planFor(row('Refinery Bombardement'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.targetKind).toBe('area')
    expect(plan.targets.map((t) => t.target)).toEqual([
      { kind: 'area', planet: 'char', areaIndex: 0 },
      { kind: 'area', planet: 'char', areaIndex: 1 },
      { kind: 'area', planet: 'torus', areaIndex: 0 },
    ])
    // One click submits: single-target candidates need no composition state at all.
    expect(plan.compose).toBeNull()
    // …and no abstention, because `DepleteAreas(1, false)` is not optional.
    expect(plan.abstentions).toEqual([])
  })

  it('§2.2 the legality rule holds for the new shape too — every command is `toBe` a legal element', () => {
    wired.add('area')
    wired.add('route')
    for (const r of TAXONOMY) {
      for (const legal of [
        pickLegal([depleteArea('char', 0), depleteArea('char', 1)]),
        pickLegal([chooseRoute(4), chooseRoute(9)]),
        pickLegal([undepleteNothing(), undepleteArea('char', 2)]),
      ]) {
        const plan = planFor(r, legal)
        for (const command of commandsInPlan(plan)) {
          // Identity, not equality: a hand-built lookalike fails `legal.includes` (`===`).
          expect(legal.includes(command), `${r.name}/${plan.kind}`).toBe(true)
        }
      }
    }
  })

  it('Stellar Maelstrom becomes a ROUTE target — the card the maintainer actually reported', () => {
    wired.add('route')
    const legal = pickLegal([chooseRoute(4), chooseRoute(9)])
    const plan = planFor(row('Stellar Maelstrom'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.targetKind).toBe('route')
    expect(plan.targets.map((t) => t.target)).toEqual([
      { kind: 'route', route: 4 },
      { kind: 'route', route: 9 },
    ])
    plan.targets.forEach((t, i) => expect(t.command).toBe(legal[i]))
  })

  it('Rich Vein keeps its abstention in the BUTTON area while its areas move to the board', () => {
    // The honest remainder: "don't un-deplete anything" is a real offered option with no board
    // referent, so it stays a button — labelled, as always, by the candidate's OWN
    // `describeResolution` rather than by a string written here.
    wired.add('area')
    const legal = pickLegal([undepleteNothing(), undepleteArea('char', 2)])
    const plan = planFor(row('Rich Vein'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.targets.map((t) => t.target)).toEqual([
      { kind: 'area', planet: 'char', areaIndex: 2 },
    ])
    expect(plan.targets[0]!.command).toBe(legal[1])
    expect(plan.abstentions).toHaveLength(1)
    expect(plan.abstentions[0]!.label).toBe('undeplete nothing')
    expect(plan.abstentions[0]!.command).toBe(legal[0])
  })

  it('an all-abstentions plan stays a `pick` — there is nothing on the board to point at', () => {
    // Reason (3) in `targetPlan`'s header: zero board target kinds.
    wired.add('area')
    const legal = pickLegal([undepleteNothing()])
    const plan = planFor(row('Rich Vein'), legal)
    expect(plan.kind).toBe('pick')
  })

  it('a candidate with an UNRECOGNISED `@kind` falls back rather than half-targeting (fail-safe)', () => {
    // Reason (1): `projectResolutionTarget` answered `null` for one candidate, so the WHOLE plan
    // falls through. Silently dropping the unknown candidate and targeting the rest would offer a
    // partial answer for a card this build does not fully understand.
    wired.add('area')
    const future = { '@kind': 'SomeFutureEngineChoice', thing: 1 } as unknown as EventCardResolution
    const legal = pickLegal([depleteArea('char', 0), future])
    expect(planFor(row('Refinery Bombardement'), legal).kind).toBe('pick')
  })

  it('a single-model card never produces `{kind:"branch"}` (07-implementation-seams.md §4)', () => {
    // Stellar Maelstrom has ONE model (`chooseRoute`), so there is nothing to branch BETWEEN — its
    // plan goes straight to `target`. A branch row for it would be a button asking the player to
    // confirm the only thing they could possibly have meant.
    wired.add('area')
    wired.add('route')
    for (const legal of [
      pickLegal([chooseRoute(4), chooseRoute(9)]),
      pickLegal([chooseRoute(4)]),
      [play([CARD], [chooseRoute(4)])],
    ]) {
      expect(planFor(row('Stellar Maelstrom'), legal).kind).not.toBe('branch')
    }
  })

  it('hazard H2 — a `target` plan never lists a board referent in its button area', () => {
    // A kind is either board-wired OR button-listed, never both.
    wired.add('area')
    wired.add('route')
    for (const legal of [
      pickLegal([depleteArea('char', 0), depleteArea('char', 1)]),
      pickLegal([undepleteNothing(), undepleteArea('char', 2)]),
      pickLegal([chooseRoute(4), chooseRoute(9)]),
    ]) {
      for (const r of TAXONOMY) {
        const plan = planFor(r, legal)
        if (plan.kind !== 'target') continue
        const targetCommands = new Set(plan.targets.map((t) => t.command))
        for (const abstention of plan.abstentions) {
          expect(targetCommands.has(abstention.command), r.name).toBe(false)
        }
      }
    }
  })

  it('the two purchase variants stay a `handoff` — the Build overlay is already their surface', () => {
    // Reason (2): `{kind:'overlay'}` short-circuits the target path outright, so wiring a board kind
    // can never accidentally give Technological Advance a second affordance.
    wired.add('area')
    wired.add('route')
    const legal = [play([CARD], [purchaseTechnology()])]
    expect(planFor(row('Technological Advance'), legal)).toEqual({
      kind: 'handoff',
      target: 'overlayTechnology',
      hint: HINT_PURCHASE,
    })
  })

  it('bucket A is untouched in every direction — 18 designs, 31 copies, on purpose', () => {
    wired.add('area')
    wired.add('route')
    for (const r of TAXONOMY.filter((x) => x.bucket === 'A')) {
      const offered = play([CARD])
      expect(planFor(r, [offered]).kind, r.name).toBe('confirm')
    }
  })

  it("[Iteration 12, M4] bucket C composes real bounds off the ResolutionModel — not M1's `compose: null` stub", () => {
    wired.add('area')
    for (const name of ['Refinery Sabotage', 'Materials Shortage']) {
      const plan = planFor(row(name), pickLegal([depleteArea('char', 0)]))
      expect(plan.kind, name).toBe('target')
      if (plan.kind !== 'target') continue
      expect(plan.compose, name).not.toBeNull()
    }
  })

  it('`eventCardPlanIsActionable` and `eventCardPlanWantsTheBoard` agree with the new shapes', () => {
    wired.add('route')
    const plan = planFor(row('Stellar Maelstrom'), pickLegal([chooseRoute(4)]))
    expect(plan.kind).toBe('target')
    // A `target` plan is actionable even with an empty button area: the affordance is the board.
    expect(eventCardPlanIsActionable(plan)).toBe(true)
    expect(eventCardPlanWantsTheBoard(plan)).toBe(true)
    // …and a bucket-A confirm does NOT want the board — nothing behind the tray to look at.
    const confirm = planFor(row('Stalling Tactic'), [play([CARD])])
    expect(eventCardPlanWantsTheBoard(confirm)).toBe(false)
  })

  /**
   * *"when clicking an event card to execute it … either a staging area opens, or the inventory
   * opens … however the event card stays enlarged in the center of the screen, blocking me from
   * doing the action."*
   *
   * The `handoff` row is the whole point of it existing — that is the "inventory opens" case,
   * which `wantsTheBoard` deliberately excludes.
   */
  it('`eventCardPlanUsesAnotherSurface` covers handoff too, and is a superset of wantsTheBoard', () => {
    wired.add('route')
    const target = planFor(row('Stellar Maelstrom'), pickLegal([chooseRoute(4)]))
    expect(target.kind).toBe('target')
    expect(eventCardPlanUsesAnotherSurface(target)).toBe(true)

    // The regression: a Build-overlay handoff. `wantsTheBoard` says no (correctly — the row must
    // stay so the card can be deselected); this must still say yes, or the card stays enlarged
    // over the overlay it just opened.
    const handoff = planFor(row('Technological Advance'), [play([CARD])])
    expect(handoff.kind).toBe('handoff')
    expect(eventCardPlanWantsTheBoard(handoff)).toBe(false)
    expect(eventCardPlanUsesAnotherSurface(handoff)).toBe(true)

    // …and a plain confirm still enlarges: its affordance is a button in the Commands bar, and
    // seeing the card you are deciding about is the reason the enlarge exists.
    const confirm = planFor(row('Stalling Tactic'), [play([CARD])])
    expect(eventCardPlanUsesAnotherSurface(confirm)).toBe(false)
  })

  it('HINT_TARGET_BY_KIND has a non-empty line for every board target kind', () => {
    // The `Record` type makes a missing row a compile error; this pins that none of them is blank,
    // which the type cannot say.
    for (const [kind, hint] of Object.entries(HINT_TARGET_BY_KIND)) {
      expect(hint.length, kind).toBeGreaterThan(0)
    }
    expect(Object.keys(HINT_TARGET_BY_KIND).sort()).toEqual([
      'area',
      'inPlayCard',
      'route',
      'routeEnd',
      'transportMoves',
      'unitsToArea',
    ])
  })
})

// ── the branch derivation ──

import { toResolution } from 'sc-console/core'
import { branchLabel } from './eventCardBranchLabels'

const relocateTransports = (owner: string, index: number, route: number): EventCardResolution =>
  ({
    '@kind': 'RelocateTransportsChoice',
    moves: [{ key: { owner, index }, value: route }],
  }) as unknown as EventCardResolution

describe('M8 — the branch step (R-D): "more than one model" IS the branch decision', () => {
  it('Emergency Rerouting — the split-effect design — becomes `{kind:"branch"}` with exactly two rows', () => {
    const legal = [play([CARD], [relocateTransports('p1', 0, 4)])]
    const plan = planFor(row('Emergency Rerouting'), legal)
    expect(plan.kind).toBe('branch')
    if (plan.kind !== 'branch') return
    expect(plan.options).toHaveLength(2)
    // Order follows `resolutionModelsFor`'s own return order (`RelocatesOrGrantsTransports`: the
    // relocate half first, the grant half second) — never re-sorted or re-derived here.
    expect(plan.options[0]!.kind).toBe('transportMoves')
    expect(plan.options[0]!.model.kind).toBe('relocateTransports')
    expect(plan.options[1]!.kind).toBe('route')
    expect(plan.options[1]!.model.kind).toBe('gainTransports')
  })

  it('every branch row is labelled by `branchLabel` — the SAME function, called the SAME way', () => {
    const legal = [play([CARD], [relocateTransports('p1', 0, 4)])]
    const plan = planFor(row('Emergency Rerouting'), legal)
    expect(plan.kind).toBe('branch')
    if (plan.kind !== 'branch') return
    for (const option of plan.options) {
      expect(option.label).toBe(branchLabel(option.model, CTX))
    }
    expect(plan.options.map((o) => o.label)).toEqual([
      'Move up to 2 transports',
      'Gain 1 free transport',
    ])
  })

  it('pressing a branch row submits NOTHING — `commandsInPlan` is empty for a `branch` plan', () => {
    const legal = [play([CARD], [relocateTransports('p1', 0, 4)])]
    const plan = planFor(row('Emergency Rerouting'), legal)
    expect(commandsInPlan(plan)).toHaveLength(0)
    expect(eventCardPlanIsActionable(plan)).toBe(true) // buttons exist; they just don't submit
  })

  it('H10, pinned at the classifier: the two models are NOT interchangeable at `toResolution`', () => {
    const legal = [play([CARD], [relocateTransports('p1', 0, 4)])]
    const plan = planFor(row('Emergency Rerouting'), legal)
    expect(plan.kind).toBe('branch')
    if (plan.kind !== 'branch') return
    const [relocate, gain] = plan.options
    expect(() =>
      toResolution(relocate!.model, { kind: 'relocateTransports', moves: [] } as never),
    ).not.toThrow()
    expect(() =>
      toResolution(gain!.model, { kind: 'gainTransports', routes: [] } as never),
    ).not.toThrow()
    // Picking the WRONG one of the two — trivially easy on a two-element array — throws at
    // RUNTIME, not at compile time.
    expect(() =>
      toResolution(relocate!.model, { kind: 'gainTransports', routes: [] } as never),
    ).toThrow()
    expect(() =>
      toResolution(gain!.model, { kind: 'relocateTransports', moves: [] } as never),
    ).toThrow()
  })

  it('Invasion Preparation keeps its shipped `handoff` — `handoffFor` wins before a branch is ever considered', () => {
    // `GainUnitsOrTransports` ALSO gives `resolutionModelsFor` two models, but the granted-unit
    // staging area already opens off this same `legal` fact.
    const legal = [play([CARD])]
    const plan = planFor(row('Invasion Preparation'), legal)
    expect(plan).toEqual({
      kind: 'handoff',
      target: 'grantedUnitStaging',
      hint: HINT_GRANTED_UNIT_STAGING,
    })
  })

  it('every other bucket-C design is untouched — one model, so `models.length > 1` never fires', () => {
    for (const r of TAXONOMY.filter(
      (x) =>
        x.bucket === 'C' && x.name !== 'Emergency Rerouting' && x.name !== 'Invasion Preparation',
    )) {
      const plan = planFor(r, [play([CARD], [depleteArea('char', 0)])])
      expect(plan.kind, r.name).not.toBe('branch')
    }
  })
})

// ── the multi-area composer ──

import { beforeEach } from 'vitest'
import { withResolution } from 'sc-console/core'
import type { EventCardTarget } from './eventCardTargets'

const AREA0 = { planet: 'char', areaIndex: 0 }
const AREA1 = { planet: 'char', areaIndex: 1 }
const AREA2 = { planet: 'char', areaIndex: 2 }

/** A `DepleteAreasChoice` naming exactly `areas`, by reference — never re-built downstream. */
function depleteAreasCandidate(
  areas: { planet: string; areaIndex: number }[],
): EventCardResolution {
  return { '@kind': 'DepleteAreasChoice', areas } as unknown as EventCardResolution
}

const areaTarget = (planet: string, areaIndex: number): EventCardTarget => ({
  kind: 'area',
  planet,
  areaIndex,
})

/**
 * Refinery Sabotage's shipped shape: `DepleteAreas(maxAreas: 2, optional: true)`, offered as the
 * non-exhaustive sample `resolutionEditor.ts` documents — three singles, one 2-combo, the empty
 * set — never the full 79-subset answer space.
 */
function sabotageLegal(): Command[] {
  return pickLegal([
    depleteAreasCandidate([AREA0]),
    depleteAreasCandidate([AREA1]),
    depleteAreasCandidate([AREA2]),
    depleteAreasCandidate([AREA0, AREA1]),
    depleteAreasCandidate([]),
  ])
}

function resolutionsOf(cmd: Command): { key: number; value: EventCardResolution }[] {
  return (cmd as unknown as { resolutions: { key: number; value: EventCardResolution }[] })
    .resolutions
}

describe('Iteration 12, M4 — the multi-area composer', () => {
  // Every test below states its own precondition rather than trusting file-order side effects
  // from an unrelated describe block.
  beforeEach(() => {
    ;(WIRED_TARGET_KINDS as Set<string>).add('area')
  })

  it('Refinery Sabotage becomes a composable `target` plan over `area`', () => {
    const plan = planFor(row('Refinery Sabotage'), sabotageLegal())
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.targetKind).toBe('area')
    expect(plan.compose).not.toBeNull()
    expect(plan.compose!.model.kind).toBe('depleteAreas')
    // The empty-set candidate is a real abstention (a button), same as bucket B's Rich Vein.
    expect(plan.abstentions).toHaveLength(1)
  })

  it('bounds: `min` is 0 for the optional design, `max` is the printed `maxAreas`', () => {
    const plan = planFor(row('Refinery Sabotage'), sabotageLegal())
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.compose!.min).toBe(0)
    expect(plan.compose!.max).toBe(2)
  })

  it('H6, named: `compose.max` comes from `model.max`, proven independent of `candidates.length`', () => {
    // Materials Shortage prints `maxAreas: 3`. Seed exactly ONE single-area candidate — far fewer
    // than 3, and nowhere near the 79 possible ≤3-subsets `depleteAreasChoices` samples from. If
    // `max` were read off `candidates.length` it would be 1, silently capping the player below the
    // printed bound.
    const legal = pickLegal([depleteAreasCandidate([AREA0])])
    const plan = planFor(row('Materials Shortage'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.compose!.max).toBe(3)
    expect(plan.compose!.max).not.toBe(1)
  })

  it('min is 1 when the model is NOT optional — a synthetic DepleteAreas(2, false) form', () => {
    const def = {
      id: CARD,
      printedName: 'Synthetic Sabotage',
      kind: 'NORMAL',
      stage: 'I',
      keepInPlayArea: false,
      cardText: '',
      abilities: [],
      strategy: false,
      effects: [{ kind: 'DepleteAreas', maxAreas: 2, optional: false }],
    } as unknown as EventCardDefJson
    expect(needsResolutionEditor(def)).toBe(true)
    const plan = eventCardPlayPlan({
      legal: sabotageLegal(),
      card: CARD,
      type: 'PlayEventCard',
      def,
      labelCtx: CTX,
    })
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.compose!.min).toBe(1)
  })

  it('confirm: every field but `resolutions` is `toBe`-identical to the carrier (the shifted identity rule)', () => {
    const legal = sabotageLegal()
    const plan = planFor(row('Refinery Sabotage'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    const picked = [areaTarget('char', 0), areaTarget('char', 1)]
    const sent = plan.compose!.confirm(picked)
    expect(sent).not.toBeNull()
    // The carrier: `targetPlan`'s own target order puts AREA0's single-area candidate first, so its
    // carrier (`legal[0]`) is the one `composePlanFor` picked. Not asserted blindly — `withResolution`
    // over that SAME carrier is what an independent computation would also produce.
    const carrier = legal[0]!
    const expected = withResolution(carrier as never, CARD, {
      '@kind': 'DepleteAreasChoice',
      areas: [AREA0, AREA1],
    } as unknown as EventCardResolution)
    expect(sent).toEqual(expected)
    for (const key of Object.keys(carrier as unknown as Record<string, unknown>)) {
      if (key === 'resolutions') continue
      expect((sent as unknown as Record<string, unknown>)[key], key).toBe(
        (carrier as unknown as Record<string, unknown>)[key],
      )
    }
  })

  it('07 §2.1: the submitted areas are the REAL candidate objects, matched — never rebuilt', () => {
    const legal = sabotageLegal()
    const plan = planFor(row('Refinery Sabotage'), legal)
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    const sent = plan.compose!.confirm([areaTarget('char', 0), areaTarget('char', 1)])!
    const entry = resolutionsOf(sent).find((e) => e.key === CARD)!
    const areas = (entry.value as unknown as { areas: unknown[] }).areas
    // `toBe`, not `toEqual`: the SAME object the single-area candidates already carried, never a
    // fresh `{'@kind':'AreaResourceCardId', …}` built from the picked scalars.
    expect(areas[0]).toBe(AREA0)
    expect(areas[1]).toBe(AREA1)
  })

  it('picking ZERO composes for the optional case (`model.optional`)', () => {
    const plan = planFor(row('Refinery Sabotage'), sabotageLegal())
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    const sent = plan.compose!.confirm([])
    expect(sent).not.toBeNull()
    const entry = resolutionsOf(sent!).find((e) => e.key === CARD)!
    expect((entry.value as unknown as { areas: unknown[] }).areas).toEqual([])
  })

  it('confirm refuses a pick count outside [min, max] rather than submitting a partial answer', () => {
    const plan = planFor(row('Refinery Sabotage'), sabotageLegal())
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    const threeAreas = [areaTarget('char', 0), areaTarget('char', 1), areaTarget('char', 2)]
    expect(plan.compose!.confirm(threeAreas)).toBeNull()
  })

  it('confirm refuses a pick that names no real candidate rather than inventing one', () => {
    const plan = planFor(row('Refinery Sabotage'), sabotageLegal())
    expect(plan.kind).toBe('target')
    if (plan.kind !== 'target') return
    expect(plan.compose!.confirm([areaTarget('char', 11)])).toBeNull()
  })

  it('degrades honestly rather than throwing when `resolutionModelsFor` itself throws', () => {
    // Found the hard way, mounting `EventCardOptionsRow.test.tsx`'s pre-existing Refinery
    // Sabotage fixture: `resolutionModelsFor`'s `DepleteAreas` case labels each area through
    // `resourceAreaLabel`, which reads `ctx.view.state.planets` once `ctx.view` is
    // non-`undefined` — NOT optional-chained past `.state`, unlike the classifier's OWN `CTX`
    // fixture (no `view` at all) used everywhere else in this file.
    const partialView = { player: 'p1', state: {} } as unknown as LabelCtx['view']
    const ctxWithPartialView: LabelCtx = { ...CTX, view: partialView }
    const plan = eventCardPlayPlan({
      legal: sabotageLegal(),
      card: CARD,
      type: 'PlayEventCard',
      def: defOf(row('Refinery Sabotage')),
      labelCtx: ctxWithPartialView,
    })
    expect(plan.kind).toBe('unsupported')
    if (plan.kind === 'unsupported') {
      expect(plan.reason).toBe(REASON_NON_EXHAUSTIVE_CANDIDATES)
      expect(plan.options).toHaveLength(sabotageLegal().length)
    }
  })

  it('with `area` unwired, Refinery Sabotage / Materials Shortage keep the honest non-exhaustive reason', () => {
    withAreaUnwired(() => {
      for (const name of ['Refinery Sabotage', 'Materials Shortage']) {
        const plan = planFor(row(name), sabotageLegal())
        expect(plan.kind, name).toBe('unsupported')
        if (plan.kind !== 'unsupported') continue
        expect(plan.reason, name).toBe(REASON_NON_EXHAUSTIVE_CANDIDATES)
        // The offered sample is listed as buttons, each the `legal` element itself.
        expect(
          plan.options.map((o) => o.command),
          name,
        ).toHaveLength(5)
      }
    })
  })
})
