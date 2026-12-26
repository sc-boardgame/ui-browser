import { describe, it, expect } from 'vitest'
import { projectView } from './projectView'
import { uiEventCardId } from './projectCatalog'
import { sampleWireView, sampleCatalog } from './__fixtures__/sampleWireView'

/**
 * `PlayerSummary.eventCardsInPlay` — the per-player sibling of
 * `LocalPlayerState.eventCardsInPlay`.
 */
const catalog = sampleCatalog()
const run = (view = sampleWireView()) => projectView(view, catalog)

const RAYNOR_DRAWN_UNREAD = 200
const KERRIGAN_DRAWN_UNREAD = 201
const RAYNOR_REVEALED = 202
const KERRIGAN_REVEALED = 203
const RAYNOR_PENDING = 204
const KERRIGAN_PENDING = 205
const RAYNOR_IN_PLAY = 206
const KERRIGAN_IN_PLAY = 207
const COMMON_IN_PLAY = 208
const DISCARDED = 209

function sixLocationView() {
  const view = sampleWireView()
  view.state.eventCards = [
    {
      key: RAYNOR_DRAWN_UNREAD,
      value: { id: RAYNOR_DRAWN_UNREAD, location: { '@kind': 'DrawnUnread', player: 'raynor' } },
    },
    {
      key: KERRIGAN_DRAWN_UNREAD,
      value: {
        id: KERRIGAN_DRAWN_UNREAD,
        location: { '@kind': 'DrawnUnread', player: 'kerrigan' },
      },
    },
    {
      key: RAYNOR_REVEALED,
      value: { id: RAYNOR_REVEALED, location: { '@kind': 'Revealed', player: 'raynor' } },
    },
    {
      key: KERRIGAN_REVEALED,
      value: { id: KERRIGAN_REVEALED, location: { '@kind': 'Revealed', player: 'kerrigan' } },
    },
    {
      key: RAYNOR_PENDING,
      value: {
        id: RAYNOR_PENDING,
        location: { '@kind': 'DrawnForImmediateExecution', player: 'raynor' },
      },
    },
    {
      key: KERRIGAN_PENDING,
      value: {
        id: KERRIGAN_PENDING,
        location: { '@kind': 'DrawnForImmediateExecution', player: 'kerrigan' },
      },
    },
    {
      key: RAYNOR_IN_PLAY,
      value: { id: RAYNOR_IN_PLAY, location: { '@kind': 'InPlayArea', player: 'raynor' } },
    },
    {
      key: KERRIGAN_IN_PLAY,
      value: { id: KERRIGAN_IN_PLAY, location: { '@kind': 'InPlayArea', player: 'kerrigan' } },
    },
    {
      key: COMMON_IN_PLAY,
      value: { id: COMMON_IN_PLAY, location: { '@kind': 'InCommonPlayArea' } },
    },
    { key: DISCARDED, value: { id: DISCARDED, location: { '@kind': 'Discarded' } } },
  ]
  return view
}

describe('projectView — PlayerSummary.eventCardsInPlay (six-location redaction, iteration 12, M5)', () => {
  it("raynor's PlayerSummary carries EXACTLY raynor's own InPlayArea id", () => {
    const { view } = run(sixLocationView())
    const raynor = view.players.find((p) => p.id === 'raynor')!
    expect(raynor.eventCardsInPlay).toEqual([uiEventCardId(RAYNOR_IN_PLAY)])
  })

  it("kerrigan's PlayerSummary carries EXACTLY kerrigan's own InPlayArea id — the fact that did not exist before this milestone", () => {
    const { view } = run(sixLocationView())
    const kerrigan = view.players.find((p) => p.id === 'kerrigan')!
    expect(kerrigan.eventCardsInPlay).toEqual([uiEventCardId(KERRIGAN_IN_PLAY)])
  })

  it("none of kerrigan's other five locations leak into kerrigan's own eventCardsInPlay — the one-character filter mistake this fixture exists to catch", () => {
    const { view } = run(sixLocationView())
    const kerrigan = view.players.find((p) => p.id === 'kerrigan')!
    const leakCandidates = [
      KERRIGAN_DRAWN_UNREAD, // carries the SAME `player` field InPlayArea does — the actual risk
      KERRIGAN_REVEALED,
      KERRIGAN_PENDING,
    ].map(uiEventCardId)
    for (const id of leakCandidates) {
      expect(kerrigan.eventCardsInPlay, `kerrigan.eventCardsInPlay leaked ${id}`).not.toContain(id)
    }
  })

  it("raynor's own hidden locations never leak into raynor's eventCardsInPlay either — the check is symmetric, not viewer-special-cased", () => {
    const { view } = run(sixLocationView())
    const raynor = view.players.find((p) => p.id === 'raynor')!
    const leakCandidates = [RAYNOR_DRAWN_UNREAD, RAYNOR_REVEALED, RAYNOR_PENDING].map(uiEventCardId)
    for (const id of leakCandidates) {
      expect(raynor.eventCardsInPlay, `raynor.eventCardsInPlay leaked ${id}`).not.toContain(id)
    }
  })

  it('the InCommonPlayArea card (ownerless) appears on NEITHER PlayerSummary — it has no `player` at all', () => {
    const { view } = run(sixLocationView())
    const commonId = uiEventCardId(COMMON_IN_PLAY)
    for (const p of view.players) {
      expect(p.eventCardsInPlay, `${p.id}.eventCardsInPlay`).not.toContain(commonId)
    }
  })

  it('a Discarded card (ownerless) appears on NEITHER PlayerSummary', () => {
    const { view } = run(sixLocationView())
    const discardedId = uiEventCardId(DISCARDED)
    for (const p of view.players) {
      expect(p.eventCardsInPlay, `${p.id}.eventCardsInPlay`).not.toContain(discardedId)
    }
  })

  it('a player with no InPlayArea card at all gets an empty array, never absent/undefined', () => {
    const view = sampleWireView()
    view.state.eventCards = [] // nobody has anything in play
    const { view: projected } = run(view)
    for (const p of projected.players) {
      expect(p.eventCardsInPlay).toEqual([])
    }
  })
})
