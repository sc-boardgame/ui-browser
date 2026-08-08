// @vitest-environment jsdom
/**
 * AreaMarkers.eventCardTargeting.test.tsx — the M2 map wiring (iteration 12; doc
 * `.../iteration12/02-architecture.md` §2.1, `07-implementation-seams.md` §2.1, `04-milestones.md`
 * §2.6's M2 row).
 *
 * `eventCardTargeting.test.tsx` (M1) already proves the one-function property at the pure-logic
 * layer: `eventCardAcceptsAreaClick` IS the presence check `eventCardCommandForAreaClick` wraps, so
 * a highlight hook and a click handler calling either can never disagree. This file proves the
 * OTHER half — that `AreaMarkers.tsx`'s live-mode mesh actually wires those two functions to the
 * ring color and to a real pointer gesture, without swallowing Setup's own click-to-focus interplay
 * (hazard H4/H-N1) and without disturbing the tray's selection on a miss.
 *
 * Mounted through plain `react-dom`, no `<Canvas>`/no real R3F reconciler — this repo's standing
 * idiom for scene components (`RetreatDestinationMarkers.test.tsx`, `BattleAreaMarker.test.tsx`).
 * `<mesh>`/`<meshBasicMaterial>` come out as lowercase custom elements with array/string props
 * serialized onto attributes (`position`, `color`), which is what the queries below key on. Every
 * press dispatches a REAL `pointerdown` before the `click` (05-testing.md §1's rule) — no
 * `.click()`-only gesture anywhere in this file.
 *
 * `../../live/liveGestures` is partially replaced via the `importOriginal` spread pattern — every
 * export stays real (the REAL `handleEventCardAreaClick` must pick the REAL command out of the REAL
 * `legal`); only `handleSetupAreaClick` becomes a spy, so a click the event-card branch consumes can
 * be PROVEN never to reach it (mirroring `RetreatDestinationMarkers.test.tsx`'s own device).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live/liveGestures')>()
  return { ...actual, handleSetupAreaClick: vi.fn(() => false) }
})

import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView } from 'sc-console/core'
import { planetId, cardId, type PlanetId } from '../../engine/types'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { handleSetupAreaClick } from '../../live/liveGestures'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { PLANET_DISC_RADIUS } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { areaSnappoints } from './areas'
import { AreaMarkers } from './AreaMarkers'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Refinery Bombardement — `DepleteAreas(1, false)`, the M2 acceptance criterion's own example. */
const BOMBARDEMENT = 9
const DEF: EventCardDefJson = {
  id: BOMBARDEMENT,
  printedName: 'Refinery Bombardement',
  effects: [{ kind: 'DepleteAreas', maxAreas: 1, optional: false }],
} as unknown as EventCardDefJson

// A REAL, non-identity engine↔ui pair (`planetIdMap.ts`'s own override table) — proves the
// `AreaResourceCardId`-is-matched-never-constructed seam actually translates, the same design
// choice `eventCardTargeting.test.tsx` makes for the same reason.
const ENGINE_PLANET = 'antiga_prime'
const UI_PLANET: PlanetId = planetId('antigaprime')

const areas = areaSnappoints(3, PLANET_DISC_RADIUS)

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

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

/** A `PlayEventCard` for `BOMBARDEMENT`, carrying one `DepleteAreasChoice` naming `areaIndex`. */
function play(areaIndex: number): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [BOMBARDEMENT],
    resolutions: [
      {
        key: BOMBARDEMENT,
        value: res({ '@kind': 'DepleteAreasChoice', areas: [{ planet: ENGINE_PLANET, areaIndex }] }),
      },
    ],
  })
}

/** Live at Regrouping Step 8, Refinery Bombardement in hand and selected, `legal` offering exactly
 *  areas 0 and 2 (area 1 is deliberately NOT offered — the non-target case). */
function goLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [cardId(uiEventCardId(BOMBARDEMENT))] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(BOMBARDEMENT)), trayHidden: false })
  setLiveSession({
    submit: async () => ({ ok: true, events: [] }),
    catalog: {
      eventCardDef: (id: number) => (id === BOMBARDEMENT ? DEF : undefined),
      eventCardName: () => 'Refinery Bombardement',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
}

const OFFERED_0 = play(0)
const OFFERED_2 = play(2)

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<AreaMarkers planetId={UI_PLANET} areas={areas} world={{ x: 0, z: 0 }} rotationY={0} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

function meshes(): Element[] {
  return [...container.querySelectorAll('mesh')]
}

/** Each area's own `<mesh>`, matched by its planet-local position (the same technique
 *  `RetreatDestinationMarkers.test.tsx` uses) — never by DOM order, which `AreaMarkers` does not
 *  document as area-index order. */
function meshForArea(areaIndex: number): Element {
  const target = areas[areaIndex]!.local
  const found = meshes().find((el) => {
    const [x, , z] = el.getAttribute('position')!.split(',').map(Number)
    return x === target.x && z === target.z
  })
  if (!found) throw new Error(`no mesh for area ${areaIndex}`)
  return found
}

function ringColor(el: Element): string | null {
  return el.querySelector('meshbasicmaterial')?.getAttribute('color') ?? null
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  setLiveSession(null)
  vi.mocked(handleSetupAreaClick).mockClear()
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  reset()
})

afterEach(() => {
  unmount()
  container.remove()
  reset()
})

describe('the one-function property: the ring highlight IS the click-acceptance set', () => {
  it('exactly the areas `legal` offers light up — not all three, not a fixture-matched guess', () => {
    goLive([OFFERED_0, OFFERED_2])
    mount()

    expect(ringColor(meshForArea(0))).toBe(DROP_HIGHLIGHT_COLOR)
    expect(ringColor(meshForArea(1))).toBe(SNAP_ANCHOR_COLOR)
    expect(ringColor(meshForArea(2))).toBe(DROP_HIGHLIGHT_COLOR)
  })

  it('withdrawing the offer (a re-seed) turns the ring dark again — never a stale highlight (H7)', () => {
    goLive([OFFERED_0])
    mount()
    expect(ringColor(meshForArea(0))).toBe(DROP_HIGHLIGHT_COLOR)

    act(() => {
      useLiveStore.getState().setLegal([], 2, 'p1')
    })

    expect(ringColor(meshForArea(0))).toBe(SNAP_ANCHOR_COLOR)
  })
})

describe('a click on a highlighted area submits that offered command, by `toBe` identity', () => {
  it('area 0: the exact `legal` element, never a lookalike', async () => {
    goLive([OFFERED_0, OFFERED_2])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = meshForArea(0)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(OFFERED_0)
  })

  it('area 2: the OTHER offered command, by identity — proves the click is matched, not just counted', async () => {
    goLive([OFFERED_0, OFFERED_2])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = meshForArea(2)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(OFFERED_2)
  })
})

describe('a click on a NON-target area submits nothing and does not clear the selection', () => {
  it('area 1 (not offered): no submit, selection survives', async () => {
    goLive([OFFERED_0, OFFERED_2])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount()

    const mesh = meshForArea(1)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
    // The second half that matters (05-testing.md's own emphasis): a miss must not clear the
    // tray's selection out from under the player.
    expect(useEventCardPlayStore.getState().selectedCardId).toBe(cardId(uiEventCardId(BOMBARDEMENT)))
  })
})

describe('hazard H4/H-N1 — this click must not also place an order or arm click-to-focus', () => {
  it('onClick stops propagation on a target area', () => {
    goLive([OFFERED_0])
    mount()
    const mesh = meshForArea(0)

    const ev = new MouseEvent('click', { bubbles: true })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => mesh.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it('onPointerDown ALSO stops propagation on a target area', () => {
    goLive([OFFERED_0])
    mount()
    const mesh = meshForArea(0)

    const ev = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    const stopSpy = vi.spyOn(ev, 'stopPropagation')
    act(() => mesh.dispatchEvent(ev))

    expect(stopSpy).toHaveBeenCalled()
  })

  it("Setup's own handler never fires for a click the event-card branch consumed", () => {
    goLive([OFFERED_0])
    mount()
    const mesh = meshForArea(0)

    act(() => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(handleSetupAreaClick).not.toHaveBeenCalled()
  })
})

describe('mock mode: byte-identical — zero event-card affordance anywhere', () => {
  it('no highlight even though the (mock-mode-inert) fixture would otherwise offer one', () => {
    goLive([OFFERED_0])
    useConsoleStore.setState({ activeSeat: null }) // mock mode: no live seat
    mount()

    expect(ringColor(meshForArea(0))).toBe(SNAP_ANCHOR_COLOR)
  })

  it('a click in mock mode submits nothing through the event-card path', async () => {
    goLive([OFFERED_0])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    useConsoleStore.setState({ activeSeat: null })
    mount()

    const mesh = meshForArea(0)
    await act(async () => {
      mesh.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      mesh.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
    })

    expect(submit).not.toHaveBeenCalled()
  })
})

// ── fixtures used only below this line ──────────────────────────────────────────────────────────

function recordingSession(result: { ok: true; events: never[] } = { ok: true, events: [] }) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  const catalog = {
    eventCardDef: (id: number) => (id === BOMBARDEMENT ? DEF : undefined),
    eventCardName: () => 'Refinery Bombardement',
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
  return { session: { submit, catalog } as never, submit }
}
