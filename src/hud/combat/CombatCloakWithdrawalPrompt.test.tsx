// @vitest-environment jsdom
/**
 * CombatCloakWithdrawalPrompt.test.tsx — this task, the Step-7 cloak-withdrawal handoff.
 *
 * What this file proves, and how (mirrors `CombatRetreatPrompt.test.tsx`'s own acceptance list,
 * adapted to a decision with no WHICH-UNITS step and no route dimension):
 *
 *  - **The prompt appears exactly when `legal` offers this seat a `WithdrawCloakedUnit` and/or a
 *    `DeclineCloakWithdrawal`, and not otherwise** — not in mock mode, not with an empty `legal`.
 *  - **A withdrawal can be reached and submitted from inside the open viewport, driven end to end
 *    through real DOM**: the prompt's button, then a click on the real
 *    `scene/map/CloakWithdrawalDestinationMarkers` decal it arms. Nothing is called directly that a
 *    player could not click.
 *  - **Decline is a plain button with no destination at all** — one click, one submit.
 *  - **The command that reaches the wire is SELECTED from `legal`** — `toBe`, referential identity.
 *  - **The correct side is prompted, proved against inversion.** `awaitingCloakWithdrawal` is
 *    proved, by reading `rulesEngine` directly (`commandBridge.ts`'s own section header has the
 *    citations), to name the ACTOR — unlike its sibling facet `awaitingEndOfDestroyChoice`, which
 *    names the ability OWNER while the actor is the opponent. Two tests below fix BOTH sides of that
 *    key against the same `legal`/viewer fixture — one where `pending.awaitingCloakWithdrawal` names
 *    the viewer's own side, one where it names the other — and assert the prompt renders in EITHER
 *    case, because gating never reads `pending` at all. Together they fail if a future edit
 *    "corrects" this into either a direct compare against the unflipped key OR a defensive flip
 *    copied from the sibling facet: either bug would make exactly one of the two tests hide the
 *    prompt from the seat `legal` is actually offering it to.
 *  - **A spectator gets no affordance at all** — not a disabled one, and no lit-up board either.
 *  - **The gate is `legal`, never a derived side or `canAct`.**
 *  - **The store is read-only in live mode.**
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useLiveToastStore } from '../../live/hud/liveToasts'
// [This task] The board half of the flow, mounted for real so the destination click below is a
// click a player could actually make — the same "no <Canvas>, R3F intrinsics as lowercase custom
// elements" idiom `CombatRetreatPrompt.test.tsx` already uses.
import { CloakWithdrawalDestinationMarkers } from '../../scene/map/CloakWithdrawalDestinationMarkers'
import { areaSnappoints } from '../../scene/map/areas'
import { PLANET_DISC_RADIUS } from '../../scene/constants'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { planetId } from '../../engine/types'
import {
  endCloakWithdrawalPick,
  cloakWithdrawalPickActive,
  beginCloakWithdrawalPick,
  submitCloakWithdrawalDecline,
} from '../../live/liveGestures'
import { CombatCloakWithdrawalPrompt, CombatCloakWithdrawalPickBar } from './CombatCloakWithdrawalPrompt'
import type { CombatState } from './combatTypes'

const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const anyOrder = { owner: 'p-attacker', type: 'MOBILIZE', special: false, index: 0 }

const withdraw = (destAreaIndex: number, player = 'p-defender'): Command =>
  wireCmd({
    '@type': 'WithdrawCloakedUnit',
    player,
    order: anyOrder,
    skirmishIndex: 2,
    destAreaIndex,
  })

const decline = (player = 'p-defender'): Command =>
  wireCmd({ '@type': 'DeclineCloakWithdrawal', player, order: anyOrder, skirmishIndex: 2 })

/**
 * A wire view. `pending.awaitingCloakWithdrawal`'s key is the ONE thing this file varies to probe
 * the actor/owner question — see `awaitingSide` and this file's own header.
 */
function battleWire(awaitingSide: 'ATTACKER' | 'DEFENDER'): WirePlayerView {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'RESOLVE_SKIRMISHES',
    awaiting: null,
    order: anyOrder,
    planet: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    skirmishes: [],
    pending: {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 2,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: [],
      awaitingCloakWithdrawal: { [awaitingSide]: { owner: 'p-defender', type: 'ghost_unit', index: 0 } },
      awaitingEndOfDestroyChoice: null,
    },
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  return {
    player: 'p-defender',
    state: { flow: { stack: [frame] }, routes: [], units: [] },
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

function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    step: 'RESOLVE_SKIRMISHES',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [],
    resolvedRows: [],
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

/** Live mode on, with `legal` and a wire view seeded. `awaitingSide` only affects the WIRE's own
 *  `pending` — never `legal`, which is what the prompt actually reads. */
function goLive(
  legal: Command[],
  awaitingSide: 'ATTACKER' | 'DEFENDER' = 'DEFENDER',
): ReturnType<typeof recordingSession> {
  const rec = recordingSession()
  useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, notices: [] })
  useLiveStore.getState().setProjection(battleWire(awaitingSide), projectionIndex())
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession(rec.session)
  return rec
}

function goMock(): void {
  endCloakWithdrawalPick()
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  setLiveSession(null)
}

const BATTLE_PLANET = planetId('tarsonis')
const AREAS = areaSnappoints(4, PLANET_DISC_RADIUS)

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

function withdrawButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-cloak__withdraw')
}

function declineButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-cloak__decline')
}

function destinationDecals(): Element[] {
  return [...container.querySelectorAll('mesh')]
}

function decalForArea(index: number): Element | undefined {
  const area = AREAS[index]!
  return destinationDecals().find((el) => {
    const [x, , z] = el.getAttribute('position')!.split(',').map(Number)
    return x === area.local.x && z === area.local.z
  })
}

function pickBarCancel(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-cloak-pick__cancel')
}

function flow(): ReactElement {
  return (
    <>
      <CombatCloakWithdrawalPrompt />
      <CombatCloakWithdrawalPickBar />
      <CloakWithdrawalDestinationMarkers planetId={BATTLE_PLANET} areas={AREAS} />
    </>
  )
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

describe('the prompt appears exactly when `legal` offers this facet, and not otherwise', () => {
  it('renders both buttons when `legal` offers both commands', () => {
    goLive([withdraw(1), withdraw(3), decline()])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    expect(withdrawButton()).not.toBeNull()
    expect(declineButton()).not.toBeNull()
  })

  it('renders only Decline when `legal` offers no destination at all', () => {
    goLive([decline()])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    expect(withdrawButton()).toBeNull()
    expect(declineButton()).not.toBeNull()
  })

  it('renders nothing when `legal` offers neither command', () => {
    goLive([wireCmd({ '@type': 'ResolveSkirmish', player: 'p-defender', order: anyOrder, skirmishIndex: 0 })])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing in mock mode — a live-only branch, never a replacement', () => {
    goMock()
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing with no legal set at all', () => {
    useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, notices: [] })
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    expect(container.innerHTML).toBe('')
  })
})

describe('the correct side is prompted — proved against BOTH inversion directions', () => {
  it('renders for the seat `legal` offers it to when pending.awaitingCloakWithdrawal names that SAME side', () => {
    // The true, unflipped engine semantics (this file's header, and `commandBridge.ts`'s own
    // section header): the key IS the actor. A buggy "flip it like the sibling facet" fix would
    // read this and conclude the actor is the ATTACKER, hiding the prompt from the defender viewer.
    goLive([withdraw(1), decline()], 'DEFENDER')
    useCombatStore.setState(battle({ viewer: 'p-defender' }))
    mount(<CombatCloakWithdrawalPrompt />)
    expect(withdrawButton()).not.toBeNull()
    expect(declineButton()).not.toBeNull()
  })

  it('renders for the seat `legal` offers it to even when pending.awaitingCloakWithdrawal names the OTHER side', () => {
    // A buggy DIRECT (unflipped) comparison against `pending` would read 'ATTACKER' here, disagree
    // with the defender viewer, and hide the prompt. This component never reads `pending` at all —
    // `legal` is the only seat-of-truth — so it renders regardless of what this field says.
    goLive([withdraw(1), decline()], 'ATTACKER')
    useCombatStore.setState(battle({ viewer: 'p-defender' }))
    mount(<CombatCloakWithdrawalPrompt />)
    expect(withdrawButton()).not.toBeNull()
    expect(declineButton()).not.toBeNull()
  })
})

describe('END TO END — withdraw: click the prompt, click an area on the board, the wire', () => {
  it('arms the map, submits the exact `legal` object on click, and un-hides afterward', () => {
    const w1 = withdraw(1)
    const w3 = withdraw(3)
    const { submit } = goLive([w1, w3, decline()])
    useCombatStore.setState(battle())
    const beforeStore = useCombatStore.getState()
    mount(flow())

    // Before the button, the board shows nothing.
    expect(destinationDecals()).toHaveLength(0)

    act(() => withdrawButton()?.click())
    expect(cloakWithdrawalPickActive()).toBe(true)
    expect(destinationDecals()).toHaveLength(2)
    expect(decalForArea(1)).toBeDefined()
    expect(decalForArea(3)).toBeDefined()
    expect(pickBarCancel()).not.toBeNull()

    act(() => decalForArea(3)!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(submit).toHaveBeenCalledTimes(1)
    // Selected from `legal` by identity, never constructed — no chooser, no picker: this command
    // has no WHICH-UNITS step at all.
    expect(submit.mock.calls[0]![0]).toBe(w3)
    expect(cloakWithdrawalPickActive()).toBe(false)
    expect(destinationDecals()).toHaveLength(0)
    expect(useCombatStore.getState()).toBe(beforeStore)
  })
})

describe('Decline — a plain action, no destination at all', () => {
  it('submits DeclineCloakWithdrawal directly, selected from `legal` by identity', async () => {
    const d = decline()
    const { submit } = goLive([withdraw(1), d])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)

    await act(async () => {
      declineButton()?.click()
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(d)
    // Declining never arms a map pick.
    expect(cloakWithdrawalPickActive()).toBe(false)
  })
})

describe('CANCEL: back to the viewport with nothing submitted', () => {
  it("the pick bar's Cancel ends the pick and sends nothing", () => {
    const { submit } = goLive([withdraw(1), withdraw(3)])
    useCombatStore.setState(battle())
    mount(flow())

    act(() => withdrawButton()?.click())
    expect(cloakWithdrawalPickActive()).toBe(true)

    act(() => pickBarCancel()!.click())

    expect(cloakWithdrawalPickActive()).toBe(false)
    expect(destinationDecals()).toHaveLength(0)
    expect(withdrawButton()).not.toBeNull()
    expect(submit).not.toHaveBeenCalled()
  })

  it('Escape cancels the pick too', () => {
    const { submit } = goLive([withdraw(1)])
    useCombatStore.setState(battle())
    mount(flow())
    act(() => withdrawButton()?.click())

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    expect(cloakWithdrawalPickActive()).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    expect(withdrawButton()).not.toBeNull()
  })
})

describe('a spectator can act on none of it', () => {
  it('renders no affordance and lights up no board, even with `legal` fully populated', () => {
    goLive([withdraw(1), decline()])
    useCombatStore.setState(battle({ viewer: 'p-observer' }))
    mount(flow())
    expect(container.innerHTML).toBe('')
    expect(cloakWithdrawalPickActive()).toBe(false)
  })
})

describe('a stale click after the offer has gone produces an honest toast, never a silent no-op', () => {
  it('the withdraw begin-pick button', async () => {
    goLive([withdraw(1)])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    // The reseed that closed out this decision (a concurrent facet resolved, or the other side
    // acted first) lands between render and click — a real race.
    useLiveStore.getState().setLegal([], 2, 'p-defender')
    await act(async () => {
      // The prompt itself has already un-rendered its button on this reseed (it re-reads `legal` on
      // every render), so this calls the same entry point the click handler would have, directly —
      // mirroring `CombatRetreatPrompt.test.tsx`'s own stale-click race test.
      beginCloakWithdrawalPick()
      await Promise.resolve()
    })
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
  })

  it('decline', async () => {
    goLive([decline()])
    useCombatStore.setState(battle())
    mount(<CombatCloakWithdrawalPrompt />)
    useLiveStore.getState().setLegal([], 2, 'p-defender')
    await act(async () => {
      submitCloakWithdrawalDecline()
      await Promise.resolve()
    })
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
  })
})
