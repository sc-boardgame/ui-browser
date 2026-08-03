// @vitest-environment jsdom
/**
 * CombatRetreatPrompt.test.tsx — milestone **R.1**, the Step-9 retreat handoff
 * (`docs/agents/tasks/iteration10/02-milestones.md` §F.3's R.1 row, whose acceptance line this file
 * CORRECTS along with the milestone itself — see `CombatRetreatPrompt.tsx`'s header).
 *
 * What this file proves, and how:
 *
 *  - **A retreat can be reached and submitted from inside the open viewport, driven end to end
 *    through real DOM** — the prompt's button, then the SHIPPED `live/hud/RetreatPicker.tsx`
 *    mounted alongside it, then its Confirm. Nothing is called directly that a player could not
 *    click. This is the acceptance line that was impossible before this milestone: the viewport
 *    occludes the map, and the map drag was the only retreat gesture in the app.
 *  - **The command that reaches the wire is SELECTED from `legal`** — `toBe`, referential identity,
 *    against the exact object the seeded legal set holds. Never `toEqual`, which a constructed
 *    lookalike would pass.
 *  - **The reuse is real, not claimed.** `RetreatPicker` is imported and rendered here, and it is
 *    what the Confirm click goes through. If a future change hand-rolled a checkbox list inside the
 *    viewport, this file would still pass — so the test that actually pins H4 is the one asserting
 *    the prompt hands its command to `retreatPickerStore`, plus the source-text check at the bottom
 *    that this component contains no unit list of its own.
 *  - **A spectator gets no affordance at all** — not a disabled one.
 *  - **The gate is `legal`, never a derived side.** Asserted with a frame whose `pending` names the
 *    OTHER side and whose step is not `RESOLVE_RETREATS`: the offer follows `legal` in both
 *    directions, because `legalRetreats` only ever offers a `Retreat` to the seat that owes one.
 *  - **The store is read-only in live mode** — referential identity of `combatStore` across the
 *    whole flow.
 *
 * The terminal-latch interaction is asserted in `CombatViewport.test.tsx`, where the latch lives.
 *
 * ## ⚠⚠⚠ CORRECTION (this task) — the middle of the flow is now the MAP, not a chooser
 *
 * The maintainer's verdict on R.1 as shipped: *"'Choose where to retreat' should open the map
 * instead of selectable buttons."* So the end-to-end below no longer goes
 * `button → CommandChooser row → picker`; it goes `button → a highlighted AREA ON THE BOARD →
 * picker`. Everything the original header claims is preserved and re-asserted, in particular the
 * two that matter most:
 *
 *  - **Nothing is called that a player could not click.** The board half is driven by mounting the
 *    real `scene/map/RetreatDestinationMarkers` alongside the prompt and dispatching a click on the
 *    decal it renders — not by calling `submitRetreatDestination` directly.
 *  - **The command that reaches the wire is SELECTED from `legal`** — `toBe`, against the exact
 *    object the seeded legal set holds.
 *
 * The `CommandChooser` step is not deleted from the flow, only from the ordinary path: it still
 * runs when one area is reachable BOTH directly and across a route (a real ambiguity), which is
 * `liveGestures`' `submitRetreatDestination` contract and is asserted below.
 *
 * `CombatRetreatPickBar` — the "click a highlighted area / Cancel" bar that stands in for the
 * prompt while the board is open — is this file's second subject, and CANCEL is the acceptance line
 * it exists for: back to the viewport, with nothing submitted.
 *
 * ## ⚠⚠⚠ SECOND CORRECTION (this task) — the picker hop is no longer unconditional
 *
 * The maintainer's verdict on THIS flow: *"clicking that area should be enough — the units should
 * automatically be moved to that area then."* `R_BOTH_AREA1` below is the unambiguous fixture (a
 * `BTL-BG-290` full mandatory retreat — every combination the same, because there is only one) and
 * proves the click alone reaches `submit`, `toBe`-selected from `legal`, with neither `RetreatPicker`
 * nor `CommandChooser` ever touched. `ALL_RETREATS`'s existing ambiguous fixture (two one-marine
 * combinations sharing a destination — `BTL-BG-260`'s excess-only retreat) still reaches the picker,
 * proving the escape hatch: a full-set candidate does not always exist, and this task does not
 * invent one where it doesn't. See `liveGestures.submitRetreatClick`'s own header for the derivation.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult, UnitId } from 'sc-console/core'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { useChooserStore } from '../../live/hud/chooserStore'
import { useRetreatPickerStore } from '../../live/hud/retreatPickerStore'
// ⭐ THE SHIPPED PICKER, rendered as-is. This milestone does not own, edit or wrap it (H4); it
// mounts it exactly as `LiveHud` does and clicks its real Confirm button.
import { RetreatPicker } from '../../live/hud/RetreatPicker'
// [This task] The board half of the flow, mounted for real so the destination click below is a
// click a player could actually make. Rendered with no `<Canvas>` — R3F intrinsics come out as
// lowercase custom elements in jsdom, this repo's standing scene-test idiom.
import { RetreatDestinationMarkers } from '../../scene/map/RetreatDestinationMarkers'
import { areaSnappoints } from '../../scene/map/areas'
import { PLANET_DISC_RADIUS } from '../../scene/constants'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { planetId } from '../../engine/types'
import { endRetreatDestinationPick, retreatDestinationPickActive } from '../../live/liveGestures'
import { CombatRetreatPrompt, CombatRetreatPickBar } from './CombatRetreatPrompt'
import type { CombatState } from './combatTypes'

const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const MARINE_0: UnitId = { owner: 'p-defender', type: 'terran_marine', index: 0 }
const MARINE_1: UnitId = { owner: 'p-defender', type: 'terran_marine', index: 1 }

const retreat = (units: UnitId[], route: number | null, destAreaIndex: number): Command =>
  wireCmd({
    '@type': 'Retreat',
    player: 'p-defender',
    order: { owner: 'p-attacker', type: 'MOBILIZE', special: false, index: 0 },
    units,
    route,
    destAreaIndex,
  })

// The cross product `LegalCommandGenerator.legalRetreats` really emits: every unit combination ×
// every destination. Two unit sets over two destinations.
const R_M0_AREA1 = retreat([MARINE_0], null, 1)
const R_M1_AREA1 = retreat([MARINE_1], null, 1)
const R_M0_AREA3 = retreat([MARINE_0], null, 3)
const R_M1_AREA3 = retreat([MARINE_1], null, 3)
const ALL_RETREATS = [R_M0_AREA1, R_M1_AREA1, R_M0_AREA3, R_M1_AREA3]

// This task's own fixture: a `BTL-BG-290` full mandatory retreat — BOTH of the defender's units
// must go, so `combinations(ownUnits, requiredCount)` has exactly one member and area 1 is
// reachable no other way. `battle()`'s own `requiredCount: 2` matches this pair.
const R_BOTH_AREA1 = retreat([MARINE_0, MARINE_1], null, 1)

/**
 * A wire view the SHIPPED picker can read: `retreatUnitChoices` (`sc-console/core`'s
 * `setEditors.ts:72-84`) finds the `BattleFrame` and lists `state.units` whose owner is the viewer
 * and whose planet/areaIndex match the contested area. `pending` deliberately names the ATTACKER
 * and the step is deliberately not `RESOLVE_RETREATS` — nothing in this milestone reads either, and
 * a test that seeded them "correctly" would hide a side derivation rather than catch one.
 */
function battleWire(): WirePlayerView {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'RESOLVE_SKIRMISHES',
    awaiting: null,
    order: { owner: 'p-attacker', type: 'MOBILIZE', special: false, index: 0 },
    planet: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    skirmishes: [],
    pending: { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 99 },
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  const unit = (id: UnitId) => ({
    key: id,
    value: { id, planet: 'tarsonis', areaIndex: 0 },
  })
  return {
    player: 'p-defender',
    state: {
      flow: { stack: [frame] },
      routes: [],
      units: [unit(MARINE_0), unit(MARINE_1)],
    },
  } as unknown as WirePlayerView
}

function player(id: string, name: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
  }
}

/** Viewer is the DEFENDER — the seat `ATTACKER_WINS_BY_DEFENDER_ASSIST` makes retreat, and the seat
 *  a `canAct`-based gate would have hidden this affordance from. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    step: 'RESOLVE_RETREATS',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [],
    resolvedRows: [],
    pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 2 },
    ...overrides,
  } as CombatState
}

let container: HTMLDivElement
let root: Root | null = null

function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}

function recordingSession(result: SubmitResult = { ok: true, events: [] } as SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

/** Live mode on, with `legal` and a wire view seeded — every input this flow reads. */
function goLive(legal: Command[]): ReturnType<typeof recordingSession> {
  const rec = recordingSession()
  useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, notices: [] })
  useLiveStore.getState().setProjection(battleWire(), projectionIndex())
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession(rec.session)
  return rec
}

function goMock(): void {
  endRetreatDestinationPick()
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useChooserStore.getState().close()
  useRetreatPickerStore.getState().close()
  setLiveSession(null)
}

/** The battle's own planet, ui spelling — what `battlePresence` resolves `frame.planet` to, and
 *  therefore the planet whose areas can be same-planet retreat destinations. */
const BATTLE_PLANET = planetId('tarsonis')
const AREAS = areaSnappoints(4, PLANET_DISC_RADIUS)

/** A real-shaped `ProjectionIndex`. `matchRetreatDrop` needs one (it resolves a cross-route
 *  destination through `routeTouchesPlanet`), and `liveGestures` refuses to answer without it —
 *  the same `if (!legal || !index) return` guard every other matcher call site in that file uses. */
function projectionIndex(): ProjectionIndex {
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

function promptButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-retreat__btn')
}

/** The board decals `RetreatDestinationMarkers` renders — one per offered destination area. */
function destinationDecals(): Element[] {
  return [...container.querySelectorAll('mesh')]
}

/** The decal standing over area `index`, found by its planet-local centroid. */
function decalForArea(index: number): Element | undefined {
  const area = AREAS[index]!
  return destinationDecals().find((el) => {
    const [x, , z] = el.getAttribute('position')!.split(',').map(Number)
    return x === area.local.x && z === area.local.z
  })
}

function pickBarCancel(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-retreat-pick__cancel')
}

/** The whole player-facing surface of this flow: the in-viewport prompt, the bar that replaces it
 *  while the board is open, the board itself, and the SHIPPED picker. Nothing else is needed, and
 *  nothing here is a stand-in. */
function flow(): ReactElement {
  return (
    <>
      <CombatRetreatPrompt />
      <CombatRetreatPickBar />
      <RetreatDestinationMarkers planetId={BATTLE_PLANET} areas={AREAS} />
      <RetreatPicker />
    </>
  )
}

function chooserRows(): HTMLButtonElement[] {
  return [...container.querySelectorAll('.live-chooser__row')] as HTMLButtonElement[]
}

function pickerRows(): HTMLInputElement[] {
  return [...container.querySelectorAll('.live-retreat__row input')] as HTMLInputElement[]
}

function pickerConfirm(): HTMLButtonElement | null {
  return container.querySelector('.live-retreat__btn--primary')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [player('p-attacker', 'Tassadar'), player('p-defender', 'Arcturus')],
  }))
  goMock()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  goMock()
})

describe('R.1 — the retreat is answerable WITHOUT leaving the viewport', () => {
  it('renders a prompt naming the server’s own required count', () => {
    goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    expect(promptButton()).not.toBeNull()
    expect(container.querySelector('.hud-combat-retreat__title')?.textContent).toBe(
      'You must retreat 2 units out of the contested area.',
    )
  })

  it('END TO END: click the prompt → click an AREA ON THE BOARD → confirm in the SHIPPED picker → the wire', async () => {
    // The whole acceptance line, with nothing called that a player could not click.
    const { submit } = goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    const beforeStore = useCombatStore.getState()
    mount(flow())

    // 1. Before the button, the board shows nothing — a legal `Retreat` is not by itself a reason
    //    to light up the map.
    expect(destinationDecals()).toHaveLength(0)

    // 2. The prompt's button OPENS THE BOARD (the maintainer's ask): the viewport hides itself
    //    (`CombatViewport`'s job, asserted there) and the offered areas light up here. Four legal
    //    `Retreat`s — 2 unit sets × 2 destinations — collapse to TWO clickable areas.
    act(() => promptButton()?.click())
    expect(retreatDestinationPickActive()).toBe(true)
    expect(destinationDecals()).toHaveLength(2)
    expect(decalForArea(1)).toBeDefined()
    expect(decalForArea(3)).toBeDefined()
    // No chooser anywhere — the destination is not a list any more.
    expect(useChooserStore.getState().request).toBe(null)
    expect(chooserRows()).toHaveLength(0)
    // The prompt has stepped aside for the pick bar, which carries Cancel.
    expect(pickBarCancel()).not.toBeNull()

    // 3. Clicking area 3 on the board hands the SERVER'S OWN command to the shipped picker, and
    //    ends the pick so the viewport comes back.
    act(() => decalForArea(3)!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(submit).not.toHaveBeenCalled() // nothing sent yet — the units are still unchosen
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA3)
    expect(retreatDestinationPickActive()).toBe(false)
    expect(destinationDecals()).toHaveLength(0)

    // 4. The picker is now on screen, listing this seat's units in the contested area.
    expect(pickerRows()).toHaveLength(2)
    // The server's canonical preselection (`cmd.units`) is what is ticked.
    expect(pickerRows().map((i) => i.checked)).toEqual([true, false])

    // 5. Tick the second unit too — a real player choice the map drag also offers — and Confirm.
    act(() => pickerRows()[1]!.click())
    await act(async () => {
      pickerConfirm()?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as {
      '@type': string
      order: unknown
      route: unknown
      destAreaIndex: number
      units: UnitId[]
    }
    // Every field except `units` is the server's own, carried through verbatim — `withRetreatUnits`
    // substitutes exactly one field of the object that was in `legal`.
    expect(sent['@type']).toBe('Retreat')
    expect(sent.order).toBe((R_M0_AREA3 as unknown as { order: unknown }).order)
    expect(sent.route).toBe(null)
    expect(sent.destAreaIndex).toBe(3)
    expect(sent.units).toHaveLength(2)
    // Read-only in live mode — the reseed is the only writer (README E2).
    expect(useCombatStore.getState()).toBe(beforeStore)
  })

  it('one destination ⇒ one area lights up, and its click is the exact `legal` object (`toBe`)', () => {
    goLive([R_M0_AREA1, R_M1_AREA1]) // two unit sets, ONE destination
    useCombatStore.setState(battle())
    mount(flow())
    act(() => promptButton()?.click())

    expect(destinationDecals()).toHaveLength(1)
    act(() => decalForArea(1)!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    // No chooser at all, and the pending command is referentially the first `legal` entry.
    expect(useChooserStore.getState().request).toBe(null)
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA1)
  })

  it('this task — an UNAMBIGUOUS destination reaches the wire on the click alone: no chooser, no picker', async () => {
    // The maintainer's ask, taken literally: clicking the area is enough on its own when the
    // destination already names every retreating unit (`BTL-BG-290`'s full mandatory retreat).
    const { submit } = goLive([R_BOTH_AREA1])
    useCombatStore.setState(battle())
    const beforeStore = useCombatStore.getState()
    mount(flow())

    act(() => promptButton()?.click())
    expect(destinationDecals()).toHaveLength(1)

    await act(async () => {
      decalForArea(1)!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
    })

    // Selected from `legal` by identity, never constructed.
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(R_BOTH_AREA1)
    // Neither shared surface was ever reached.
    expect(useChooserStore.getState().request).toBe(null)
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(pickerRows()).toHaveLength(0)
    expect(chooserRows()).toHaveLength(0)
    // The pick still ends and the viewport is still owed its return.
    expect(retreatDestinationPickActive()).toBe(false)
    expect(destinationDecals()).toHaveLength(0)
    // Read-only in live mode still holds.
    expect(useCombatStore.getState()).toBe(beforeStore)
  })

  it('the CHOOSER still runs for a genuinely ambiguous area — reachable directly AND across a route', () => {
    // The one case a single click cannot disambiguate: the same area of the same planet is offered
    // both as a same-planet retreat and across a route. `submitRetreatDestination` routes it
    // through the shared `submitCombatCandidates`, so the shipped `CommandChooser` answers it —
    // exactly as the drag path has always done. The chooser was never deleted, only demoted out of
    // the ordinary path.
    const viaRoute = retreat([MARINE_0], 7, 1)
    goLive([R_M0_AREA1, viaRoute])
    useCombatStore.setState(battle())
    // `routeTouchesPlanet` resolves route 7 to a ui route touching the battle's own planet.
    useLiveStore.setState((s) => ({
      ...s,
      index: { ...s.index!, uiRouteByRouteId: new Map([[7, 'r-tarsonis-antigaprime']]) },
    }))
    mount(flow())
    act(() => promptButton()?.click())

    expect(destinationDecals()).toHaveLength(1)
    act(() => decalForArea(1)!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    // Two candidates for one area ⇒ the shared chooser, holding both of `legal`'s own objects.
    expect(useChooserStore.getState().request?.candidates).toEqual([R_M0_AREA1, viaRoute])
    expect(useRetreatPickerStore.getState().pending).toBe(null)
  })
})

describe('this task — CANCEL: back to the viewport with nothing submitted', () => {
  it('the pick bar’s Cancel ends the pick, sends nothing, and never opens the picker', () => {
    const { submit } = goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    const beforeStore = useCombatStore.getState()
    mount(flow())

    act(() => promptButton()?.click())
    expect(retreatDestinationPickActive()).toBe(true)
    expect(destinationDecals()).toHaveLength(2)

    act(() => pickBarCancel()!.click())

    // The pick is over, the board is dark again, and the prompt is back for a second attempt.
    expect(retreatDestinationPickActive()).toBe(false)
    expect(destinationDecals()).toHaveLength(0)
    expect(pickBarCancel()).toBeNull()
    expect(promptButton()).not.toBeNull()
    // Nothing was sent, nothing was chosen, nothing was written.
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(useChooserStore.getState().request).toBe(null)
    expect(useCombatStore.getState()).toBe(beforeStore)
  })

  it('Escape cancels the pick too — the bar owns the key while the board is open', () => {
    const { submit } = goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    mount(flow())
    act(() => promptButton()?.click())

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    expect(retreatDestinationPickActive()).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    expect(promptButton()).not.toBeNull()
  })

  it('cancelling and picking again works — the arm is not one-shot', () => {
    goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    mount(flow())

    act(() => promptButton()?.click())
    act(() => pickBarCancel()!.click())
    act(() => promptButton()?.click())

    expect(retreatDestinationPickActive()).toBe(true)
    expect(destinationDecals()).toHaveLength(2)
  })
})

describe('R.1 — the gate is `legal` and `isSpectator`, never `canAct` and never `pending.side`', () => {
  it('a spectator gets NO affordance — not a disabled one, and no lit-up board either', () => {
    goLive(ALL_RETREATS)
    // Neither attacker nor defender: `isSpectator` is `viewerBattleSide(s) === null`.
    useCombatStore.setState(battle({ viewer: 'p-observer' }))
    mount(flow())
    // The whole surface — prompt, pick bar, board decals — is empty. There is no button to arm a
    // pick with, and arming is the ONLY thing that ever lights up an area, which is why the map
    // component needs no `isSpectator` gate of its own (its own header says so).
    expect(container.innerHTML).toBe('')
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('renders nothing when the server offers this seat no Retreat, whatever `pending` says', () => {
    // `pending` names a Retreat with a required count throughout `battle()`, and the seeded frame's
    // own `pending` names the ATTACKER. The offer follows `legal` alone.
    goLive([])
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('renders the affordance for the DEFENDER — the seat that owes the retreat', () => {
    // Before the fix, `actingBattleSide` returned `null` at `RESOLVE_RETREATS`, causing `canAct` to
    // refuse both seats: a false trap. Now `actingBattleSide` returns `pending.side` ('DEFENDER'),
    // so `canAct(s, 'viewer')` correctly permits the retreating seat. The component still gates on
    // `isSpectator` by design — to follow `legal` as the source of truth rather than deriving seats.
    goLive(ALL_RETREATS)
    useCombatStore.setState(battle({ viewer: 'p-defender' }))
    mount(<CombatRetreatPrompt />)
    expect(promptButton()).not.toBeNull()
  })

  it('renders the affordance with no `pending` on the state at all, dropping the count', () => {
    // `BOTH_SURVIVE`/`ATTACKER_WINS` make the ATTACKER retreat; the count is a rules quantity and
    // is never re-derived here. Absent ⇒ the sentence drops the number rather than guessing one.
    goLive(ALL_RETREATS)
    useCombatStore.setState(battle({ pending: null }))
    mount(<CombatRetreatPrompt />)
    expect(promptButton()).not.toBeNull()
    expect(container.querySelector('.hud-combat-retreat__title')?.textContent).toBe(
      'You must retreat units out of the contested area.',
    )
  })

  it('renders nothing in mock mode — a live-only branch, never a replacement', () => {
    goMock()
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('a stale click after the offer has gone produces an honest toast, never a silent no-op', async () => {
    goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    // The reseed that ended the battle lands between render and click — a real race, because
    // `decideRetreat` concludes the battle in the same call.
    useLiveStore.getState().setLegal([], 2, 'p-defender')
    await act(async () => {
      promptButton()?.click()
      await Promise.resolve()
    })
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useRetreatPickerStore.getState().pending).toBe(null)
  })
})

describe('R.1 — H4: the picker is reused, not reimplemented, and this bar floats', () => {
  const source = readFileSync(resolve(__dirname, 'CombatRetreatPrompt.tsx'), 'utf8')
  const css = readFileSync(resolve(__dirname, 'CombatRetreatPrompt.css'), 'utf8')

  it('this component composes no unit list of its own — no input, no unit iteration', () => {
    // The crude but effective form of H4: a hand-rolled equivalent of `RetreatPicker`'s checkbox
    // list is what the hazard forbids, and it cannot exist without one of these. Matched against
    // CODE, not prose — the file's header discusses the picker at length by design.
    expect(source).not.toContain('<input')
    expect(source).not.toContain('type="checkbox"')
    expect(source).not.toMatch(/\.map\(/) // no list rendering of any kind
    expect(source).not.toMatch(/\bretreatUnitChoices\(/)
    expect(source).not.toMatch(/\bwithRetreatUnits\(/)
  })

  it('and it never names `sc-console/core` — the destination labels are the chooser’s job', () => {
    expect(source).not.toContain('sc-console/core')
  })

  it('takes NO band flow space — H7, `combatSceneLayout.ts` is frozen', () => {
    expect(css).toContain('position: absolute')
    // Reads the frozen band variable rather than re-declaring a height.
    expect(css).toContain('var(--combat-header-h)')
    expect(css).not.toMatch(/^\s*flex:/m)
  })
})
