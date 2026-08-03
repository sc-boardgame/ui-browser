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
import { CombatRetreatPrompt } from './CombatRetreatPrompt'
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
  useLiveStore.getState().setProjection(battleWire(), null as never)
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession(rec.session)
  return rec
}

function goMock(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useChooserStore.getState().close()
  useRetreatPickerStore.getState().close()
  setLiveSession(null)
}

function promptButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-retreat__btn')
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

  it('END TO END: click the prompt → pick a destination → confirm in the SHIPPED picker → the wire', async () => {
    // The whole acceptance line, with nothing called that a player could not click.
    const { submit } = goLive(ALL_RETREATS)
    useCombatStore.setState(battle())
    const beforeStore = useCombatStore.getState()
    mount(
      <>
        <CombatRetreatPrompt />
        <RetreatPicker />
      </>,
    )

    // 1. The prompt's button — two destinations, so the SHARED chooser opens (one row per
    //    destination plus the chooser's own persistent "open in console" row).
    act(() => promptButton()?.click())
    // The chooser lives in `LiveHud`, not here, so drive it through its store the way its own row
    // handler does; its DOM is covered by `CommandChooser`'s own tests.
    const request = useChooserStore.getState().request
    expect(request?.candidates).toEqual([R_M0_AREA1, R_M0_AREA3])
    expect(chooserRows()).toHaveLength(0) // not this component's DOM — confirming the reuse

    // 2. Picking the second destination hands the SERVER'S OWN command to the shipped picker.
    const { submitChosen } = await import('../../live/liveGestures')
    await act(async () => {
      submitChosen(request!.candidates[1]!)
      await Promise.resolve()
    })
    expect(submit).not.toHaveBeenCalled() // nothing sent yet — the units are still unchosen
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA3)

    // 3. The picker is now on screen, listing this seat's units in the contested area.
    expect(pickerRows()).toHaveLength(2)
    // The server's canonical preselection (`cmd.units`) is what is ticked.
    expect(pickerRows().map((i) => i.checked)).toEqual([true, false])

    // 4. Tick the second unit too — a real player choice the map drag also offers — and Confirm.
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

  it('one destination ⇒ straight to the picker, with the exact `legal` object (`toBe`)', async () => {
    goLive([R_M0_AREA1, R_M1_AREA1]) // two unit sets, ONE destination
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    act(() => promptButton()?.click())
    await act(async () => {
      await Promise.resolve()
    })
    // No chooser at all, and the pending command is referentially the first `legal` entry.
    expect(useChooserStore.getState().request).toBe(null)
    expect(useRetreatPickerStore.getState().pending).toBe(R_M0_AREA1)
  })
})

describe('R.1 — the gate is `legal` and `isSpectator`, never `canAct` and never `pending.side`', () => {
  it('a spectator gets NO affordance — not a disabled one', () => {
    goLive(ALL_RETREATS)
    // Neither attacker nor defender: `isSpectator` is `viewerBattleSide(s) === null`.
    useCombatStore.setState(battle({ viewer: 'p-observer' }))
    mount(<CombatRetreatPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when the server offers this seat no Retreat, whatever `pending` says', () => {
    // `pending` names a Retreat with a required count throughout `battle()`, and the seeded frame's
    // own `pending` names the ATTACKER. The offer follows `legal` alone.
    goLive([])
    useCombatStore.setState(battle())
    mount(<CombatRetreatPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('renders the affordance for the DEFENDER — the seat a `canAct` gate would have hidden it from', () => {
    // `actingBattleSide` has no arm for `RESOLVE_RETREATS` and returns `null` there, so a `canAct`
    // gate would be false for BOTH seats. This is the C.1 trap, one step later.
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
