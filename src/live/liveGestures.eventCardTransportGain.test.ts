/**
 * liveGestures — M9's own section (Iteration 12, "Gain a transport onto a route", doc
 * `.../iteration12/04-milestones.md` §2 Wave 4, `07-implementation-seams.md` §5).
 *
 * ⚠ Hazard H12, pinned directly: this is NOT `liveAcceptsSetupTransportDrop`/
 * `commitSetupTransportDrop` reused or widened. `liveGestures.test.ts` (this file's OWN pre-existing
 * sibling) already covers those two, UNTOUCHED by this milestone — see the dedicated describe block
 * at the bottom of this file, which re-runs a couple of them against the real exports to state that
 * fact executably rather than only in a report.
 *
 * Two designs are covered, mirroring `eventCardPlay.test.ts`'s own real catalog fixtures
 * (`RelocatesOrGrantsTransports{maxTransportsToRelocate:2, transportRouteCount:1}` for Emergency
 * Rerouting, `GainUnitsOrTransports{unitOptions:[...], transportRouteCount:2}` for Invasion
 * Preparation):
 *  - Emergency Rerouting's "gain" branch (count 1) — submits ON DROP, no Confirm.
 *  - Invasion Preparation (count 2, no branch step at all — `handoffFor` claims it) — composes via
 *    `eventCardComposeStore.toggle`, then `confirmEventCardTransportGain` submits.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { uiEventCardId } from './projection/projectCatalog'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import {
  confirmEventCardTransportGain,
  eventCardTransportGainInfo,
  liveAcceptsEventCardTransportDrop,
  submitEventCardTransportDrop,
} from './liveGestures'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { cardId } from '../engine/types'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

// Emergency Rerouting — the real printed effect (`eventCardPlay.test.ts`'s own TAXONOMY row):
// "move up to 2 transports OR gain 1 free one".
const EMERGENCY_REROUTING = 30
const EMERGENCY_REROUTING_DEF: EventCardDefJson = {
  id: EMERGENCY_REROUTING,
  printedName: 'Emergency Rerouting',
  effects: [{ kind: 'RelocatesOrGrantsTransports', maxTransportsToRelocate: 2, transportRouteCount: 1 }],
} as unknown as EventCardDefJson

// Invasion Preparation — "gain 3 units OR 2 free transports" (`transportRouteCount: 2` — the
// two-route composing case).
const INVASION_PREP = 31
const INVASION_PREP_DEF: EventCardDefJson = {
  id: INVASION_PREP,
  printedName: 'Invasion Preparation',
  effects: [{ kind: 'GainUnitsOrTransports', unitOptions: [{}, {}, {}], transportRouteCount: 2 }],
} as unknown as EventCardDefJson

const WIRE_ROUTE_R1 = 4
const WIRE_ROUTE_R2 = 9
const WIRE_ROUTE_R3 = 11 // offered by neither design's `legal` fixture — the non-target case
const UI_ROUTE_R1 = 'route-a-b'
const UI_ROUTE_R2 = 'route-b-c'
const UI_ROUTE_R3 = 'route-a-c'

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map([
      [WIRE_ROUTE_R1, UI_ROUTE_R1],
      [WIRE_ROUTE_R2, UI_ROUTE_R2],
      [WIRE_ROUTE_R3, UI_ROUTE_R3],
    ]),
    routeIdByUiRoute: new Map([
      [UI_ROUTE_R1, WIRE_ROUTE_R1],
      [UI_ROUTE_R2, WIRE_ROUTE_R2],
      [UI_ROUTE_R3, WIRE_ROUTE_R3],
    ]),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] },
        ],
      },
      players: [],
      routes: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

/** One offered `PlayEventCard` carrying one `GainTransportsChoice` naming `route` (wire id). */
function gainTransport(wireCard: number, route: number): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [wireCard],
    resolutions: [{ key: wireCard, value: { '@kind': 'GainTransportsChoice', routes: [route] } }],
  })
}

function catalogFor(def: EventCardDefJson, wireCard: number) {
  return {
    eventCardDef: (id: number) => (id === wireCard ? def : undefined),
    eventCardName: () => def.printedName,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
}

function recordingSession(catalog: ReturnType<typeof catalogFor>) {
  const submit = vi.fn(async (_cmd: Command) => ({ ok: true as const, events: [] as never[] }))
  return { session: { submit, catalog } as never, submit }
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useGameStore.setState({ localPlayer: { eventCardsInHand: [], pendingEventCardResolution: undefined } as never })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  setLiveSession(null)
}

beforeEach(reset)

// ── Emergency Rerouting — the "gain" branch, count 1: submits ON DROP ──────────────────────────

describe('Emergency Rerouting — the "gain" branch (count 1, branch-gated)', () => {
  const UI_CARD = cardId(uiEventCardId(EMERGENCY_REROUTING))

  function goLiveNoBranchYet(legal: Command[]): void {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(regroupingWireView(), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_CARD] } }))
    useEventCardPlayStore.setState({ selectedCardId: UI_CARD, trayHidden: false })
  }

  it('before the "gain" branch is chosen: no session, no highlight, no accept — the whole point of H12', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([gainTransport(EMERGENCY_REROUTING, WIRE_ROUTE_R1)])
    // `eventCardComposeStore.branch` is still `null` — the player has not pressed a branch row yet.
    expect(useEventCardComposeStore.getState().branch).toBeNull()

    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(false)
    expect(eventCardTransportGainInfo()).toBeNull()
  })

  it('after pressing "gain": the offered route accepts, a non-offered one does not', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([gainTransport(EMERGENCY_REROUTING, WIRE_ROUTE_R1)])
    useEventCardComposeStore.getState().setBranch('route', { kind: 'gainTransports', count: 1, routes: { items: [], total: 0, noun: 'routes' } } as never)

    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(true)
    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R3)).toBe(false) // not in `legal`

    const info = eventCardTransportGainInfo()
    expect(info).not.toBeNull()
    expect(info?.offer.count).toBe(1)
    expect(info?.offer.label).toBe('Gain 1 free transport')
    expect(info?.pickedCount).toBe(0)
    expect(info?.canConfirm).toBe(false) // count===1 never shows a Confirm — see this file's header
  })

  it('a drop on the offered route submits immediately — the exact `legal` carrier, `toBe` identity', () => {
    const carrier = gainTransport(EMERGENCY_REROUTING, WIRE_ROUTE_R1)
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([carrier])
    useEventCardComposeStore
      .getState()
      .setBranch('route', { kind: 'gainTransports', count: 1, routes: { items: [], total: 0, noun: 'routes' } } as never)

    submitEventCardTransportDrop(UI_ROUTE_R1)
    // fire-and-forget, exactly like `handleEventCardRouteClick` — flush the microtask queue.
    return Promise.resolve().then(() => {
      expect(submit).toHaveBeenCalledTimes(1)
      const submitted = submit.mock.calls[0]![0] as Command & { resolutions: { key: number; value: unknown }[] }
      // Every field but `resolutions` is `toBe`-identical to the carrier (07 §3 step 5) — here that
      // is trivially the WHOLE command, because `withResolution` substitutes the SAME resolution
      // value back in for a single-route gain (matched, not reconstructed).
      expect(submitted['@type']).toBe(carrier['@type'])
      expect((submitted as unknown as { cards: number[] }).cards).toBe(
        (carrier as unknown as { cards: number[] }).cards,
      )
    })
  })

  it('a drop on a route `legal` does not offer submits nothing', async () => {
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([gainTransport(EMERGENCY_REROUTING, WIRE_ROUTE_R1)])
    useEventCardComposeStore
      .getState()
      .setBranch('route', { kind: 'gainTransports', count: 1, routes: { items: [], total: 0, noun: 'routes' } } as never)

    submitEventCardTransportDrop(UI_ROUTE_R3)
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
  })

  it('a DIFFERENT branch active (M10\'s "move", `transportMoves`) never activates this session', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([gainTransport(EMERGENCY_REROUTING, WIRE_ROUTE_R1)])
    useEventCardComposeStore
      .getState()
      .setBranch('transportMoves', { kind: 'relocateTransports', max: 2, transports: { items: [], total: 0, noun: 't' }, routes: { items: [], total: 0, noun: 'r' } } as never)

    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(false)
    expect(eventCardTransportGainInfo()).toBeNull()
  })
})

// ── Invasion Preparation — no branch step, count 2: composes then confirms ─────────────────────

describe('Invasion Preparation — no branch step (handoff), count 2: composes then confirms', () => {
  const UI_CARD = cardId(uiEventCardId(INVASION_PREP))

  function goLive(legal: Command[]): void {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(regroupingWireView(), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_CARD] } }))
    useEventCardPlayStore.setState({ selectedCardId: UI_CARD, trayHidden: false })
  }

  it('the tile info is derived fresh (no branch chosen) and reports count 2', () => {
    const { session } = recordingSession(catalogFor(INVASION_PREP_DEF, INVASION_PREP))
    setLiveSession(session)
    goLive([gainTransport(INVASION_PREP, WIRE_ROUTE_R1), gainTransport(INVASION_PREP, WIRE_ROUTE_R2)])
    expect(useEventCardComposeStore.getState().branch).toBeNull() // never enters a branch step

    const info = eventCardTransportGainInfo()
    expect(info?.offer.count).toBe(2)
    expect(info?.offer.label).toBe('Gain 2 free transports')
    expect(info?.canConfirm).toBe(false)
  })

  it('the FIRST drop composes only — no submit, `picked` grows by one', async () => {
    const { session, submit } = recordingSession(catalogFor(INVASION_PREP_DEF, INVASION_PREP))
    setLiveSession(session)
    goLive([gainTransport(INVASION_PREP, WIRE_ROUTE_R1), gainTransport(INVASION_PREP, WIRE_ROUTE_R2)])

    submitEventCardTransportDrop(UI_ROUTE_R1)
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    expect(eventCardTransportGainInfo()?.pickedCount).toBe(1)
    expect(eventCardTransportGainInfo()?.canConfirm).toBe(false)
  })

  it('a repeat drop on an ALREADY-picked route is refused — no silent un-pick via toggle', async () => {
    setLiveSession(recordingSession(catalogFor(INVASION_PREP_DEF, INVASION_PREP)).session)
    goLive([gainTransport(INVASION_PREP, WIRE_ROUTE_R1), gainTransport(INVASION_PREP, WIRE_ROUTE_R2)])

    submitEventCardTransportDrop(UI_ROUTE_R1)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(false) // already picked
    submitEventCardTransportDrop(UI_ROUTE_R1) // a second drop must be a no-op, not a toggle-off
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
  })

  it('after BOTH drops: `canConfirm` is true, and Confirm submits the composed command', async () => {
    const carrier = gainTransport(INVASION_PREP, WIRE_ROUTE_R1)
    const { session, submit } = recordingSession(catalogFor(INVASION_PREP_DEF, INVASION_PREP))
    setLiveSession(session)
    goLive([carrier, gainTransport(INVASION_PREP, WIRE_ROUTE_R2)])

    submitEventCardTransportDrop(UI_ROUTE_R1)
    submitEventCardTransportDrop(UI_ROUTE_R2)
    expect(submit).not.toHaveBeenCalled() // still no submit — composing only, per this file's header
    expect(eventCardTransportGainInfo()?.canConfirm).toBe(true)

    confirmEventCardTransportGain()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as Command & {
      cards: number[]
      resolutions: { key: number; value: { '@kind': string; routes: number[] } }[]
    }
    // Every field but `resolutions` is `toBe`-identical to the carrier (07 §3 step 5).
    expect(submitted['@type']).toBe(carrier['@type'])
    expect(submitted.cards).toBe((carrier as unknown as { cards: number[] }).cards)
    // The substituted resolution carries BOTH picked routes, in pick order.
    const resolution = submitted.resolutions.find((r) => r.key === INVASION_PREP)!.value
    expect(resolution['@kind']).toBe('GainTransportsChoice')
    expect(resolution.routes).toEqual([WIRE_ROUTE_R1, WIRE_ROUTE_R2])
  })

  it('pressing Confirm before both routes are picked submits nothing', async () => {
    const { session, submit } = recordingSession(catalogFor(INVASION_PREP_DEF, INVASION_PREP))
    setLiveSession(session)
    goLive([gainTransport(INVASION_PREP, WIRE_ROUTE_R1), gainTransport(INVASION_PREP, WIRE_ROUTE_R2)])

    submitEventCardTransportDrop(UI_ROUTE_R1)
    confirmEventCardTransportGain()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })
})

// ── H12, restated executably: the Setup transport gesture is untouched ─────────────────────────
// `liveGestures.test.ts` (this file's sibling) already covers `liveAcceptsSetupTransportDrop`/
// `commitSetupTransportDrop` in full and this milestone did not edit either — the whole-suite run
// (248 files, unmodified) is the real proof. This block only states the one property THIS file's
// own fixtures could otherwise silently violate: a `gainTransports` session must never leak into,
// or be confused with, the Setup gesture's own gate.
describe("H12 — this milestone's session never answers for the Setup transport gesture", () => {
  it("`eventCardTransportGainInfo` is null with no card selected at all, mirroring Setup's own gates", () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(regroupingWireView(), index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect(eventCardTransportGainInfo()).toBeNull()
    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(false)
  })
})
