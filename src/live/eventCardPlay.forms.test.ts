/**
 * eventCardPlay — the button-area forms (Surprise Assault, Inspiring Leadership).
 *
 * Fixtures mirror `LegalCommandGenerator`'s exhaustive enumeration for both designs: every ≤max
 * subset of one area's units × every destination (plus "move none"), and every Stage II card ×
 * every placement set. Every command a form hands back must be `toBe` an element of `legal`.
 */
import { describe, expect, it } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  EventCardResolution,
  LabelCtx,
  UnitId,
} from 'sc-console/core'
import {
  commandsInPlan,
  eventCardPlanIsActionable,
  eventCardPlanUsesAnotherSurface,
  eventCardPlanWantsTheBoard,
  eventCardPlayPlan,
} from './eventCardPlay'
import type { ExecuteLeadershipCardForm, RelocateUnitsForm } from './eventCardPlay'

const CARD = 7

const CTX: LabelCtx = {
  catalog: {
    eventCardName: (id: number) => `card#${id}`,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
    unitName: (t: string) => t,
    leadershipCardName: () => undefined,
    leadershipCard: () => undefined,
  } as unknown as NonNullable<LabelCtx['catalog']>,
}

function def(effects: EventCardDefJson['effects']): EventCardDefJson {
  return {
    id: CARD,
    printedName: 'x',
    kind: 'NORMAL',
    stage: 'III',
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  } as unknown as EventCardDefJson
}

const SURPRISE_ASSAULT = def([{ kind: 'RelocatesUpToNUnitsToAnyPlanet', maxUnits: 2 }])
const INSPIRING_LEADERSHIP = def([{ kind: 'ExecutesUnusedStageIILeadershipCard' }])

function play(resolution: EventCardResolution, cards: number[] = [CARD]): Command {
  return {
    '@type': 'PlayEventCard',
    player: 'p1',
    cards,
    resolutions: [{ key: CARD, value: resolution }],
  } as unknown as Command
}

const unit = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })
const M1 = unit('Marine', 1)
const M2 = unit('Marine', 2)
const M3 = unit('Marine', 3)
const Z1 = unit('Zealot', 1)
const D1 = { planet: 'char', areaIndex: 0 }
const D2 = { planet: 'torus', areaIndex: 1 }

const relocate = (
  units: UnitId[],
  dest: { planet: string; areaIndex: number },
): EventCardResolution =>
  ({ '@kind': 'RelocateUnitsChoice', units, ...dest }) as unknown as EventCardResolution

/** Area A holds M1..M3, area B holds Z1; maxUnits 2. */
function surpriseAssaultLegal(): Command[] {
  const subsetsA = [[M1], [M2], [M3], [M1, M2], [M1, M3], [M2, M3]]
  const legal = [play(relocate([], D1))]
  for (const units of [...subsetsA, [Z1]]) {
    for (const dest of [D1, D2]) legal.push(play(relocate(units, dest)))
  }
  return legal
}

function relocateFormOf(
  legal: Command[],
  type: 'PlayEventCard' | 'ResolveDrawnEventCard' = 'PlayEventCard',
) {
  const plan = eventCardPlayPlan({ legal, card: CARD, type, def: SURPRISE_ASSAULT, labelCtx: CTX })
  expect(plan.kind).toBe('form')
  if (plan.kind !== 'form' || plan.form.kind !== 'relocateUnits')
    throw new Error('not a relocate form')
  return { plan, form: plan.form as RelocateUnitsForm }
}

describe('Surprise Assault — the relocate-units form', () => {
  it('is a button-area form, not the old unsupported line', () => {
    const legal = surpriseAssaultLegal()
    const { plan, form } = relocateFormOf(legal)
    expect(form.max).toBe(2)
    expect(form.units.map((u) => u.id)).toEqual([M1, M2, M3, Z1])
    expect(eventCardPlanIsActionable(plan)).toBe(true)
    // The map drag stays usable: the enlarged card gets out of the way, the tray does not hide.
    expect(eventCardPlanUsesAnotherSurface(plan)).toBe(true)
    expect(eventCardPlanWantsTheBoard(plan)).toBe(false)
    for (const c of commandsInPlan(plan)) expect(legal).toContain(c)
  })

  it('"move none" is the offered empty move, by reference', () => {
    const legal = surpriseAssaultLegal()
    const { form } = relocateFormOf(legal)
    expect(form.none?.command).toBe(legal[0])
    expect(form.none?.label).toBe('move no units')
  })

  it('only units that share an offered set (one area, ≤ max) can be added together', () => {
    const { form } = relocateFormOf(surpriseAssaultLegal())
    expect(form.canAdd([], M1)).toBe(true)
    expect(form.canAdd([M1], M2)).toBe(true)
    expect(form.canAdd([M1, M2], M3)).toBe(false) // over maxUnits
    expect(form.canAdd([M1], Z1)).toBe(false) // a different source area
  })

  it('destinations are those offered for exactly the picked set, and Confirm returns that legal element', () => {
    const legal = surpriseAssaultLegal()
    const { form } = relocateFormOf(legal)
    expect(form.destinationsFor([])).toEqual([])
    expect(form.destinationsFor([M2, M1]).map((d) => [d.planet, d.areaIndex])).toEqual([
      ['char', 0],
      ['torus', 1],
    ])
    const expected = legal.find(
      (c) =>
        JSON.stringify(
          (c as unknown as { resolutions: { value: unknown }[] }).resolutions[0]!.value,
        ) === JSON.stringify(relocate([M1, M2], D2)),
    )
    // Click order does not matter: the picked set is matched, never assembled.
    expect(form.confirm([M2, M1], D2)).toBe(expected)
    expect(form.confirm([M1, M2, M3], D2)).toBeNull()
    expect(form.confirm([M1], { planet: 'aiur', areaIndex: 0 })).toBeNull()
  })

  it('works for a drawn card too, and prefers a single-card offer over a batch', () => {
    const drawn = {
      '@type': 'ResolveDrawnEventCard',
      player: 'p1',
      card: CARD,
      resolutions: [{ key: CARD, value: relocate([M1], D1) }],
    } as unknown as Command
    expect(relocateFormOf([drawn], 'ResolveDrawnEventCard').form.confirm([M1], D1)).toBe(drawn)

    const batched = play(relocate([M1], D1), [CARD, 11])
    const single = play(relocate([M1], D1))
    expect(relocateFormOf([batched, single]).form.confirm([M1], D1)).toBe(single)
  })

  it('a candidate of the wrong wire kind is not a form', () => {
    const offered = play({
      '@kind': 'DepleteAreasChoice',
      areas: [],
    } as unknown as EventCardResolution)
    const plan = eventCardPlayPlan({
      legal: [offered],
      card: CARD,
      type: 'PlayEventCard',
      def: SURPRISE_ASSAULT,
      labelCtx: CTX,
    })
    expect(plan.kind).toBe('unsupported')
  })
})

// ── Inspiring Leadership ─────────────────────────────────────────────────────────────────────

const HERO = { faction: 'TERRAN', stage: 'II', index: 0 }
const TACTICAL = { faction: 'TERRAN', stage: 'II', index: 1 }
const PLAIN = { faction: 'TERRAN', stage: 'II', index: 2 }
const A0 = { planet: 'char', areaIndex: 0 }
const A1 = { planet: 'char', areaIndex: 1 }
const A2 = { planet: 'torus', areaIndex: 0 }
const F1 = unit('Hero', 1)
const F2 = unit('Hero', 2)

const execute = (
  card: object,
  placements: { planet: string; areaIndex: number; destroyedForFigure?: UnitId | null }[],
): EventCardResolution =>
  ({
    '@kind': 'ExecuteLeadershipCardChoice',
    card,
    placements: placements.map((p) => ({ destroyedForFigure: null, ...p })),
  }) as unknown as EventCardResolution

function leadershipLegal(): Command[] {
  const legal: Command[] = []
  for (const area of [A0, A1]) {
    for (const f of [F1, F2]) legal.push(play(execute(HERO, [{ ...area, destroyedForFigure: f }])))
  }
  for (const pair of [
    [A0, A1],
    [A0, A2],
    [A1, A2],
  ]) {
    legal.push(play(execute(TACTICAL, pair)))
  }
  legal.push(play(execute(PLAIN, [])))
  return legal
}

function leadershipFormOf(legal: Command[]) {
  const plan = eventCardPlayPlan({
    legal,
    card: CARD,
    type: 'PlayEventCard',
    def: INSPIRING_LEADERSHIP,
    labelCtx: CTX,
  })
  expect(plan.kind).toBe('form')
  if (plan.kind !== 'form' || plan.form.kind !== 'executeLeadershipCard')
    throw new Error('not a leadership form')
  return { plan, form: plan.form as ExecuteLeadershipCardForm }
}

describe('Inspiring Leadership — the execute-leadership-card form', () => {
  it('groups the offered candidates per Stage II card with their placements', () => {
    const legal = leadershipLegal()
    const { plan, form } = leadershipFormOf(legal)
    expect(form.cards.map((c) => c.card)).toEqual([HERO, TACTICAL, PLAIN])
    const [hero, tactical, plain] = form.cards
    expect(hero!.placementCount).toBe(1)
    expect(hero!.areas.map((a) => a.areaIndex)).toEqual([0, 1])
    expect(hero!.figures.map((f) => f.id)).toEqual([F1, F2])
    expect(tactical!.placementCount).toBe(2)
    expect(tactical!.areas).toHaveLength(3)
    expect(tactical!.figures).toEqual([])
    expect(plain!.placementCount).toBe(0)
    expect(eventCardPlanIsActionable(plan)).toBe(true)
    expect(eventCardPlanUsesAnotherSurface(plan)).toBe(false)
    for (const c of commandsInPlan(plan)) expect(legal).toContain(c)
  })

  it('Confirm returns the offered command for exactly the selection, by reference', () => {
    const legal = leadershipLegal()
    const { form } = leadershipFormOf(legal)
    expect(form.confirm({ card: PLAIN as never, areas: [], figure: null })).toBe(legal[7])
    // Areas are a SET: picking A2 then A0 matches the engine's (A0, A2) combination.
    expect(form.confirm({ card: TACTICAL as never, areas: [A2, A0], figure: null })).toBe(legal[5])
    expect(form.confirm({ card: HERO as never, areas: [A1], figure: F2 })).toBe(legal[3])
  })

  it('an incomplete or unoffered selection cannot be confirmed', () => {
    const { form } = leadershipFormOf(leadershipLegal())
    expect(form.confirm({ card: HERO as never, areas: [A1], figure: null })).toBeNull() // figure owed
    expect(form.confirm({ card: TACTICAL as never, areas: [A0], figure: null })).toBeNull() // 1 of 2
    expect(form.confirm({ card: HERO as never, areas: [A2], figure: F1 })).toBeNull() // area not offered
    expect(
      form.confirm({
        card: { faction: 'ZERG', stage: 'II', index: 0 } as never,
        areas: [],
        figure: null,
      }),
    ).toBeNull()
  })
})
