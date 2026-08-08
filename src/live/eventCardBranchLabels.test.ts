/**
 * eventCardBranchLabels — colocated test (iteration 12, M1; `07-implementation-seams.md` §4).
 *
 * The property that matters is not "the string is pretty" but **there is exactly one line per
 * model kind and none of them is missing**: this module is the only place in the repo that writes
 * user-facing text for a `ResolutionModel`, so a kind with no line silently prints its own
 * identifier at the player. The table below is all 13 members of core's `ResolutionModel` union
 * (12 real kinds plus `none`, `resolutionEditor.ts:158-207`) and every case is driven off it.
 */
import { describe, expect, it } from 'vitest'
import type { LabelCtx, ResolutionModel } from 'sc-console/core'
import { branchLabel } from './eventCardBranchLabels'

const model = (o: Record<string, unknown>): ResolutionModel => o as unknown as ResolutionModel

/** A `LabelCtx` with nothing in it, deliberately: every line below must be derivable from the
 *  model's OWN fields. A label that needed the catalog would fail here rather than in live play. */
const CTX: LabelCtx = {} as LabelCtx

const EMPTY_LIST = { items: [], total: 0, noun: 'things' }

/** All 13 `ResolutionModel` members. `expected` is `undefined` where the module deliberately falls
 *  back to the sentence-cased kind rather than inventing a phrasing for a kind no split-effect card
 *  can currently produce. */
const MODELS: { kind: string; model: ResolutionModel; expected: string }[] = [
  {
    kind: 'gainUnits',
    model: model({ kind: 'gainUnits', options: EMPTY_LIST, destinations: EMPTY_LIST }),
    expected: 'Place granted units',
  },
  {
    kind: 'gainTransports',
    model: model({ kind: 'gainTransports', count: 2, routes: EMPTY_LIST }),
    expected: 'Gain 2 free transports',
  },
  {
    kind: 'depleteAreas',
    model: model({ kind: 'depleteAreas', max: 3, optional: true, areas: EMPTY_LIST }),
    expected: 'Deplete up to 3 areas',
  },
  { kind: 'undepleteArea', model: model({ kind: 'undepleteArea', areas: EMPTY_LIST }), expected: 'Undeplete area' },
  {
    kind: 'relocateTransports',
    model: model({ kind: 'relocateTransports', max: 2, transports: EMPTY_LIST, routes: EMPTY_LIST }),
    expected: 'Move up to 2 transports',
  },
  { kind: 'chooseRoute', model: model({ kind: 'chooseRoute', routes: EMPTY_LIST }), expected: 'Choose route' },
  { kind: 'swapZAxis', model: model({ kind: 'swapZAxis', ends: EMPTY_LIST }), expected: 'Swap z axis' },
  {
    kind: 'relocateUnits',
    model: model({ kind: 'relocateUnits', max: 2, units: EMPTY_LIST, destinations: EMPTY_LIST }),
    expected: 'Move up to 2 units',
  },
  {
    kind: 'purchaseBuildingOrModule',
    model: model({ kind: 'purchaseBuildingOrModule', free: false, discount: {}, upgrades: EMPTY_LIST }),
    expected: 'Purchase building or module',
  },
  {
    kind: 'purchaseTechnology',
    model: model({
      kind: 'purchaseTechnology',
      free: false,
      discount: {},
      addOneToHandAllowed: false,
      techs: EMPTY_LIST,
    }),
    expected: 'Purchase technology',
  },
  {
    kind: 'chooseOpponentsEventCard',
    model: model({ kind: 'chooseOpponentsEventCard', cards: EMPTY_LIST }),
    expected: 'Choose opponents event card',
  },
  {
    kind: 'endDrawsNear',
    model: model({ kind: 'endDrawsNear', conquestPoints: 1, executable: EMPTY_LIST, needingResolution: [] }),
    expected: 'End draws near',
  },
  { kind: 'none', model: model({ kind: 'none' }), expected: 'None' },
]

describe('the model table itself', () => {
  it('is all 13 `ResolutionModel` members (the 12 real kinds plus `none`)', () => {
    expect(MODELS).toHaveLength(13)
    expect(new Set(MODELS.map((m) => m.kind)).size).toBe(13)
  })
})

describe('branchLabel — one line per model kind (07-implementation-seams.md §4)', () => {
  for (const row of MODELS) {
    it(`${row.kind} → "${row.expected}"`, () => {
      expect(branchLabel(row.model, CTX)).toBe(row.expected)
    })
  }

  it('never returns an empty string for any model kind — a blank branch row is unpressable', () => {
    for (const row of MODELS) expect(branchLabel(row.model, CTX).length, row.kind).toBeGreaterThan(0)
  })

  it('reads the model\'s OWN numeric fields, so two prints of one design label differently', () => {
    // Emergency Rerouting (maxTransportsToRelocate: 2) vs a hypothetical 3-transport print: the
    // label follows the model, never a card name, so no per-card string ever has to be added.
    expect(branchLabel(model({ kind: 'relocateTransports', max: 2, transports: EMPTY_LIST, routes: EMPTY_LIST }), CTX)).toBe(
      'Move up to 2 transports',
    )
    expect(branchLabel(model({ kind: 'relocateTransports', max: 3, transports: EMPTY_LIST, routes: EMPTY_LIST }), CTX)).toBe(
      'Move up to 3 transports',
    )
  })

  it('pluralises `gainTransports` off `count` — Emergency Rerouting grants 1, Invasion Preparation 2', () => {
    expect(branchLabel(model({ kind: 'gainTransports', count: 1, routes: EMPTY_LIST }), CTX)).toBe(
      'Gain 1 free transport',
    )
    expect(branchLabel(model({ kind: 'gainTransports', count: 2, routes: EMPTY_LIST }), CTX)).toBe(
      'Gain 2 free transports',
    )
  })

  it('contains no card name — the labels are a function of the MODEL and nothing else', () => {
    // The whole reason this module can exist without becoming a 38-row card table: the same two
    // labels serve Emergency Rerouting and Invasion Preparation, which are different designs with
    // the same pair of model kinds.
    const emergencyRerouting = [
      model({ kind: 'relocateTransports', max: 2, transports: EMPTY_LIST, routes: EMPTY_LIST }),
      model({ kind: 'gainTransports', count: 1, routes: EMPTY_LIST }),
    ]
    const invasionPreparation = [
      model({ kind: 'gainUnits', options: EMPTY_LIST, destinations: EMPTY_LIST }),
      model({ kind: 'gainTransports', count: 2, routes: EMPTY_LIST }),
    ]
    for (const m of [...emergencyRerouting, ...invasionPreparation]) {
      const label = branchLabel(m, CTX)
      expect(label).not.toMatch(/Emergency|Invasion|Rerouting|Preparation/)
    }
  })

  it('is unaffected by the `LabelCtx` it is handed — every line is model-derived today', () => {
    const rich = { catalog: { eventCardName: () => 'NOPE' } } as unknown as LabelCtx
    for (const row of MODELS) expect(branchLabel(row.model, rich), row.kind).toBe(branchLabel(row.model, CTX))
  })
})
