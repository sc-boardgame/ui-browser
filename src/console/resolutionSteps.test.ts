import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import { CatalogIndex, labelEventCardForViewer } from 'sc-console/core'
import type {
  CatalogJson,
  Command,
  EventCardDefJson,
  EventCardEffectJson,
  EventCardResolution,
  PlayEventCard,
  PlayerView,
  ResolveDrawnEventCard,
} from 'sc-console/core'
import {
  buildResolutionSteps,
  applyResolutionStep,
  finishResolutions,
  nextEditorStep,
} from './resolutionSteps'

// Local fixtures on purpose — mirrors this repo's own `screenBuilders.test.ts`/`screenSelection.
// test.ts` convention (a minimal-but-structurally-complete `PlayerView`) plus a small catalog
// builder mirroring `sc-console`'s own `resolutionEditor.test.ts` fixtures (not imported — that
// would cross `importBoundary.test.ts`'s "never import a core test file" rule).

function eventCardDef(
  id: number,
  effects: EventCardEffectJson[],
  printedName = 'Test Card',
): EventCardDefJson {
  return {
    id,
    printedName,
    kind: 'NORMAL' as EventCardDefJson['kind'],
    stage: 'ONE' as EventCardDefJson['stage'],
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  }
}

function makeCatalog(eventCards: EventCardDefJson[]): CatalogIndex {
  return new CatalogIndex({
    schemaVersion: 31,
    cards: [],
    units: [],
    planets: [{ id: 'char', printedName: 'Char' }],
    buildings: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards,
  } as unknown as CatalogJson)
}

function makeView(
  eventCards: {
    id: number
    location: PlayerView['state']['eventCards'][number]['value']['location']
  }[],
  player = 'player1',
): PlayerView {
  return {
    player,
    state: {
      flow: { round: 1, firstPlayer: player, turnOrder: [player], stack: [] },
      rng: {},
      ruleset: { broodWar: false, variants: [] },
      players: [],
      planets: [],
      routes: [],
      units: [],
      orders: [],
      orderStacks: [],
      bases: [],
      transports: [],
      resourceCards: [],
      eventCards: eventCards.map((e) => ({ key: e.id, value: { id: e.id, location: e.location } })),
      eventDeck: [],
      ...BASE_RULESET_STATE,
    },
    orderStacks: [],
    drawnEventCardCounts: [],
    handSizes: [],
    combatCardDrawPileSizes: [],
    technologyDeckSizes: [],
    eventDeckSize: 0,
  }
}

function playEventCard(
  cards: number[],
  resolutions: { key: number; value: EventCardResolution }[] = [],
): PlayEventCard {
  return { '@type': 'PlayEventCard', player: 'player1', cards, resolutions }
}

/** A `PlayEventCard` candidate offering `resolution` for `card` among `cards`. */
function candidateFor(cards: number[], card: number, resolution: EventCardResolution): Command {
  return playEventCard(cards, [{ key: card, value: resolution }])
}

/** Accelerated Progress's continuation command (rulesEngine cf028d6): ONE `card`, not a batch. */
function resolveDrawn(
  card: number,
  resolutions: { key: number; value: EventCardResolution }[] = [],
): ResolveDrawnEventCard {
  return { '@type': 'ResolveDrawnEventCard', player: 'player1', card, resolutions }
}

function drawnCandidateFor(card: number, resolution: EventCardResolution): Command {
  return resolveDrawn(card, [{ key: card, value: resolution }])
}

describe('buildResolutionSteps', () => {
  it('skips a card whose effect needs no resolution (a plain leaf never should have opened this editor)', () => {
    const catalog = makeCatalog([eventCardDef(1, [])]) // no resolution-bearing effect
    const cmd = playEventCard([1])
    const steps = buildResolutionSteps(cmd, [cmd], makeView([]), catalog)
    expect(steps).toEqual([])
  })

  it('builds one step for a single card needing a resolution, with its offered candidates', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = playEventCard([1])
    const candidates = [
      candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: 3 }),
      candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: 4 }),
    ]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    expect(steps).toHaveLength(1)
    expect(steps[0]!.card).toBe(1)
    expect(steps[0]!.models).toHaveLength(1)
    expect(steps[0]!.models[0]!.kind).toBe('chooseRoute')
    expect(steps[0]!.candidates).toHaveLength(2)
  })

  it('a two-card play only steps through the card(s) that actually need a resolution', () => {
    // Card 1 needs nothing; card 2 needs a chooseRoute resolution (mirrors a Versatile-Strategy
    // two-card play mixing a no-resolution design with one that needs one).
    const catalog = makeCatalog([
      eventCardDef(1, []),
      eventCardDef(2, [{ kind: 'DestroysTransportsOnChosenRoute' }]),
    ])
    const cmd = playEventCard([1, 2])
    const candidates = [candidateFor([1, 2], 2, { '@kind': 'ChooseRouteChoice', route: 5 })]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    expect(steps.map((s) => s.card)).toEqual([2])
  })

  it('offers two branches for a printed-OR design (GainUnitsOrTransports)', () => {
    const catalog = makeCatalog([
      eventCardDef(1, [{ kind: 'GainUnitsOrTransports', unitOptions: [], transportRouteCount: 1 }]),
    ])
    const cmd = playEventCard([1])
    const steps = buildResolutionSteps(cmd, [cmd], makeView([]), catalog)
    expect(steps).toHaveLength(1)
    expect(steps[0]!.models.map((m) => m.kind)).toEqual(['gainUnits', 'gainTransports'])
  })

  // Issue #38: Flagship prints one branch per race. The engine only offers the acting player's
  // own, so the editor must not list the other two — picking one was a guaranteed refusal.
  it("a unit gift lists only the branches the server offered, not every race's printed branch", () => {
    const flagship = eventCardDef(1, [
      {
        kind: 'GainUnits',
        options: [
          { units: [{ unit: 'terran_battlecruiser', count: 1 }] },
          {
            units: [
              { unit: 'zerg_guardian', count: 1 },
              { unit: 'zerg_scourge', count: 1 },
            ],
          },
          { units: [{ unit: 'protoss_carrier', count: 1 }] },
        ],
      },
    ])
    const catalog = makeCatalog([flagship])
    const cmd = playEventCard([1])
    const candidates = [
      candidateFor([1], 1, {
        '@kind': 'GainUnitsChoice',
        optionIndex: 0,
        planet: 'char',
        areaIndex: 0,
      }),
      candidateFor([1], 1, {
        '@kind': 'GainUnitsChoice',
        optionIndex: 0,
        planet: 'char',
        areaIndex: 1,
      }),
    ]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    const model = steps[0]!.models[0]!
    expect(model.kind).toBe('gainUnits')
    if (model.kind !== 'gainUnits') return
    expect(model.options.items.map((o) => o.index)).toEqual([0])
    expect(model.options.items[0]!.label).toContain('terran_battlecruiser')
    expect(model.options.total).toBe(1)
    expect(model.destinations.items).toHaveLength(2)

    // With nothing offered at all, the printed list is kept for the manual-entry path.
    const unoffered = buildResolutionSteps(cmd, [cmd], makeView([]), catalog)
    const full = unoffered[0]!.models[0]!
    expect(full.kind === 'gainUnits' && full.options.items.map((o) => o.index)).toEqual([0, 1, 2])
  })

  it('never silently truncates: the cap notice is present past RESOLUTION_LIST_CAP, absent under it', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = playEventCard([1])

    const few = [candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: 1 })]
    const fewSteps = buildResolutionSteps(cmd, few, makeView([]), catalog)
    expect(fewSteps[0]!.models[0]!.kind).toBe('chooseRoute')
    const fewModel = fewSteps[0]!.models[0]! as Extract<
      (typeof fewSteps)[0]['models'][0],
      { kind: 'chooseRoute' }
    >
    expect(fewModel.routes.items.length).toBeLessThan(fewModel.routes.total + 1)
    expect(fewModel.routes.items.length).toBe(fewModel.routes.total)

    const many = Array.from({ length: 250 }, (_, i) =>
      candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: i }),
    )
    const manySteps = buildResolutionSteps(cmd, many, makeView([]), catalog)
    const manyModel = manySteps[0]!.models[0]! as Extract<
      (typeof manySteps)[0]['models'][0],
      { kind: 'chooseRoute' }
    >
    expect(manyModel.routes.total).toBe(250)
    expect(manyModel.routes.items.length).toBe(200) // RESOLUTION_LIST_CAP
  })

  it('applyResolutionStep writes the resolution back via toResolution + withResolution', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = playEventCard([1])
    const candidates = [candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: 3 })]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    const next = applyResolutionStep(cmd, 1, steps[0]!.models[0]!, {
      kind: 'chooseRoute',
      route: 7,
    })
    expect(next.resolutions).toEqual([
      { key: 1, value: { '@kind': 'ChooseRouteChoice', route: 7 } },
    ])
    // The original command is untouched — pure, immutable update.
    expect(cmd.resolutions).toEqual([])
  })
})

// ── ResolveDrawnEventCard (rulesEngine cf028d6) ───────────────────────────────
// Accelerated Progress no longer resolves its own draw inside the `PlayEventCard` that triggered
// it: the engine parks the drawn card at `EventCardLocation.DrawnForImmediateExecution` and only
// `ResolveDrawnEventCard` can finish it. It declares the SAME `editable: ['eventCardResolution']`
// aspect, so `ConfirmSend.tsx`'s aspect-keyed `editorFor` switch routes it to this same editor —
// which means these functions must read its single-`card` shape, not just `PlayEventCard.cards`.
describe('buildResolutionSteps — ResolveDrawnEventCard', () => {
  it('builds one step from the single `card`, with its offered candidates', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = resolveDrawn(1)
    const candidates = [
      drawnCandidateFor(1, { '@kind': 'ChooseRouteChoice', route: 3 }),
      drawnCandidateFor(1, { '@kind': 'ChooseRouteChoice', route: 4 }),
    ]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    expect(steps).toHaveLength(1)
    expect(steps[0]!.card).toBe(1)
    expect(steps[0]!.models[0]!.kind).toBe('chooseRoute')
    expect(steps[0]!.candidates).toHaveLength(2)
  })

  it('skips a drawn card whose effect needs no resolution', () => {
    const catalog = makeCatalog([eventCardDef(1, [])])
    const cmd = resolveDrawn(1)
    expect(buildResolutionSteps(cmd, [cmd], makeView([]), catalog)).toEqual([])
  })

  // The same Event card can be legally offered under BOTH @types at once — played from hand, or
  // finishing a draw. Those are different offers; merging them would show the player candidates
  // the server never offered for the command he is actually composing.
  it('never picks up a PlayEventCard candidate for the same card', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = resolveDrawn(1)
    const candidates = [
      candidateFor([1], 1, { '@kind': 'ChooseRouteChoice', route: 3 }),
      drawnCandidateFor(1, { '@kind': 'ChooseRouteChoice', route: 9 }),
    ]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    expect(steps[0]!.candidates).toEqual([{ '@kind': 'ChooseRouteChoice', route: 9 }])
  })

  it('applyResolutionStep keeps the ResolveDrawnEventCard shape — @type and `card` survive', () => {
    const catalog = makeCatalog([eventCardDef(1, [{ kind: 'DestroysTransportsOnChosenRoute' }])])
    const cmd = resolveDrawn(1)
    const candidates = [drawnCandidateFor(1, { '@kind': 'ChooseRouteChoice', route: 3 })]
    const steps = buildResolutionSteps(cmd, candidates, makeView([]), catalog)
    const next = applyResolutionStep(cmd, 1, steps[0]!.models[0]!, {
      kind: 'chooseRoute',
      route: 7,
    })
    expect(next['@type']).toBe('ResolveDrawnEventCard')
    expect(next.card).toBe(1)
    expect(next.resolutions).toEqual([
      { key: 1, value: { '@kind': 'ChooseRouteChoice', route: 7 } },
    ])
    expect(cmd.resolutions).toEqual([])
  })
})

// ── redaction ─────────────────────────────────────────────────────────────────
// `ResolutionEditor.tsx` renders `labelEventCardForViewer(step.card, view, catalog)` for its
// "resolving <card> (N of M)" step header — the ONE place this stream labels an event card by its
// own logic rather than passing through an already-labeled `OptionList` item from `core`. This
// pins the exact contract that call depends on: a `DrawnUnread` card is hidden from EVERY viewer,
// including its own owner, never rendered by name.
describe('event-card redaction (labelEventCardForViewer, the exact call ResolutionEditor.tsx makes)', () => {
  const catalog = makeCatalog([eventCardDef(99, [], 'Surprise Assault')])

  it('never names a DrawnUnread card, even to its own owner', () => {
    const view = makeView(
      [{ id: 99, location: { '@kind': 'DrawnUnread', player: 'player1' } }],
      'player1',
    )
    const label = labelEventCardForViewer(99, view, catalog)
    expect(label).not.toContain('Surprise Assault')
    expect(label).toBe('an unread event card (#99)')
  })

  it('does name a Revealed card to its owner (contrast case — not every card is hidden)', () => {
    const view = makeView(
      [{ id: 99, location: { '@kind': 'Revealed', player: 'player1' } }],
      'player1',
    )
    const label = labelEventCardForViewer(99, view, catalog)
    expect(label).toContain('Surprise Assault')
  })

  // `DrawnForImmediateExecution` (rulesEngine cf028d6) has `Revealed`'s visibility, not
  // `DrawnUnread`'s: the owner drew it himself and already knows it, and the engine strips it from
  // every other viewer's `PlayerView` outright. So it must be NAMED here — hiding it would leave
  // the editor's own "resolving <card>" header unable to say what is being resolved.
  it('does name a DrawnForImmediateExecution card to its owner', () => {
    const view = makeView(
      [{ id: 99, location: { '@kind': 'DrawnForImmediateExecution', player: 'player1' } }],
      'player1',
    )
    expect(labelEventCardForViewer(99, view, catalog)).toContain('Surprise Assault')
  })

  it('a chooseOpponentsEventCard candidate referencing a DrawnUnread card still redacts its label', () => {
    // Defense in depth: even if a (malformed/hypothetical) candidate offered a DrawnUnread card as
    // a target, the label this stream renders is still built through `labelEventCardForViewer` —
    // never a raw catalog name lookup — so it still can't leak.
    const drawnUnreadCatalog = makeCatalog([
      eventCardDef(1, [{ kind: 'DiscardsOpponentsEventCard' }]),
      eventCardDef(77, [], 'Secret Sabotage'),
    ])
    const view = makeView(
      [{ id: 77, location: { '@kind': 'DrawnUnread', player: 'player2' } }],
      'player1',
    )
    const cmd = playEventCard([1])
    const candidates = [
      candidateFor([1], 1, { '@kind': 'ChooseOpponentsEventCardChoice', card: 77 }),
    ]
    const steps = buildResolutionSteps(cmd, candidates, view, drawnUnreadCatalog)
    expect(steps[0]!.models[0]!.kind).toBe('chooseOpponentsEventCard')
    const model = steps[0]!.models[0]! as Extract<
      (typeof steps)[0]['models'][0],
      { kind: 'chooseOpponentsEventCard' }
    >
    for (const item of model.cards.items) {
      expect(item.label).not.toContain('Secret Sabotage')
    }
  })
})

describe('nextEditorStep — a card that executes another one', () => {
  const end = eventCardDef(
    68,
    [{ kind: 'OffersConquestPointOrExecutesAnotherEventCard', conquestPoints: 1 }],
    'The End Draws Near',
  )
  const maelstrom = eventCardDef(
    49,
    [{ kind: 'DestroysTransportsOnChosenRoute' }],
    'Stellar Maelstrom',
  )
  const catalog = makeCatalog([end, maelstrom])
  const view = makeView([
    { id: 68, location: { '@kind': 'Revealed', player: 'player1' } },
    { id: 49, location: { '@kind': 'Revealed', player: 'player1' } },
  ])
  const executeMaelstrom = (route: number) =>
    playEventCard(
      [68],
      [
        { key: 49, value: { '@kind': 'ChooseRouteChoice', route } },
        { key: 68, value: { '@kind': 'ExecuteAnotherEventCardChoice', card: 49 } },
      ],
    )
  const offers: Command[] = [
    playEventCard([68], [{ key: 68, value: { '@kind': 'GainConquestPointChoice' } }]),
    executeMaelstrom(0),
    executeMaelstrom(3),
  ]

  it('asks about the executed card after The End Draws Near picks it', () => {
    const cmd = offers[0] as PlayEventCard
    const first = nextEditorStep(cmd, [], offers, view, catalog)
    expect(first?.card).toBe(68)
    const picked = applyResolutionStep(cmd, 68, first!.models[0]!, {
      kind: 'endDrawsNear',
      executeCard: 49,
    })
    const second = nextEditorStep(picked, [68], offers, view, catalog)
    expect(second?.card).toBe(49)
    expect(second?.executedBy).toBe(68)
    expect(second?.candidates).toEqual([
      { '@kind': 'ChooseRouteChoice', route: 0 },
      { '@kind': 'ChooseRouteChoice', route: 3 },
    ])
    const done = applyResolutionStep(picked, 49, second!.models[0]!, {
      kind: 'chooseRoute',
      route: 3,
    })
    expect(nextEditorStep(done, [68, 49], offers, view, catalog)).toBeUndefined()
    const sorted = (c: PlayEventCard) => [...c.resolutions].sort((a, b) => a.key - b.key)
    expect(sorted(finishResolutions(done, [68, 49], catalog))).toEqual(
      sorted(offers[2] as PlayEventCard),
    )
  })

  it('taking the conquest point drops the nested answer the representative carried', () => {
    const rep = offers[1] as PlayEventCard
    const first = nextEditorStep(rep, [], offers, view, catalog)
    const cp = applyResolutionStep(rep, 68, first!.models[0]!, {
      kind: 'endDrawsNear',
      executeCard: null,
    })
    expect(nextEditorStep(cp, [68], offers, view, catalog)).toBeUndefined()
    expect(finishResolutions(cp, [68], catalog)).toEqual(offers[0])
  })
})
