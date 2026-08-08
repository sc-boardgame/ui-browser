/**
 * eventCardTargeting.routeEnd — Navigation Error's synchronous read layer (iteration 12, M11; doc
 * `.../iteration12/04-milestones.md` §2 Wave 5/§2.6, `07-implementation-seams.md` §2).
 *
 * Two things fail silently if they are not pinned here, and both are id-shaped:
 *
 *  1. **a z-axis route has TWO snappoints but only ONE entry in `uiRouteByRouteId`.**
 *     `galaxyLayout.ts` says so on the field itself (*"…which only ever carry the majorEnd snap
 *     id"*), so the MINOR end's snap id cannot come from that map. `uiSnapIdForRouteEnd` gets it
 *     from `index.layout.zAxisRoutes` instead, through `galaxyLayout.ts`'s OWN `zAxisSnapId`
 *     builder, and decides which end is major by comparing against `uiRouteByRouteId` rather than
 *     by array position (that array DROPS an end whose planet is unplaced, so position is not
 *     stable — the last case below is exactly that).
 *  2. **the second pick must be narrowed by the FIRST**, and candidate-driven. The narrowing is the
 *     whole reason this interaction needs no new "now pick the minor end" vocabulary: after one
 *     click the board lights up only the ends that are actually pairable, which for this design
 *     means "any end of a different route" — a fact this repo reads out of the offered candidates
 *     rather than re-deriving.
 *
 * The ui ids here are deliberately NOT the identity of the wire ids, and the major end of route 2
 * deliberately sits on a DIFFERENT planet from the major end of route 1 — a fixture where the two
 * id spaces coincide cannot catch a missing translation.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { uiEventCardId } from './projection/projectCatalog'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import { WIRED_TARGET_KINDS, eventCardTargetKey } from './eventCardTargets'
import type { EventCardTarget } from './eventCardTargets'
import {
  activeEventCardTargets,
  eventCardAcceptsRouteEndClick,
  eventCardRouteEndTargetForClick,
  eventCardRouteEndTargets,
  uiSnapIdForRouteEnd,
} from './eventCardTargeting'
import type { ProjectionIndex } from './projection/projectView'

/** Navigation Error — `SwapsZAxisRouteEndpoints`. */
const CARD = 13
const DEF: EventCardDefJson = {
  id: CARD,
  printedName: 'Navigation Error',
  effects: [{ kind: 'SwapsZAxisRouteEndpoints' }],
} as unknown as EventCardDefJson

const R1 = 1
const R2 = 2

// Route 1: major end on `char` facing U, minor end on `torus` facing D.
// Route 2: major end on `vyctorv` facing L, minor end on `char` facing R.
// So `char` carries one MAJOR end and one MINOR end — the case that catches "assume ends[0] is
// major" and "assume one planet means one route".
const SNAP_R1_MAJOR = 'zaxis-char-U'
const SNAP_R1_MINOR = 'zaxis-torus-D'
const SNAP_R2_MAJOR = 'zaxis-vyctorv-L'
const SNAP_R2_MINOR = 'zaxis-char-R'

function layout(): ProjectionIndex['layout'] {
  return {
    planets: new Map(),
    connections: [],
    routeIdByUiRoute: new Map(),
    uiRouteByRouteId: new Map(),
    zAxisRoutes: [
      { id: R1, ends: [{ uiPlanetId: 'char', direction: 'U' }, { uiPlanetId: 'torus', direction: 'D' }] },
      { id: R2, ends: [{ uiPlanetId: 'vyctorv', direction: 'L' }, { uiPlanetId: 'char', direction: 'R' }] },
    ],
    diagnostics: [],
  } as unknown as ProjectionIndex['layout']
}

/** `uiRouteByRouteId` carries the MAJOR end's snap id only — `galaxyLayout.ts`'s own contract. */
const UI_ROUTE_BY_ROUTE_ID = new Map<number, string>([
  [R1, SNAP_R1_MAJOR],
  [R2, SNAP_R2_MAJOR],
])

function projectionIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: UI_ROUTE_BY_ROUTE_ID,
    routeIdByUiRoute: new Map([...UI_ROUTE_BY_ROUTE_ID].map(([id, ui]) => [ui, id])),
    planetIdMap: {
      toUi: (id: string) => id,
      toEngine: (id: string) => id,
      engineIds: [],
      uiIds: [],
    },
    layout: layout(),
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    ...over,
  } as unknown as ProjectionIndex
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
      planets: [],
      eventCards: [],
    },
  } as unknown as WirePlayerView
}

function swap(routeA: number, routeAMajorEnd: boolean, routeB: number, routeBMajorEnd: boolean): EventCardResolution {
  return {
    '@kind': 'SwapZAxisRouteEndpointsChoice',
    routeA,
    routeAMajorEnd,
    routeB,
    routeBMajorEnd,
  } as unknown as EventCardResolution
}

function play(resolution: EventCardResolution): Command {
  return {
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [CARD],
    resolutions: [{ key: CARD, value: resolution }],
  } as unknown as Command
}

/** The engine generator's own enumeration for two z-axis routes — both orders, all four combos. */
const LEGAL: Command[] = [
  swap(R1, true, R2, true),
  swap(R1, true, R2, false),
  swap(R1, false, R2, true),
  swap(R1, false, R2, false),
  swap(R2, true, R1, true),
  swap(R2, true, R1, false),
  swap(R2, false, R1, true),
  swap(R2, false, R1, false),
].map(play)

const ALL_SNAPS = [SNAP_R1_MAJOR, SNAP_R1_MINOR, SNAP_R2_MAJOR, SNAP_R2_MINOR]
const end = (route: number, majorEnd: boolean): EventCardTarget => ({ kind: 'routeEnd', route, majorEnd })

function seed(legal: readonly Command[] = LEGAL, index: ProjectionIndex = projectionIndex()): void {
  useLiveStore.getState().setProjection(regroupingWireView(), index)
  useLiveStore.getState().setLegal([...legal], 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(CARD))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(CARD)) })
}

function snapsOf(targets: readonly EventCardTarget[]): string[] {
  const index = useLiveStore.getState().index!
  return targets
    .map((t) => (t.kind === 'routeEnd' ? uiSnapIdForRouteEnd(index, t.route, t.majorEnd) : undefined))
    .filter((s): s is string => s !== undefined)
    .sort()
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => (id === CARD ? DEF : undefined),
      eventCardName: () => 'Navigation Error',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
})

afterEach(() => {
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

// ── the id seam ───────────────────────────────────────────────────────────────────────────────

describe('uiSnapIdForRouteEnd — the major end comes from `uiRouteByRouteId`, the minor one cannot', () => {
  it('resolves BOTH ends of both routes, and never confuses one for the other', () => {
    const index = projectionIndex()
    expect(uiSnapIdForRouteEnd(index, R1, true)).toBe(SNAP_R1_MAJOR)
    expect(uiSnapIdForRouteEnd(index, R1, false)).toBe(SNAP_R1_MINOR)
    expect(uiSnapIdForRouteEnd(index, R2, true)).toBe(SNAP_R2_MAJOR)
    expect(uiSnapIdForRouteEnd(index, R2, false)).toBe(SNAP_R2_MINOR)
  })

  it('is not fooled by array ORDER — route 2 lists its major end first, route 1 does too, and the answer comes from the map either way', () => {
    // Same geometry, ends listed the other way round for route 1. `uiRouteByRouteId` is unchanged,
    // so the answers must be unchanged: position is not what decides.
    const flipped = projectionIndex({
      layout: {
        ...layout(),
        zAxisRoutes: [
          { id: R1, ends: [{ uiPlanetId: 'torus', direction: 'D' }, { uiPlanetId: 'char', direction: 'U' }] },
          { id: R2, ends: [{ uiPlanetId: 'char', direction: 'R' }, { uiPlanetId: 'vyctorv', direction: 'L' }] },
        ],
      } as unknown as ProjectionIndex['layout'],
    })
    expect(uiSnapIdForRouteEnd(flipped, R1, true)).toBe(SNAP_R1_MAJOR)
    expect(uiSnapIdForRouteEnd(flipped, R1, false)).toBe(SNAP_R1_MINOR)
    expect(uiSnapIdForRouteEnd(flipped, R2, true)).toBe(SNAP_R2_MAJOR)
    expect(uiSnapIdForRouteEnd(flipped, R2, false)).toBe(SNAP_R2_MINOR)
  })

  it('an end whose planet is not placed has no snappoint — `undefined`, never a guess', () => {
    // `galaxyLayout.ts` OMITS an unresolvable end (with a diagnostic) rather than defaulting it.
    const oneEnded = projectionIndex({
      layout: {
        ...layout(),
        zAxisRoutes: [{ id: R1, ends: [{ uiPlanetId: 'char', direction: 'U' }] }],
      } as unknown as ProjectionIndex['layout'],
    })
    expect(uiSnapIdForRouteEnd(oneEnded, R1, true)).toBe(SNAP_R1_MAJOR)
    expect(uiSnapIdForRouteEnd(oneEnded, R1, false)).toBeUndefined()
    // A route that is not a z-axis route at all resolves to nothing, in either direction.
    expect(uiSnapIdForRouteEnd(oneEnded, 99, true)).toBeUndefined()
    expect(uiSnapIdForRouteEnd(oneEnded, 99, false)).toBeUndefined()
  })
})

// ── the three states of the pick ──────────────────────────────────────────────────────────────

describe('eventCardRouteEndTargets — the ordered-looking pick, in its three real states', () => {
  it('nothing picked: every end any candidate names, on both routes', () => {
    seed()
    expect(activeEventCardTargets()?.targetKind).toBe('routeEnd')
    expect(snapsOf(eventCardRouteEndTargets())).toEqual([...ALL_SNAPS].sort())
  })

  it('one picked: that end, plus every end PAIRABLE with it — and never the same route’s other end', () => {
    seed()
    useEventCardComposeStore.getState().toggle(end(R1, true))
    const snaps = snapsOf(eventCardRouteEndTargets())
    // The first pick stays acceptable so a misclick is recoverable (`toggle` un-picks it).
    expect(snaps).toContain(SNAP_R1_MAJOR)
    // Both ends of the OTHER route are pairable.
    expect(snaps).toContain(SNAP_R2_MAJOR)
    expect(snaps).toContain(SNAP_R2_MINOR)
    // The same route's other end is NOT — no candidate names one route twice, and this repo
    // re-derives no rule to say so.
    expect(snaps).not.toContain(SNAP_R1_MINOR)
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MINOR)).toBe(false)
  })

  it('the narrowing works from the MINOR end too — `majorEnd` is a property of the click, not of its ordinal', () => {
    seed()
    useEventCardComposeStore.getState().toggle(end(R2, false))
    const snaps = snapsOf(eventCardRouteEndTargets())
    expect(snaps.sort()).toEqual([SNAP_R1_MAJOR, SNAP_R1_MINOR, SNAP_R2_MINOR].sort())
  })

  it('both picked: only the two picks remain clickable, so the only board gesture left is un-picking', () => {
    seed()
    useEventCardComposeStore.getState().toggle(end(R1, true))
    useEventCardComposeStore.getState().toggle(end(R2, false))
    expect(snapsOf(eventCardRouteEndTargets()).sort()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MINOR].sort())
    expect(eventCardAcceptsRouteEndClick(SNAP_R2_MAJOR)).toBe(false)
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MINOR)).toBe(false)
  })

  it('clicking a picked end again un-picks it and restores the full pool', () => {
    seed()
    const target = eventCardRouteEndTargetForClick(SNAP_R1_MAJOR)!
    useEventCardComposeStore.getState().toggle(target)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    useEventCardComposeStore.getState().toggle(eventCardRouteEndTargetForClick(SNAP_R1_MAJOR)!)
    expect(useEventCardComposeStore.getState().picked).toHaveLength(0)
    expect(snapsOf(eventCardRouteEndTargets())).toEqual([...ALL_SNAPS].sort())
  })

  it('the target a click resolves to carries the WIRE end, matched off a real candidate', () => {
    seed()
    expect(eventCardRouteEndTargetForClick(SNAP_R1_MINOR)).toEqual(end(R1, false))
    expect(eventCardRouteEndTargetForClick(SNAP_R2_MAJOR)).toEqual(end(R2, true))
    expect(eventCardRouteEndTargetForClick('zaxis-char-D')).toBeNull()
    expect(eventCardRouteEndTargetForClick('route-char-torus')).toBeNull()
  })
})

// ── the §5.2 one-function property, and H7 ────────────────────────────────────────────────────

describe('the highlight set IS the acceptance set (hookup guide §5.2), at every step', () => {
  it('compared to each other, before and after the first pick', () => {
    seed()
    const probes = [...ALL_SNAPS, 'zaxis-char-D', 'route-char-torus']

    const highlighted = () => probes.filter((s) => snapsOf(eventCardRouteEndTargets()).includes(s)).sort()
    const accepted = () => probes.filter((s) => eventCardAcceptsRouteEndClick(s)).sort()

    expect(highlighted()).toEqual(accepted())
    expect(highlighted()).toEqual([...ALL_SNAPS].sort())

    useEventCardComposeStore.getState().toggle(end(R1, true))
    expect(highlighted()).toEqual(accepted())
    expect(highlighted()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MAJOR, SNAP_R2_MINOR].sort())

    useEventCardComposeStore.getState().toggle(end(R2, true))
    expect(highlighted()).toEqual(accepted())
    expect(highlighted()).toEqual([SNAP_R1_MAJOR, SNAP_R2_MAJOR].sort())
  })

  it('a re-seed that withdraws the offer empties BOTH in the same call (H7 — nothing is cached)', () => {
    seed()
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(true)
    useLiveStore.getState().setLegal([], 2, 'p1')
    expect(eventCardRouteEndTargets()).toHaveLength(0)
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(false)
  })

  it('a narrower `legal` narrows the pool — the candidates decide, never the layout', () => {
    // Only ONE candidate offered: the pool is that candidate's two ends and nothing else, even
    // though the layout still knows about all four.
    seed([play(swap(R1, false, R2, true))])
    expect(snapsOf(eventCardRouteEndTargets()).sort()).toEqual([SNAP_R1_MINOR, SNAP_R2_MAJOR].sort())
    useEventCardComposeStore.getState().toggle(end(R1, false))
    expect(snapsOf(eventCardRouteEndTargets()).sort()).toEqual([SNAP_R1_MINOR, SNAP_R2_MAJOR].sort())
  })
})

// ── the gates ─────────────────────────────────────────────────────────────────────────────────

describe('nothing is armed unless this exact card is genuinely the board’s input surface', () => {
  it('no selection ⇒ no targets', () => {
    seed()
    useEventCardPlayStore.setState({ selectedCardId: null })
    expect(eventCardRouteEndTargets()).toHaveLength(0)
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(false)
  })

  it('mock mode ⇒ no targets, so the map is byte-identical without a live seat', () => {
    seed()
    useConsoleStore.setState({ mapLive: false })
    expect(eventCardRouteEndTargets()).toHaveLength(0)
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(false)
  })

  it('`routeEnd` out of WIRED_TARGET_KINDS ⇒ no targets (the sequencing device, restored after)', () => {
    const kinds = WIRED_TARGET_KINDS as Set<string>
    kinds.delete('routeEnd')
    try {
      seed()
      expect(activeEventCardTargets()).toBeNull()
      expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(false)
    } finally {
      kinds.add('routeEnd')
    }
    expect(eventCardAcceptsRouteEndClick(SNAP_R1_MAJOR)).toBe(true)
  })

  it('a pick left over from a DIFFERENT target kind cannot narrow this one into nonsense', () => {
    seed()
    useEventCardComposeStore.getState().toggle({ kind: 'route', route: R1 })
    // Non-`routeEnd` picks are filtered out, so this reads as "nothing picked" — the full pool.
    expect(snapsOf(eventCardRouteEndTargets())).toEqual([...ALL_SNAPS].sort())
  })

  it('every target’s key round-trips through `eventCardTargetKey` distinctly', () => {
    seed()
    const keys = eventCardRouteEndTargets().map(eventCardTargetKey)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
