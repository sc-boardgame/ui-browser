// @vitest-environment jsdom
/**
 * Render test for the overlay's Technology page (Iteration 6, Stream H2 — doc
 * `.../iteration6/10-technology-purchase.md` §3/§5/§7). The derivation, the cost rule, the cart and
 * the submit are all pinned as PURE logic elsewhere (`buildStepFlow.test.ts`,
 * `technologyCost.test.ts`, `commandBridge.test.ts`, `buildComposition.test.ts`,
 * `liveGestures.test.ts`, `placementDrag.test.ts`). This file pins only what those cannot: what the
 * component actually puts on screen, and which command its one button sends.
 *
 * Four acceptance lines live here, each of which would otherwise be a review check:
 *  - technology tiles come from `legal` only;
 *  - a technology with no verified art renders `<Card>`'s placeholder face, never a broken `<img>`;
 *  - **no discount affordance anywhere on this page** (doc 10 §5.0);
 *  - the Next-step button submits `PassResearchStep` here and `PassBuildStep` on a Build page.
 *
 * Uses `react-dom/client` + `react`'s own `act` against real `jsdom` — the harness
 * `hud/common/ConfirmModal.test.tsx` established (no testing-library; not a repo dependency).
 */
import { workersOnly } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, ResourceCardId, SubmitResult } from 'sc-console/core'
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
const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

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
    // [merge M13←M10/M11] `ProjectionIndex` grew these two tables for the destroy handlers after
    // this stream branched; empty here — nothing in this file reads them.
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function resourceCard(id: string, type: 'crystal' | 'gas'): ResourceCardState {
  return { id, planetId: planetId('tarsonis'), areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
}

/** A wire view whose top frame is the VIEWER'S OWN Research order at the given step. */
function researchView(step: string, viewer = 'p1', owner = 'p1'): WirePlayerView {
  const frame = {
    '@kind': 'ResearchFrame',
    step,
    order: { ...RESEARCH_ORDER, owner },
    planet: 'tarsonis',
    purchasedCombatDeckCards: [],
  }
  return { player: viewer, state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

function buildView(step: string): WirePlayerView {
  const frame = {
    '@kind': 'BuildFrame',
    step,
    order: BUILD_ORDER,
    planet: 'tarsonis',
    unitsBuilt: 0,
    baseBuilt: false,
    buildingPurchased: false,
    modulePurchased: false,
    specialDiscountUsed: false,
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

const purchaseTech = (techName: string, workers: { key: ResourceCardId; value: number }[]): Command =>
  cmd({
    '@type': 'PurchaseTechnology',
    player: 'p1',
    order: RESEARCH_ORDER,
    techName,
    // The BW2 `Payment { workers, tokens }` wrapper, applied here so call sites stay readable.
    payment: workersOnly(workers),
  })

const PASS_RESEARCH = cmd({ '@type': 'PassResearchStep', player: 'p1', order: RESEARCH_ORDER })
const PASS_BUILD = cmd({ '@type': 'PassBuildStep', player: 'p1', order: BUILD_ORDER })

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

function fakeSession(result: SubmitResult) {
  const submit = vi.fn(async (_c: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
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
      // Two technology designs, one with NO art at all — `<Card>`'s placeholder-face path.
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

function seedResearch(legal: Command[], step = 'TECHNOLOGY'): void {
  useLiveStore.getState().setProjection(researchView(step), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

describe('BuildingModal — the Technology page (doc 10 §3)', () => {
  it('titles itself Research and lists exactly the technologies `legal` offers', () => {
    seedResearch([
      purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      purchaseTech('Cloaking Field', [{ key: GAS_CARD, value: 2 }]),
      PASS_RESEARCH,
    ])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Research')
    const labels = [...container.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
    expect(labels).toEqual(['Stim Packs', 'Cloaking Field'])
  })

  /**
   * The acceptance line: tiles come from `legal` ONLY. `catalog.technologyCardIds` carries BOTH
   * designs throughout this file, yet a legal set offering just one renders exactly one tile — the
   * catalog is consulted for the card FACE, never for the roster, and no code filters it.
   */
  it('renders NO tile for a technology the catalog knows but `legal` does not offer', () => {
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    const labels = [...container.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
    expect(labels).toEqual(['Stim Packs'])
    expect(container.textContent).not.toContain('Cloaking Field')
  })

  it('shows an empty-state line, and no tiles, when nothing is on offer', () => {
    seedResearch([PASS_RESEARCH])
    render()

    expect(container.querySelectorAll('.build-model-tile')).toHaveLength(0)
    expect(container.querySelector('.build-modal__empty')!.textContent).toContain('no technologies available')
  })

  it('prices each tile from its OWN offered payment (doc 10 §5)', () => {
    seedResearch([
      purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      purchaseTech('Cloaking Field', [{ key: GAS_CARD, value: 2 }]),
    ])
    render()

    // > **CORRECTION** — see `BuildingModal.cardFundedTechnology.test.tsx`'s `prices()` helper for
    // > the full note. This page's cost readout moved from the glyph-only
    // > `.build-purchase-tile__cost` to the shared icon-based `<CostReadout>` every other Inventory
    // > tile uses (maintainer: unify the two Technology surfaces with the manual Inventory). The
    // > EXPECTED VALUES are unchanged — the two icon items are reformatted into the same string —
    // > so this row still asserts exactly the pricing claim it always did.
    const costs = [...container.querySelectorAll('.build-purchase-tile')].map((tile) => {
      const crystal = tile.querySelector('.inventory-readout__cost-item--crystal')!
      const gas = tile.querySelector('.inventory-readout__cost-item--gas')!
      return `${crystal.textContent!.trim()}\u25c6 ${gas.textContent!.trim()}\u25b2`
    })
    expect(costs).toEqual(['1◆ 0▲', '0◆ 2▲'])
  })

  /**
   * Doc 10 §8.2 / the acceptance line: a technology with no verified art renders `<Card>`'s
   * data-driven placeholder face, and — crucially — enqueues NO image load at all, so there is
   * never a broken `<img>` on this page. This is also the art seam: when the manifest lands it sets
   * `CardDef.art`, and `<Card>` starts rendering an image with no change to this component.
   */
  it('renders the <Card> placeholder face (never an <img>) for a technology with no verified art', () => {
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    const tile = container.querySelector('.build-model-tile')!
    expect(tile.querySelector('.hud-card__face-placeholder')).not.toBeNull()
    expect(tile.querySelector('.hud-card__face-name')!.textContent).toBe('Stim Packs')
    expect(tile.querySelectorAll('img')).toHaveLength(0)
  })

  it('falls back to a named box (still no <img>) when the catalog names no card for the technology', () => {
    useGameStore.setState((s) => ({ catalog: { ...s.catalog, technologyCardIds: {} } }))
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    expect(container.querySelector('.build-technology-tile__no-card')!.textContent).toBe('Stim Packs')
    // > **CORRECTION (the Technology-cost unification).** This read `container.querySelectorAll
    // > ('img')` — the WHOLE page — which was equivalent to "the tile has no img" only while the
    // > page contained no other image at all. The shared `<CostReadout>` this page now uses renders
    // > two resource ICONS, so the whole-page count is 2 and always will be.
    // >
    // > Scoped to the tile, which is what the row is about: a technology the catalog names no card
    // > for must fall back to a NAMED BOX, never a guessed `<img>` (doc 10 §8.2). Asserting it of
    // > the tile is strictly closer to that claim than asserting it of the page ever was — the old
    // > form would also have failed for a decorative image somewhere else entirely.
    expect(container.querySelector('.build-model-tile')!.querySelectorAll('img')).toHaveLength(0)
  })

  /**
   * Doc 10 §5.0, pinned rather than left as a review check. `PurchaseTechnology` carries no
   * `useSpecialDiscount` field, and `ResearchDecider` prices it with the no-discount overload — so a
   * discount affordance here would be a lie. Checked as an absence of the WORD anywhere on the page
   * (which also catches the special-order banner leaking in), plus the banner's own class.
   */
  it('renders NO discount affordance anywhere on the page', () => {
    seedResearch([
      purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      PASS_RESEARCH,
    ])
    render()

    expect(container.textContent!.toLowerCase()).not.toContain('discount')
    expect(container.querySelector('.build-modal__special-order-hint')).toBeNull()
  })

  it('renders none of the three Build page bodies', () => {
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['Technology'])
  })

  // §2.2's third invariant, seen from the component: no purchasing UI for the other Research steps.
  it('does not render the Technology page at COMBAT_CARDS or SPECIAL_CAPABILITY', () => {
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])], 'COMBAT_CARDS')
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
    expect(container.textContent).not.toContain('Stim Packs')
  })

  // §2.2's first invariant — the one doc 05 calls "the single easiest thing to get wrong".
  it('does not render the Technology page for ANOTHER player`s Research order', () => {
    useLiveStore.getState().setProjection(researchView('TECHNOLOGY', 'p1', 'p2'), index())
    useLiveStore.getState().setLegal([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])], 1, 'p1')
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
    expect(container.textContent).not.toContain('Stim Packs')
  })

  it('mock mode renders no Technology page at all, and no Next-step button', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
    expect(container.textContent).not.toContain('Stim Packs')
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })
})

describe('BuildingModal — the Next-step button chooses its command by page (doc 10 §7)', () => {
  it('submits PassResearchStep on the Technology page, labelled for what it actually does', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]), PASS_RESEARCH])
    render()

    const button = container.querySelector('.build-modal__next-step-button') as HTMLButtonElement
    expect(button.textContent).toBe('Skip and finish') // never "Next step" — passing ENDS the order
    expect(button.disabled).toBe(false)

    await act(async () => {
      button.click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(PASS_RESEARCH)
  })

  it('still submits PassBuildStep on a Build page — the shipped behaviour, unchanged', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()

    const button = container.querySelector('.build-modal__next-step-button') as HTMLButtonElement
    expect(button.textContent).toBe('Next step')

    await act(async () => {
      button.click()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(PASS_BUILD)
  })

  it('a double click passes ONE step, even when the server is quick to offer the next', async () => {
    const { session, submit } = fakeSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    const button = container.querySelector('.build-modal__next-step-button') as HTMLButtonElement

    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    })
    act(() => useLiveStore.getState().setLegal([PASS_BUILD], 2, 'p1'))
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
    })

    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('is DISABLED on the Technology page when no PassResearchStep is offered (presence-gated, not assumed)', () => {
    seedResearch([purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    expect((container.querySelector('.build-modal__next-step-button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('a legal PassBuildStep does NOT enable the Technology page`s button (the two are not interchangeable)', () => {
    seedResearch([PASS_BUILD])
    render()

    expect((container.querySelector('.build-modal__next-step-button') as HTMLButtonElement).disabled).toBe(true)
  })
})
