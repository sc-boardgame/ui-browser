// @vitest-environment jsdom
/**
 * eventCardComposeClick.test.tsx — the M4b join, end to end (iteration 12, defect fix).
 *
 * M2 shipped `handleEventCardAreaClick` calling `submitEventCardOption` on the FIRST matching
 * click. M4 then gave Refinery Sabotage/Materials Shortage a non-null `compose`, and the two
 * contradicted: a composing card's board click either submitted a premature partial answer or (once
 * this fix's `activeEventCardTargets().compose` check was added) had to accumulate instead. This
 * file is the one test that exercises the REAL path end to end — a real `<AreaMarkers>` mesh
 * receiving a real `pointerdown`+`click` (hazard H1, no `.click()`-only gesture anywhere here).
 * `EventCardOptionsRow.compose.test.tsx` (M4's own test) already covers the Confirm row in
 * isolation by writing `picked` directly via `eventCardComposeStore.toggle` — explicitly standing in
 * for the map's own click handler, "owned by M2/out of this milestone's scope" by its own header.
 * This file is that missing half: the map click handler THIS milestone (M4b) rewrote, wired to the
 * same Confirm row, both mounted for real.
 *
 * Everything below reuses `AreaMarkers.eventCardTargeting.test.tsx`'s (M2) own scene-mounting
 * technique and `EventCardOptionsRow.compose.test.tsx`'s (M4) own hud-mounting technique — no new
 * mounting idiom is invented here.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, EventCardResolution, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { planetId, cardId, type PlanetId } from '../engine/types'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import { uiEventCardId } from './projection/projectCatalog'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import { LABEL_CONFIRM_COMPOSE } from './eventCardPlay'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { PLANET_DISC_RADIUS } from '../scene/constants'
import { areaSnappoints } from '../scene/map/areas'
import { AreaMarkers } from '../scene/map/AreaMarkers'
import { PopLayerProvider } from '../hud/common/PopLayer'
import { EventCardTray } from '../hud/event/EventCardTray'
import { CommandsArea } from './hud/CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

/** Refinery Sabotage — `DepleteAreas(maxAreas: 2, optional: true)`, M4's own composing design. */
const SABOTAGE = 22
const UI_SABOTAGE = cardId(uiEventCardId(SABOTAGE))
const SABOTAGE_DEF = {
  id: SABOTAGE,
  printedName: 'Refinery Sabotage',
  effects: [{ kind: 'DepleteAreas', maxAreas: 2, optional: true }],
} as unknown as EventCardDefJson

/** Refinery Bombardement — `DepleteAreas(maxAreas: 1, optional: false)`, the SHIPPED single-click
 *  target `compose: null` never touches — this milestone's anti-regression control. */
const BOMBARDEMENT = 9
const UI_BOMBARDEMENT = cardId(uiEventCardId(BOMBARDEMENT))
const BOMBARDEMENT_DEF = {
  id: BOMBARDEMENT,
  printedName: 'Refinery Bombardement',
  effects: [{ kind: 'DepleteAreas', maxAreas: 1, optional: false }],
} as unknown as EventCardDefJson

/** `torus` is one of `planetIdMap.ts`'s seven identity-spelled planets — engine and ui ids match,
 *  chosen (like the M2 test's `antiga_prime`) so the fixture proves nothing by accident, but here
 *  it's chosen for legibility since the translation itself is already M1/M2's own pinned property. */
const ENGINE_PLANET = 'torus'
const UI_PLANET: PlanetId = planetId('torus')

const areas = areaSnappoints(3, PLANET_DISC_RADIUS)

const depleteAreasChoice = (areaList: { planet: string; areaIndex: number }[]) =>
  res({ '@kind': 'DepleteAreasChoice', areas: areaList })

const AREA0 = { planet: ENGINE_PLANET, areaIndex: 0 }
const AREA1 = { planet: ENGINE_PLANET, areaIndex: 1 }
const AREA2 = { planet: ENGINE_PLANET, areaIndex: 2 }

function playSabotage(resolution: EventCardResolution): Command {
  return cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [SABOTAGE], resolutions: [{ key: SABOTAGE, value: resolution }] })
}

function playBombardement(resolution: EventCardResolution): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [BOMBARDEMENT],
    resolutions: [{ key: BOMBARDEMENT, value: resolution }],
  })
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
      eventCards: [],
      // `resolutionModelsFor`'s `DepleteAreas` case reads `ctx.view.state.planets` through
      // `resourceAreaLabel` once `ctx.view` is present at all — `EventCardOptionsRow.compose
      // .test.tsx` hits this exact seam, so this fixture supplies the same real (if empty) array.
      planets: [],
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

function catalog() {
  return {
    units: {},
    cards: { [UI_SABOTAGE]: { id: UI_SABOTAGE, name: 'Refinery Sabotage' }, [UI_BOMBARDEMENT]: { id: UI_BOMBARDEMENT, name: 'Refinery Bombardement' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

let container: HTMLDivElement
let root: Root | null = null
let submit: ReturnType<typeof vi.fn>

/** Live at Regrouping Step 8, `card` selected, `legal` seeded — the map AND the hud row both
 *  mounted, so a click on one and a press on the other share the SAME live state. */
function goLive(card: number, def: EventCardDefJson, legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  const ui = cardId(uiEventCardId(card))
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [ui] }, catalog: catalog() }))
  useEventCardPlayStore.setState({ selectedCardId: ui, trayHidden: false })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as unknown as SubmitResult)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === card ? def : undefined),
      eventCardName: () => def.printedName,
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <>
        <AreaMarkers planetId={UI_PLANET} areas={areas} world={{ x: 0, z: 0 }} rotationY={0} />
        <PopLayerProvider>
          <EventCardTray />
          <CommandsArea />
        </PopLayerProvider>
      </>,
    )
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

/** Each area's own `<mesh>`, matched by its planet-local position — the same technique
 *  `AreaMarkers.eventCardTargeting.test.tsx` uses, never DOM order. */
function meshForArea(areaIndex: number): Element {
  const target = areas[areaIndex]!.local
  const found = meshes().find((el) => {
    const [x, , z] = el.getAttribute('position')!.split(',').map(Number)
    return x === target.x && z === target.z
  })
  if (!found) throw new Error(`no mesh for area ${areaIndex}`)
  return found
}

/** A real press: `pointerdown` THEN `click` — hazard H1's own rule, never `.click()` alone. */
function press(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  })
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

function confirmRow(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')].find((b) =>
    (b.textContent ?? '').startsWith(LABEL_CONFIRM_COMPOSE),
  )
}

function reset(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  setLiveSession(null)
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

describe('Refinery Sabotage (composing): the real map click accumulates, never submits', () => {
  it('clicking two areas fills `picked` with both and submits NOTHING', async () => {
    const area0 = playSabotage(depleteAreasChoice([AREA0]))
    const area1 = playSabotage(depleteAreasChoice([AREA1]))
    const empty = playSabotage(depleteAreasChoice([]))
    goLive(SABOTAGE, SABOTAGE_DEF, [area0, area1, empty])
    mount()

    press(meshForArea(0))
    press(meshForArea(1))
    await act(async () => Promise.resolve())

    const picked = useEventCardComposeStore.getState().picked
    expect(picked).toEqual([
      { kind: 'area', planet: ENGINE_PLANET, areaIndex: 0 },
      { kind: 'area', planet: ENGINE_PLANET, areaIndex: 1 },
    ])
    expect(submit).not.toHaveBeenCalled()
  })

  it('pressing Confirm then submits ONCE, every field but `resolutions` `toBe`-identical to the carrier', async () => {
    const area0 = playSabotage(depleteAreasChoice([AREA0]))
    const area1 = playSabotage(depleteAreasChoice([AREA1]))
    const empty = playSabotage(depleteAreasChoice([]))
    goLive(SABOTAGE, SABOTAGE_DEF, [area0, area1, empty])
    mount()

    press(meshForArea(0))
    press(meshForArea(1))
    await act(async () => Promise.resolve())

    const confirm = confirmRow()!
    expect(confirm.disabled).toBe(false)
    press(confirm)
    await act(async () => Promise.resolve())

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as Command & {
      player: string
      cards: unknown
      resolutions: { key: number; value: EventCardResolution }[]
    }
    // The carrier `composePlanFor` built `confirm` over is `targetPlan`'s first target's command —
    // here, `area0` (`07-implementation-seams.md` §3 step 5: any offered element for this card is
    // equally valid since every field but `resolutions` is identical across them unbatched).
    const carrier = area0 as unknown as { '@type': string; player: string; cards: unknown }
    expect(sent['@type']).toBe(carrier['@type'])
    expect(sent.player).toBe(carrier.player)
    expect(sent.cards).toBe(carrier.cards)
    const value = sent.resolutions.find((e) => e.key === SABOTAGE)!.value as unknown as { areas: unknown[] }
    // `toBe`, not `toEqual`: the SAME `AreaResourceCardId` objects the offered candidates already
    // carried (§2.1 — matched, never constructed), not a pair invented from the picked scalars.
    expect(value.areas[0]).toBe(AREA0)
    expect(value.areas[1]).toBe(AREA1)
  })

  it('clicking an already-picked area UN-PICKS it — a misclick is recoverable', async () => {
    const area0 = playSabotage(depleteAreasChoice([AREA0]))
    const area1 = playSabotage(depleteAreasChoice([AREA1]))
    goLive(SABOTAGE, SABOTAGE_DEF, [area0, area1])
    mount()

    press(meshForArea(0))
    await act(async () => Promise.resolve())
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)

    press(meshForArea(0))
    await act(async () => Promise.resolve())
    expect(useEventCardComposeStore.getState().picked).toEqual([])
    expect(submit).not.toHaveBeenCalled()
  })

  it('picking beyond `compose.max` is refused — the third click adds nothing', async () => {
    const area0 = playSabotage(depleteAreasChoice([AREA0]))
    const area1 = playSabotage(depleteAreasChoice([AREA1]))
    const area2 = playSabotage(depleteAreasChoice([AREA2]))
    goLive(SABOTAGE, SABOTAGE_DEF, [area0, area1, area2])
    mount()

    press(meshForArea(0))
    press(meshForArea(1))
    await act(async () => Promise.resolve())
    expect(useEventCardComposeStore.getState().picked).toHaveLength(2)

    // Area 2 is a REAL offered target (it would highlight) — but accepting it would exceed
    // `compose.max` (2), so the click is consumed (never falls through to Setup) and refused.
    press(meshForArea(2))
    await act(async () => Promise.resolve())
    expect(useEventCardComposeStore.getState().picked).toEqual([
      { kind: 'area', planet: ENGINE_PLANET, areaIndex: 0 },
      { kind: 'area', planet: ENGINE_PLANET, areaIndex: 1 },
    ])
    expect(submit).not.toHaveBeenCalled()
  })

  it('a selection change clears `picked` (hazard H7) — the map click path leaves no stale pick behind', async () => {
    const area0 = playSabotage(depleteAreasChoice([AREA0]))
    goLive(SABOTAGE, SABOTAGE_DEF, [area0])
    mount()

    press(meshForArea(0))
    await act(async () => Promise.resolve())
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)

    act(() => {
      useEventCardPlayStore.setState({ selectedCardId: null })
    })
    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })
})

describe('Refinery Bombardement (single-click, `compose: null`): completely unchanged', () => {
  it('one real click submits immediately — the anti-regression control for M2/M3', async () => {
    const offered = playBombardement(depleteAreasChoice([AREA0]))
    goLive(BOMBARDEMENT, BOMBARDEMENT_DEF, [offered])
    mount()

    press(meshForArea(0))
    await act(async () => Promise.resolve())

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    // Never touches the compose store — a single-click target has no session at all.
    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })
})
