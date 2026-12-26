// @vitest-environment jsdom
/**
 * Render test for the overlay's CARD-FUNDED technology page (Iteration 6, Stream I-b — doc
 * `.../iteration6/11-strategy-payment.md` §5). Sibling of `BuildingModal.technology.test.tsx`; the
 * matcher, price rule and submit are pinned as pure logic in `commandBridge.test.ts`,
 * `cardFundedPurchase.test.ts` and `liveGestures.test.ts`. This file pins only what those cannot:
 *
 *  - the page shows exactly when `legal` offers a card-funded purchase, and never otherwise;
 *  - **it never displaces a derived `OverlayPage`** — a real Build/Research order still wins;
 *  - its prices are each offer's OWN resolution payment, with no discount affordance and no
 *    arithmetic subtracting from anything;
 *  - it renders no Next-step button (there is no pass to submit during a Regrouping Event step);
 *  - **M13's plain Technology page is unchanged by all of it.**
 *
 * Same `react-dom/client` + `act` harness the sibling file uses (no testing-library).
 */
import { workersOnly } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView, ResourceCardId } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { cardId, planetId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts, ResourceCardState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const RESEARCH_ORDER = { owner: 'p1', type: 'RESEARCH' as const, special: false, index: 0 }

const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', MINERAL_CARD],
      ['res-tarsonis-2', GAS_CARD],
    ]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function resourceCard(id: string, type: 'crystal' | 'gas'): ResourceCardState {
  return { id, planetId: planetId('tarsonis'), areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
}

/** The Regrouping Event-card step: `overlayPageForFrame` derives NO page from it (it is not the
 *  Strategy step, and a `RegroupingFrame` carries no order), which is exactly why this page has to
 *  be selected from `legal` instead. */
function eventCardView(): WirePlayerView {
  const frame = {
    '@kind': 'RegroupingFrame',
    step: 'PLAY_EVENT_CARDS',
    owesDiscard: [],
    pendingStrategyChoices: [],
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

function researchView(step = 'TECHNOLOGY'): WirePlayerView {
  const frame = {
    '@kind': 'ResearchFrame',
    step,
    order: RESEARCH_ORDER,
    planet: 'tarsonis',
    purchasedCombatDeckCards: [],
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

const fundedTech = (
  card: number,
  techName: string,
  workers: { key: ResourceCardId; value: number }[] = [],
  addOneToHand = false,
): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment: workersOnly(workers), addOneToHand } }],
  })

const purchaseTech = (techName: string, workers: { key: ResourceCardId; value: number }[]): Command =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: RESEARCH_ORDER, techName, payment: workersOnly(workers) })

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildingModal race="terran" color="#fff" leaderSlug="jimraynor" tracks={TRACKS} raceCosts={RACE_COSTS} />
      </PopLayerProvider>,
    )
  })
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useBuildStore.setState({ items: [] })
  setLiveSession(null)
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [cardId(31)]: { id: cardId(31), name: 'Stim Packs' },
        [cardId(42)]: { id: cardId(42), name: 'Cloaking Field' },
      },
      technologyCardIds: { 'Stim Packs': cardId(31), 'Cloaking Field': cardId(42) },
    },
    localPlayer: {
      ...s.localPlayer,
      resourceCards: [resourceCard('res-tarsonis-1', 'crystal'), resourceCard('res-tarsonis-2', 'gas')],
    },
  }))
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function seed(view: WirePlayerView, legal: Command[]): void {
  useLiveStore.getState().setProjection(view, index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

const labels = () => [...container.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
/**
 * > **CORRECTION (maintainer: *"the Research Technology Inventory UI ... still uses the old icons
 * > for technology card cost — we should unify this so it uses the same system / layout as when
 * > opening the inventory manually"*).** This helper read `.build-purchase-tile__cost` — the glyph
 * > readout (`1◆ 0▲` as literal text) that only these two Technology pages ever used. They now use
 * > the shared icon-based `<CostReadout>` like every other Inventory tile, so the DOM it reads
 * > changed.
 * >
 * > **Every expected value below is unchanged, deliberately.** The helper reformats the two icon
 * > items back into the same `1◆ 0▲` shape — the idiom
 * > `BuildingModal.cardFundedUpgrade.test.tsx` already uses for the same component — so what these
 * > tests assert about PRICING is provably identical before and after, and the diff contains no
 * > re-derived numbers that could quietly encode a new bug. What changed is the readout, and only
 * > the readout.
 * >
 * > These are the two suites Stream J4 named as the reason the unification could not happen then
 * > ("this milestone's own bar forbids editing a pre-existing test"). Editing them IS the task now.
 */
const prices = () =>
  [...container.querySelectorAll('.build-purchase-tile')].map((tile) => {
    // Only what a tile costs is shown: "crystal 1, gas 2", or "Free".
    const readout = tile.querySelector('.inventory-readout__cost')
    if (!readout) return null
    const items = (['crystal', 'gas'] as const).flatMap((type) => {
      const item = readout.querySelector(`.inventory-readout__cost-item--${type}`)
      return item ? [`${type} ${item.textContent!.trim()}`] : []
    })
    return items.length > 0 ? items.join(', ') : readout.textContent!.trim()
  })

describe('BuildingModal — the card-funded technology page (doc 11 §5)', () => {
  it('titles itself Event card and lists exactly the technologies the offered PlayEventCards fund', () => {
    seed(eventCardView(), [
      fundedTech(7, 'Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      fundedTech(7, 'Cloaking Field', [{ key: GAS_CARD, value: 2 }]),
    ])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Event card')
    expect(labels()).toEqual(['Stim Packs', 'Cloaking Field'])
  })

  /**
   * The price beside each tile is that offer's OWN resolution payment, summed. Nothing subtracts a
   * resource to get there — whatever discount the card grants is already inside the payment the
   * server offered (see `cardFundedPurchase.ts`).
   */
  it('prices each tile from its own resolution payment, and shows no discount affordance', () => {
    seed(eventCardView(), [
      fundedTech(7, 'Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      fundedTech(7, 'Cloaking Field', [
        { key: MINERAL_CARD, value: 2 },
        { key: GAS_CARD, value: 1 },
      ]),
    ])
    render()

    expect(prices()).toEqual(['crystal 1', 'crystal 2, gas 1'])
    expect(container.textContent!.toLowerCase()).not.toContain('discount')
  })

  it('a free grant (empty offered payment) reads Free, not an absent or invented price', () => {
    seed(eventCardView(), [fundedTech(7, 'Stim Packs', [])])
    render()
    expect(prices()).toEqual(['Free'])
  })

  it('renders NO Next-step button — there is no pass to submit during a Regrouping Event step', () => {
    seed(eventCardView(), [fundedTech(7, 'Stim Packs')])
    render()
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })

  it('does not appear at all when no PlayEventCard offers a technology', () => {
    seed(eventCardView(), [cmd({ '@type': 'DeclineEventCards', player: 'p1' })])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
    expect(labels()).not.toContain('Stim Packs') // the default Units page, not this one
  })

  it('does not appear for the addOneToHand branch alone (the drag never means "…and add to hand")', () => {
    seed(eventCardView(), [fundedTech(7, 'Stim Packs', [], true)])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
  })

  it('is absent in mock mode even with a card-funded legal set seeded', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: false })
    seed(eventCardView(), [fundedTech(7, 'Stim Packs')])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
    expect(labels()).not.toContain('Stim Packs')
  })
})

describe('BuildingModal — M13 plain Technology page is untouched by Stream I-b', () => {
  /**
   * A derived `OverlayPage` always wins: the card-funded page renders only where the derivation
   * produced NO page (`page === null`), so it can never displace a Research or Build order's own.
   * Seeded here with BOTH offers live at once — a situation the engine never produces, precisely so
   * the precedence is pinned rather than assumed.
   */
  it('a Research order still renders the plain Technology page even with a card-funded offer present', () => {
    seed(researchView(), [
      purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 3 }]),
      fundedTech(7, 'Cloaking Field', [{ key: GAS_CARD, value: 1 }]),
    ])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Research')
    // Only the plain offer's tile, at the plain offer's own price.
    expect(labels()).toEqual(['Stim Packs'])
    expect(prices()).toEqual(['crystal 3'])
    // …and the Research page keeps its own terminal button.
    expect(container.querySelector('.build-modal__next-step-button')!.textContent).toBe('Skip and finish')
  })
})
