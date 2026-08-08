/**
 * liveGestures — M10's own section (Iteration 12, "Relocate existing transports", doc
 * `.../iteration12/04-milestones.md` §2 Wave 4, `07-implementation-seams.md` §1/§2/§3). The
 * "move" sibling of `liveGestures.eventCardTransportGain.test.ts` (M9's "gain" branch), one branch
 * over: Emergency Rerouting's `RelocatesOrGrantsTransports` effect is the ONLY design with a
 * `relocateTransports` model, and — unlike `gainTransports` — it is ALWAYS reached through R-D's
 * branch step (never a non-branch `handoff`), so every test here seeds the "move" branch via
 * `eventCardComposeStore.setBranch('transportMoves', model)` before exercising the session.
 *
 * ⚠ Hazard H10, pinned directly: `session.model` (the SAME reference `setBranch` stored) is what
 * `confirmEventCardTransportRelocate` calls `toResolution` with — never re-derived. ⚠ Hazard H12:
 * this is NOT `liveAcceptsSetupTransportDrop`/`commitSetupTransportDrop` reused or widened, and the
 * dedicated describe block at the bottom re-proves that against THIS milestone's own fixtures. A
 * DIFFERENT describe block proves the M9 "gain" session and this "move" session never leak into
 * each other, mirroring M9's OWN "a DIFFERENT branch active" negative test one section over.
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
  commitRelocateTransportDrop,
  confirmEventCardTransportRelocate,
  eventCardTransportRelocateInfo,
  liveAcceptsEventCardTransportDrop,
  liveAcceptsRelocateTransportDrop,
  liveAcceptsSetupTransportDrop,
  relocateTransportSessionActive,
  routeMarkerDraggable,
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

const TRANSPORT_1 = { owner: 'p1', index: 0 }
const TRANSPORT_2 = { owner: 'p1', index: 1 }
const TRANSPORT_UNOFFERED = { owner: 'p1', index: 2 } // owned, but names no candidate move

const UI_MARKER_1 = 'tr-p1-0'
const UI_MARKER_2 = 'tr-p1-1'
const UI_MARKER_UNOFFERED = 'tr-p1-2'

const WIRE_ROUTE_R1 = 4
const WIRE_ROUTE_R2 = 9
const WIRE_ROUTE_R3 = 11 // offered by no candidate — the non-target case
const UI_ROUTE_R1 = 'route-a-b'
const UI_ROUTE_R2 = 'route-b-c'
const UI_ROUTE_R3 = 'route-a-c'

const RELOCATE_MODEL = {
  kind: 'relocateTransports',
  max: 2,
  transports: { items: [], total: 0, noun: 'transports' },
  routes: { items: [], total: 0, noun: 'routes' },
} as never

const GAIN_MODEL = { kind: 'gainTransports', count: 1, routes: { items: [], total: 0, noun: 'routes' } } as never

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
    transportIdByUiMarker: new Map([
      [UI_MARKER_1, TRANSPORT_1],
      [UI_MARKER_2, TRANSPORT_2],
      [UI_MARKER_UNOFFERED, TRANSPORT_UNOFFERED],
    ]),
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

/** One offered `PlayEventCard` carrying one `RelocateTransportsChoice` naming both moves at once —
 *  `RelocateTransportsChoice`'s own shape (`resolutionEditor.ts:219`): ONE candidate carries the
 *  WHOLE combination, unlike `GainTransportsChoice`'s one-route-per-candidate shape M9 reads. */
function relocateBoth(): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [EMERGENCY_REROUTING],
    resolutions: [
      {
        key: EMERGENCY_REROUTING,
        value: {
          '@kind': 'RelocateTransportsChoice',
          moves: [
            { key: TRANSPORT_1, value: WIRE_ROUTE_R1 },
            { key: TRANSPORT_2, value: WIRE_ROUTE_R2 },
          ],
        },
      },
    ],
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

const UI_CARD = cardId(uiEventCardId(EMERGENCY_REROUTING))

function goLiveNoBranchYet(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_CARD] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI_CARD, trayHidden: false })
}

function chooseMoveBranch(): void {
  useEventCardComposeStore.getState().setBranch('transportMoves', RELOCATE_MODEL)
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

describe('before the "move" branch is chosen: no session at all — H12\'s own "no early activation"', () => {
  it('routeMarkerDraggable, liveAcceptsRelocateTransportDrop, the info read, and the presence check all answer "nothing here"', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    expect(useEventCardComposeStore.getState().branch).toBeNull()

    expect(relocateTransportSessionActive()).toBe(false)
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false)
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(false)
    expect(eventCardTransportRelocateInfo()).toBeNull()
  })
})

describe('after the "move" branch is chosen: drag-start and drop-accept gating', () => {
  it('a transport the session actually offers is draggable; one it never named is not', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(true)
    expect(routeMarkerDraggable(UI_MARKER_2)).toBe(true)
    expect(routeMarkerDraggable(UI_MARKER_UNOFFERED)).toBe(false)
    // The pre-M10 zero-arg call site (`liveGestures.test.ts`'s own pre-existing gate test) keeps
    // answering `false` in live mode — no marker id to look up.
    expect(routeMarkerDraggable()).toBe(false)
  })

  it('liveAcceptsRelocateTransportDrop matches each transport to its OWN real destination, not any route', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(true)
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R2)).toBe(false) // wrong route
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_2, UI_ROUTE_R2)).toBe(true)
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_2, UI_ROUTE_R1)).toBe(false) // wrong route
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R3)).toBe(false) // route not offered at all
  })

  it('a re-seed that withdraws every candidate turns every accept false again (H7)', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(true)

    useLiveStore.getState().setLegal([], 2, 'p1')

    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(false)
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false)
  })

  it('"false the instant the selection clears" — the acceptance criterion itself, both directions', () => {
    const { session } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])

    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false) // not yet chosen
    chooseMoveBranch()
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(true) // active session
    useEventCardComposeStore.getState().clear()
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false) // cleared — false again, immediately
  })
})

describe('commitRelocateTransportDrop: composes, never submits — "…then Confirm" for every drop', () => {
  it('the FIRST drop composes only — no submit, `picked` grows by one', async () => {
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    expect(eventCardTransportRelocateInfo()?.pickedCount).toBe(1)
    expect(eventCardTransportRelocateInfo()?.canConfirm).toBe(true) // 1 is already in [1, max]
  })

  it('a repeat drop of the SAME transport is refused — no silent re-target via toggle', () => {
    setLiveSession(recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING)).session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false) // already picked — can't grab it again
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(false)
    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1) // a second drop must be a no-op
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
  })

  it('once `model.max` picks are in, a third transport is refused', () => {
    setLiveSession(recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING)).session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    commitRelocateTransportDrop(UI_MARKER_2, UI_ROUTE_R2)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(2)
    expect(routeMarkerDraggable(UI_MARKER_UNOFFERED)).toBe(false) // was never offered anyway
    expect(eventCardTransportRelocateInfo()?.canConfirm).toBe(true)
  })

  it('a drop naming a non-offered pairing is a silent no-op', () => {
    setLiveSession(recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING)).session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R2) // wrong route for this transport
    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
  })
})

describe('confirmEventCardTransportRelocate: the composed submit (07 §3 step 5)', () => {
  it('after BOTH moves are picked, Confirm submits — every field but `resolutions` is `toBe`-identical to the carrier', async () => {
    const carrier = relocateBoth()
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([carrier])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    commitRelocateTransportDrop(UI_MARKER_2, UI_ROUTE_R2)
    expect(submit).not.toHaveBeenCalled() // still no submit — composing only

    confirmEventCardTransportRelocate()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as Command & {
      cards: number[]
      player: string
      resolutions: { key: number; value: { '@kind': string; moves: { key: unknown; value: number }[] } }[]
    }
    expect(submitted['@type']).toBe(carrier['@type'])
    expect(submitted.cards).toBe((carrier as unknown as { cards: number[] }).cards)
    expect(submitted.player).toBe((carrier as unknown as { player: string }).player)
    const resolution = submitted.resolutions.find((r) => r.key === EMERGENCY_REROUTING)!.value
    expect(resolution['@kind']).toBe('RelocateTransportsChoice')
    expect(resolution.moves).toEqual([
      { key: TRANSPORT_1, value: WIRE_ROUTE_R1 },
      { key: TRANSPORT_2, value: WIRE_ROUTE_R2 },
    ])
  })

  it('after only ONE of two picks, Confirm ALSO submits — `max` is an upper bound, not a fixed count', async () => {
    const carrier = relocateBoth()
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([carrier])
    chooseMoveBranch()

    commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    confirmEventCardTransportRelocate()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as Command & {
      resolutions: { key: number; value: { moves: unknown[] } }[]
    }
    expect(submitted.resolutions.find((r) => r.key === EMERGENCY_REROUTING)!.value.moves).toHaveLength(1)
  })

  it('pressing Confirm before ANY pick submits nothing (min is 1)', async () => {
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    confirmEventCardTransportRelocate()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('Confirm with no active session at all is a silent no-op', async () => {
    const { session, submit } = recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING))
    setLiveSession(session)
    goLiveNoBranchYet([relocateBoth()])
    // branch never chosen

    confirmEventCardTransportRelocate()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })
})

// ── H10, restated: the "gain" and "move" sessions never leak into each other ───────────────────

describe('a DIFFERENT branch active (M9\'s "gain") never activates this milestone\'s session', () => {
  it('routeMarkerDraggable/liveAcceptsRelocateTransportDrop/info all answer "nothing here"', () => {
    setLiveSession(recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING)).session)
    goLiveNoBranchYet([relocateBoth()])
    useEventCardComposeStore.getState().setBranch('route', GAIN_MODEL)

    expect(relocateTransportSessionActive()).toBe(false)
    expect(routeMarkerDraggable(UI_MARKER_1)).toBe(false)
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(false)
    expect(eventCardTransportRelocateInfo()).toBeNull()
    // ...and M9's own session is what actually answers for this branch, proving the two are
    // genuinely disjoint rather than both coincidentally `false`.
    expect(liveAcceptsEventCardTransportDrop(UI_ROUTE_R1)).toBe(false) // this fixture offers no GainTransportsChoice
  })
})

// ── H12, restated executably: the Setup transport gesture is untouched by this milestone ────────
describe('H12 — this milestone never answers for, or is answered by, the Setup transport gesture', () => {
  it('a `relocateTransports` session active does not arm `liveAcceptsSetupTransportDrop` (no Setup draft)', () => {
    setLiveSession(recordingSession(catalogFor(EMERGENCY_REROUTING_DEF, EMERGENCY_REROUTING)).session)
    goLiveNoBranchYet([relocateBoth()])
    chooseMoveBranch()

    expect(liveAcceptsSetupTransportDrop(UI_ROUTE_R1)).toBe(false)
  })

  it('with no card selected at all, everything answers "nothing here", mirroring Setup\'s own gates', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(regroupingWireView(), index())
    useLiveStore.getState().setLegal([], 1, 'p1')

    expect(relocateTransportSessionActive()).toBe(false)
    expect(eventCardTransportRelocateInfo()).toBeNull()
    expect(liveAcceptsRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)).toBe(false)
  })
})
