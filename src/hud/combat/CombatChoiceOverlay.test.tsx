// @vitest-environment jsdom
/**
 * CombatChoiceOverlay.test — milestone **C.1** (Iteration 10, doc 01 §A.5, doc 02 §F.3's C.1 row).
 *
 * The component calls no `@react-three/fiber` hook, so — like
 * `CombatSkirmishClickTargets.test.tsx`/`CombatSlotHighlights.test.tsx` — this mounts through plain
 * `react-dom` with no `<Canvas>` at all: unrecognised lowercase JSX tags become ordinary DOM
 * elements, array-valued props serialise as comma-joined attributes, and `onClick`/`onPointerOver`
 * attach as ordinary DOM listeners reachable via `dispatchEvent`.
 *
 * **No partial mock of `combatSceneLayout`**: every table here is the REAL `combatSlots()`, and
 * every asserted position is looked up out of that table by the same `(row, side, kind, index)`
 * address `CombatUnitSlots.tsx` renders the unit at — never a hand-typed literal. The stores are
 * the real `useCombatStore`/`useLiveStore`/`useConsoleStore`, and the submit path is the real
 * `liveGestures.submitCombatChoice` driving a recording session, so a click is asserted end to end
 * (highlight → click → the exact `Command` object out of `legal`).
 *
 * Fixtures are local rather than imported from `liveGestures.test.ts`, per this directory's
 * standing "no cross-file test dependency" rule.
 */
import { BASE_RULESET_SKIRMISH_RESOLUTION } from '../../engine/__fixtures__/baseRuleset.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, UnitId } from 'sc-console/core'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { combatUnitId } from '../../live/projection/projectBattle'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { combatSlots } from './combatSceneLayout'
import { CombatChoiceOverlay } from './CombatChoiceOverlay'
import type {
  CombatSide,
  CombatSkirmish,
  CombatSlot,
  CombatSlotTable,
  CombatState,
  CombatUnit,
} from './combatTypes'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const ATTACKER = 'p-attacker'
const DEFENDER = 'p-defender'

// The battle's cast, in the WIRE id space (what every `Command.target` names) …
const ATT_FRONT: UnitId = { owner: ATTACKER, type: 'terran_marine', index: 1 }
const DEF_FRONT: UnitId = { owner: DEFENDER, type: 'protoss_zealot', index: 2 }
const DEF_SUP_A: UnitId = { owner: DEFENDER, type: 'protoss_dragoon', index: 3 }
const DEF_SUP_B: UnitId = { owner: DEFENDER, type: 'protoss_scout', index: 4 }
/** In NO skirmish — only a battle-scoped `ChooseSplashCasualty` can name it, and the overlay
 *  deliberately cannot place it (see the component's header; C.5 owns the staging tiles). */
const DEF_STAGED: UnitId = { owner: DEFENDER, type: 'protoss_probe', index: 5 }
const ALL_UNITS = [ATT_FRONT, DEF_FRONT, DEF_SUP_A, DEF_SUP_B, DEF_STAGED]

// … and the same cast in the VIEWPORT id space, through the one bridge that maps between them.
const ATT_FRONT_ID = combatUnitId(ATT_FRONT)
const DEF_FRONT_ID = combatUnitId(DEF_FRONT)
const DEF_SUP_A_ID = combatUnitId(DEF_SUP_A)
const DEF_SUP_B_ID = combatUnitId(DEF_SUP_B)
const DEF_STAGED_ID = combatUnitId(DEF_STAGED)

function unit(id: UnitId): CombatUnit {
  return {
    id: combatUnitId(id),
    owner: id.owner,
    unitDefId: id.type,
    race: id.owner === ATTACKER ? 'terran' : 'protoss',
    assist: false,
  }
}

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(overrides: Partial<CombatSkirmish> = {}): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
    ...overrides,
  }
}

/**
 * The battle every test below shares: one real row, both front lines paired, two of the defender's
 * supporters in it, and one staged unit in no row at all.
 *
 * The viewer is the DEFENDER — the harder of the two arrangements (README D3) and the realistic one
 * for a target choice, which is owed by the side whose unit is about to die.
 */
function state(overrides: Partial<CombatState> = {}): CombatState {
  const units: Record<string, CombatUnit> = {}
  for (const id of ALL_UNITS) units[combatUnitId(id)] = unit(id)
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: ATTACKER,
    defender: DEFENDER,
    viewer: DEFENDER,
    step: 'RESOLVE_SKIRMISHES',
    units,
    skirmishes: [
      skirmish({
        attackerUnit: ATT_FRONT_ID,
        defenderUnit: DEF_FRONT_ID,
        supportingUnits: [DEF_SUP_A_ID, DEF_SUP_B_ID],
      }),
    ],
    ...overrides,
  }
}

/** The slot table, built the way `CombatViewport.tsx` builds it: real `supportersBySide` counts fed
 *  to the real `combatSlots`. Never hand-typed. */
function tableFor(s: CombatState): CombatSlotTable {
  const rowCount = s.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(s, row)
    supportCounts.viewer.push(bySide.viewer.length)
    supportCounts.opponent.push(bySide.opponent.length)
  }
  return combatSlots({ rowCount, supportCounts }, ROOMY)
}

/**
 * Where the REAL renderer puts `unitId` — resolved independently of the component, by the same
 * `(row, side, kind, index)` address `CombatUnitSlots.tsx` uses, straight off the real table. This
 * is what makes "positions come from the slot table, never a literal" a real assertion rather than
 * a restatement of the implementation.
 */
function slotOf(s: CombatState, table: CombatSlotTable, unitId: string): CombatSlot {
  const viewerSide: CombatSide = s.viewer === s.attacker ? 'viewer' : 'opponent'
  const attackerSide: CombatSide = viewerSide === 'viewer' ? 'viewer' : 'opponent'
  const defenderSide: CombatSide = attackerSide === 'viewer' ? 'opponent' : 'viewer'
  for (let row = 0; row < table.rowCount; row++) {
    const sk = s.skirmishes[row]
    if (!sk) continue
    if (sk.attackerUnit === unitId) {
      return table.slots.find((sl) => sl.row === row && sl.side === attackerSide && sl.kind === 'frontline')!
    }
    if (sk.defenderUnit === unitId) {
      return table.slots.find((sl) => sl.row === row && sl.side === defenderSide && sl.kind === 'frontline')!
    }
    const bySide = supportersBySide(s, row)
    for (const side of ['viewer', 'opponent'] as CombatSide[]) {
      const index = bySide[side].findIndex((u) => u.id === unitId)
      if (index >= 0) {
        return table.slots.find(
          (sl) => sl.row === row && sl.side === side && sl.kind === 'support' && sl.index === index,
        )!
      }
    }
  }
  throw new Error(`no slot for ${unitId}`)
}

function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatChoiceOverlay table={table} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

/** The clickable pick targets — the meshes carrying a `planeGeometry` (the rings carry a
 *  `ringGeometry`), keyed by their world position. */
function clickTargets() {
  return [...container.querySelectorAll('mesh')]
    .filter((el) => el.querySelector('planeGeometry'))
    .map((el) => ({ el, position: floats(el.getAttribute('position')) as [number, number, number] }))
}

/** The visible candidate/hover cues. */
function rings() {
  return [...container.querySelectorAll('mesh')].filter((el) => el.querySelector('ringGeometry'))
}

/** The pick target whose X/Z match `slot` — never matched on Y, which carries the deliberate
 *  anti-z-fighting lift. */
function targetAt(slot: CombatSlot) {
  return clickTargets().find(
    (t) =>
      Math.abs(t.position[0] - slot.position[0]) < 1e-9 &&
      Math.abs(t.position[2] - slot.position[2]) < 1e-9,
  )
}

// ---------------------------------------------------------------------------------------------
// Live-mode seeding
// ---------------------------------------------------------------------------------------------

/** `ProjectionIndex.battle` — the one bridge from an opaque `CombatUnit.id` back to the wire
 *  `UnitId` every choice command names, built the way `projectBattle.ts` builds it. */
function battleIndex(units: UnitId[] = ALL_UNITS): ProjectionIndex {
  const unitIdByCombatUnitId = new Map<string, UnitId>()
  for (const id of units) unitIdByCombatUnitId.set(combatUnitId(id), id)
  return { battle: { unitIdByCombatUnitId } } as unknown as ProjectionIndex
}

/** A session that records every submit and answers ok — this file's own local copy (no cross-file
 *  test dependency). */
function recordingSession() {
  const submit = vi.fn(async (_cmd: Command) => ({ ok: true, events: [] }))
  return { session: { submit } as never, submit }
}

/** Live mode ON, a projection index, and a legal set. `combatChoiceCandidates` reads only `legal`
 *  and `index`, so no real wire view is needed — `setProjection` sets both fields and nothing in
 *  this path reads `wireView`. */
function seedLive(legal: Command[], index: ProjectionIndex = battleIndex()): void {
  useConsoleStore.setState({ activeSeat: DEFENDER, mapLive: true, notices: [] })
  useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index)
  useLiveStore.getState().setLegal(legal, 1, DEFENDER)
}

function resetLive(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  setLiveSession(null)
}

/** All eight `combatStore` mutating actions, spied WITHOUT wrapping — the acceptance line "no
 *  `combatStore` action fires in live mode", the identical shape `CombatSkirmishClickTargets`'s own
 *  B.8 section uses. */
function spyOnAllEightCombatStoreActions(): ReturnType<typeof vi.spyOn>[] {
  const s = useCombatStore.getState()
  return (
    [
      'pairSkirmish',
      'unpairSkirmish',
      'assignSupport',
      'unassignSupport',
      'placeCombatCard',
      'unplaceCombatCard',
      'confirmPhase',
      'resolveSkirmish',
    ] as const
  ).map((name) => vi.spyOn(s, name))
}

// ---------------------------------------------------------------------------------------------
// Command fixtures — every one of them is what the SERVER offers, and the only source of truth.
// ---------------------------------------------------------------------------------------------

const target = (skirmishIndex: number, unitId: UnitId): Command =>
  ({
    '@type': 'ChooseSkirmishTarget',
    player: DEFENDER,
    order: 'o1',
    skirmishIndex,
    target: unitId,
  }) as unknown as Command

const endOfDestroy = (skirmishIndex: number, unitId: UnitId): Command =>
  ({
    '@type': 'ChooseEndOfDestroyUnitsCasualty',
    player: DEFENDER,
    order: 'o1',
    skirmishIndex,
    target: unitId,
  }) as unknown as Command

const splash = (unitId: UnitId): Command =>
  ({ '@type': 'ChooseSplashCasualty', player: DEFENDER, order: 'o1', target: unitId }) as unknown as Command

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  resetLive()
})

afterEach(() => {
  unmount()
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  resetLive()
  vi.restoreAllMocks()
})

describe('ChooseSkirmishTarget — exactly the units the server offers are highlighted and clickable', () => {
  it('highlights the two offered supporters and nothing else', () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), target(0, DEF_SUP_B)])
    mount(table)

    expect(clickTargets()).toHaveLength(2)
    expect(targetAt(slotOf(s, table, DEF_SUP_A_ID))).toBeTruthy()
    expect(targetAt(slotOf(s, table, DEF_SUP_B_ID))).toBeTruthy()
    // The front-line units are on the board and are NOT offered — so they are not pickable.
    expect(targetAt(slotOf(s, table, DEF_FRONT_ID))).toBeUndefined()
    expect(targetAt(slotOf(s, table, ATT_FRONT_ID))).toBeUndefined()
  })

  it('offering only ONE of the two narrows the highlight to exactly that one', () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_B)])
    mount(table)

    expect(clickTargets()).toHaveLength(1)
    expect(targetAt(slotOf(s, table, DEF_SUP_B_ID))).toBeTruthy()
    expect(targetAt(slotOf(s, table, DEF_SUP_A_ID))).toBeUndefined()
  })

  it('clicking submits the matching command, SELECTED from legal by referential identity', async () => {
    const { session, submit } = recordingSession()
    const s = state()
    const table = tableFor(s)
    const legal = [target(0, DEF_SUP_A), target(0, DEF_SUP_B)]
    act(() => useCombatStore.setState(s))
    seedLive(legal)
    setLiveSession(session)
    mount(table)

    act(() => {
      targetAt(slotOf(s, table, DEF_SUP_B_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual`: a constructed lookalike would pass a deep-equality check.
    expect(submit.mock.calls[0]![0]).toBe(legal[1])
  })

  it('positions come from the slot table — every pick target sits on a real slot', () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), target(0, DEF_SUP_B)])
    mount(table)

    for (const t of clickTargets()) {
      const onARealSlot = table.slots.some(
        (sl) =>
          Math.abs(sl.position[0] - t.position[0]) < 1e-9 && Math.abs(sl.position[2] - t.position[2]) < 1e-9,
      )
      expect(onARealSlot, `pick target at ${t.position.join(',')} is not on any slot`).toBe(true)
    }
  })
})

describe('ChooseEndOfDestroyUnitsCasualty — the OPPONENT of the ability owner is the one who acts', () => {
  /**
   * The trap, restated: `pending.awaitingEndOfDestroyChoice` holds the ABILITY OWNER's side
   * (`PendingBattleDecision.java:45-47`). Here the ATTACKER's Spawn Broodling triggered, so the
   * DEFENDER — this viewer — must choose one of his OWN units.
   * `LegalCommandGenerator.legalChooseEndOfDestroyUnitsCasualties:1337-1374` performs that flip
   * itself and refuses every other seat, so the defender's `legal` is the only place the obligation
   * appears. The component reads exactly that and never the field.
   */
  it("the viewer is the defender, `pending` names the ATTACKER, and the DEFENDER's units are pickable", () => {
    const s = state({
      // Deliberately present and deliberately naming the OTHER side — a naive reader would
      // highlight the attacker's units, or nothing at all, off this field.
      pending: {
        '@kind': 'SkirmishResolution',
        skirmishIndex: 0,
        awaitingCancelReplacement: [],
        awaitingTargetChoice: [],
        awaitingCloakWithdrawal: {},
        awaitingEndOfDestroyChoice: 'ATTACKER',
          ...BASE_RULESET_SKIRMISH_RESOLUTION,
      },
    })
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    // What the server actually offers THIS seat: the defender's own front line and supporter.
    seedLive([endOfDestroy(0, DEF_FRONT), endOfDestroy(0, DEF_SUP_A)])
    mount(table)

    expect(clickTargets()).toHaveLength(2)
    expect(targetAt(slotOf(s, table, DEF_FRONT_ID))).toBeTruthy()
    expect(targetAt(slotOf(s, table, DEF_SUP_A_ID))).toBeTruthy()
    // The ability owner's own front-line unit is NOT a candidate — the field named his side, and
    // that is exactly the wrong answer.
    expect(targetAt(slotOf(s, table, ATT_FRONT_ID))).toBeUndefined()
  })

  it('flipping `pending.awaitingEndOfDestroyChoice` to the other side changes nothing at all', () => {
    // The live negative control: the component does not read the field, so neither value — nor its
    // absence — can move the highlight. Only `legal` can.
    const render = (owner: 'ATTACKER' | 'DEFENDER' | null) => {
      unmount()
      const s = state({
        pending: {
          '@kind': 'SkirmishResolution',
          skirmishIndex: 0,
          awaitingCancelReplacement: [],
          awaitingTargetChoice: [],
          awaitingCloakWithdrawal: {},
          awaitingEndOfDestroyChoice: owner,
          ...BASE_RULESET_SKIRMISH_RESOLUTION,
        },
      })
      act(() => useCombatStore.setState(s))
      seedLive([endOfDestroy(0, DEF_SUP_A)])
      mount(tableFor(s))
      return clickTargets().map((t) => t.position.join(','))
    }
    const asAttacker = render('ATTACKER')
    expect(asAttacker).toHaveLength(1)
    expect(render('DEFENDER')).toEqual(asAttacker)
    expect(render(null)).toEqual(asAttacker)
  })

  it('clicking submits the end-of-destroy command itself, by referential identity', async () => {
    const { session, submit } = recordingSession()
    const s = state()
    const table = tableFor(s)
    const legal = [endOfDestroy(0, DEF_FRONT), endOfDestroy(0, DEF_SUP_A)]
    act(() => useCombatStore.setState(s))
    seedLive(legal)
    setLiveSession(session)
    mount(table)

    act(() => {
      targetAt(slotOf(s, table, DEF_FRONT_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit.mock.calls[0]![0]).toBe(legal[0])
  })
})

describe('ChooseSplashCasualty — the step-8 stall, where `pending` is null', () => {
  /**
   * ⚠⚠ H17 / doc 01 §A.2 row 3. `RESOLVE_SPLASH_DAMAGE` auto-transitions and stops SILENTLY:
   * `autoTransitionSplash` returns `List.of()` when a choice is owed (`BattleDecider.java:528-539`),
   * `frame.pending` stays `null`, `awaiting` is stale from step 6, and the ONLY thing that moved is
   * `frame.triggeredSplash`. A component keyed on `pending` renders nothing here.
   */
  it('drives the chooser from `legal` with `pending: null` and a stale `awaiting`', async () => {
    const { session, submit } = recordingSession()
    const s = state({
      step: 'RESOLVE_SPLASH_DAMAGE',
      pending: null, // the silent-stall shape, verbatim
      awaiting: 'ATTACKER', // stale, left over from step 6 — names the wrong player
      triggeredSplash: [{ '@kind': 'ExtraCasualty', side: 'ATTACKER' }],
    })
    const table = tableFor(s)
    const legal = [splash(DEF_SUP_A)]
    act(() => useCombatStore.setState(s))
    seedLive(legal)
    setLiveSession(session)
    mount(table)

    expect(clickTargets()).toHaveLength(1)
    act(() => {
      targetAt(slotOf(s, table, DEF_SUP_A_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit.mock.calls[0]![0]).toBe(legal[0])
  })

  it('a battle-scoped candidate in NO skirmish draws nothing here — the banner is its way out', () => {
    // `ChooseSplashCasualty` carries no `skirmishIndex` and its candidates can be staged units,
    // which have no `combatSlots()` position. The overlay places what it can and never guesses a
    // position for what it cannot; `commandBridge.ts` keeps this command in the stall-banner table
    // for exactly this case until C.5 makes the staging tiles pickable.
    const s = state({ step: 'RESOLVE_SPLASH_DAMAGE', pending: null })
    act(() => useCombatStore.setState(s))
    seedLive([splash(DEF_STAGED)])
    mount(tableFor(s))
    expect(clickTargets()).toHaveLength(0)
    expect(container.innerHTML).toBe('')
  })

  it('a mix of placed and staged candidates still offers the placed one', () => {
    const s = state({ step: 'RESOLVE_SPLASH_DAMAGE', pending: null })
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([splash(DEF_STAGED), splash(DEF_SUP_B)])
    mount(table)
    expect(clickTargets()).toHaveLength(1)
    expect(targetAt(slotOf(s, table, DEF_SUP_B_ID))).toBeTruthy()
    // Sanity: the staged unit really is unknown to the slot table.
    expect(() => slotOf(s, table, DEF_STAGED_ID)).toThrow()
  })
})

describe('two facets live at once — both usable, on the same skirmish', () => {
  /**
   * `PendingBattleDecision.java:14-22`, the engine's own Javadoc: the four step-7 concerns are
   * concurrent, not alternatives, and one `decide` call can leave two outstanding on the same
   * `skirmishIndex`. A model that showed "the current question" could only ever show one of two
   * things that are simultaneously true.
   */
  it('a target choice and an end-of-destroy choice are both offered and each submits its own command', async () => {
    const { session, submit } = recordingSession()
    const s = state({
      pending: {
        '@kind': 'SkirmishResolution',
        skirmishIndex: 0,
        awaitingCancelReplacement: [],
        awaitingTargetChoice: ['DEFENDER'],
        awaitingCloakWithdrawal: {},
        awaitingEndOfDestroyChoice: 'ATTACKER',
          ...BASE_RULESET_SKIRMISH_RESOLUTION,
      },
    })
    const table = tableFor(s)
    const legal = [target(0, DEF_SUP_A), endOfDestroy(0, DEF_FRONT)]
    act(() => useCombatStore.setState(s))
    seedLive(legal)
    setLiveSession(session)
    mount(table)

    expect(clickTargets()).toHaveLength(2)

    act(() => {
      targetAt(slotOf(s, table, DEF_SUP_A_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit.mock.calls[0]![0]).toBe(legal[0])

    act(() => {
      targetAt(slotOf(s, table, DEF_FRONT_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit.mock.calls[1]![0]).toBe(legal[1])
  })

  it('one unit named by BOTH facets is offered once and opens the shared chooser, submitting nothing', async () => {
    const { session, submit } = recordingSession()
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), endOfDestroy(0, DEF_SUP_A)])
    setLiveSession(session)
    mount(table)

    expect(clickTargets()).toHaveLength(1)
    act(() => {
      targetAt(slotOf(s, table, DEF_SUP_A_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
    })
    // The ambiguity is real and the click does not resolve it — ask, never guess.
    expect(submit).not.toHaveBeenCalled()
  })
})

describe('the store is read-only in live mode, and mock mode is a BRANCH', () => {
  it('a click fires NO combatStore action and mutates nothing (README E2)', async () => {
    const { session } = recordingSession()
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    setLiveSession(session)
    mount(table)

    const spies = spyOnAllEightCombatStoreActions()
    const before = useCombatStore.getState()
    act(() => {
      targetAt(slotOf(s, table, DEF_SUP_A_ID))!.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    // Referential identity: every `combatStore` action `set()`s a fresh state object.
    expect(useCombatStore.getState()).toBe(before)
  })

  it('renders NOTHING in mock mode, even with a battle that would otherwise qualify', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    useConsoleStore.setState({ mapLive: false })
    mount(tableFor(s))
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing with no legal set at all', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    useConsoleStore.setState({ activeSeat: DEFENDER, mapLive: true })
    mount(tableFor(s))
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when `legal` holds only NON-choice battle commands', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([
      { '@type': 'ResolveSkirmish', player: ATTACKER, order: 'o1', skirmishIndex: 0 } as unknown as Command,
      {
        '@type': 'WithdrawCloakedUnit',
        player: DEFENDER,
        order: 'o1',
        skirmishIndex: 0,
        destAreaIndex: 2,
      } as unknown as Command,
    ])
    mount(tableFor(s))
    expect(container.innerHTML).toBe('')
  })
})

describe('a spectator can click none of it', () => {
  it('renders nothing for a viewer who is neither attacker nor defender', () => {
    // The regression this guards: spectators could act. `isSpectator` (`state/combatModel.ts`) is
    // the single predicate; a real server would additionally hand a spectator an empty `legal` for
    // these commands (`LegalCommandGenerator.java:1503-1505`), so this fixture is deliberately
    // MORE permissive than reality — the legal set here is fully populated and it still renders
    // nothing.
    const s = state({ viewer: 'p-nobody' })
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), endOfDestroy(0, DEF_FRONT), splash(DEF_SUP_B)])
    mount(tableFor(s))
    expect(container.innerHTML).toBe('')
    expect(clickTargets()).toHaveLength(0)
  })

  it('a genuine participant with the identical legal set is unaffected', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), endOfDestroy(0, DEF_FRONT), splash(DEF_SUP_B)])
    mount(tableFor(s))
    expect(clickTargets().length).toBeGreaterThan(0)
  })

  it('the ATTACKER as viewer is equally a participant — handedness never gates the chooser', () => {
    const s = state({ viewer: ATTACKER })
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    mount(tableFor(s))
    expect(clickTargets()).toHaveLength(1)
  })
})

describe('materials, picking and the hover cue — the established recipe, not a new one', () => {
  it('the pick target is transparent with opacity 0 and NO alphaTest (doc 08 §5.3s check)', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    mount(tableFor(s))

    const material = clickTargets()[0]!.el.querySelector('meshBasicMaterial')!
    expect(material.getAttribute('opacity')).toBe('0')
    // The trap is `transparent` + a hard `alphaTest`, which discards every fragment. `Mesh.raycast`
    // gates on `visible`, not on opacity, so an `opacity: 0` plane is exactly as pickable as an
    // opaque one — and adding an `alphaTest` here would break the cue while keeping the click.
    expect(material.getAttribute('alphaTest')).toBeNull()
  })

  it('the SOURCE sets `transparent` and sets `alphaTest` nowhere at all', () => {
    // A source check, the same technique `CombatSlotHighlights.test.tsx` uses for its own
    // "by reference, never re-wrapped" invariant: `react-dom` drops a bare boolean prop on an
    // unrecognised tag, so `transparent` is not observable in the rendered DOM and the recipe has
    // to be pinned at the only place it exists. The `alphaTest` half is asserted twice over —
    // rendered (above) and in source (here), because it is the half that silently breaks the cue.
    const source = readFileSync(resolve(__dirname, 'CombatChoiceOverlay.tsx'), 'utf8')
    expect(source).toContain('transparent')
    expect(source).not.toMatch(/alphaTest\s*[=:]/)
  })

  it('each candidate draws exactly one ring at the established 0.55 provisional opacity', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), target(0, DEF_SUP_B)])
    mount(tableFor(s))

    const cues = rings()
    expect(cues).toHaveLength(2) // no hover yet
    for (const ring of cues) {
      expect(ring.querySelector('meshBasicMaterial')!.getAttribute('opacity')).toBe('0.55')
    }
  })

  it('hovering adds the 0.85 hover ring on that one target, and leaving removes it', () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A), target(0, DEF_SUP_B)])
    mount(table)

    const hovered = targetAt(slotOf(s, table, DEF_SUP_A_ID))!.el
    act(() => hovered.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    const opacities = rings().map((r) => r.querySelector('meshBasicMaterial')!.getAttribute('opacity'))
    expect(opacities.filter((o) => o === '0.85')).toHaveLength(1)
    expect(opacities.filter((o) => o === '0.55')).toHaveLength(2)

    act(() => hovered.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    expect(rings()).toHaveLength(2)
  })

  it('the cue rings sit BELOW the pick plane in Y, so the pick is never lost to z-fighting', () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    mount(table)

    const pickY = clickTargets()[0]!.position[1]
    const ringY = floats(rings()[0]!.getAttribute('position'))[1]!
    expect(pickY).toBeGreaterThan(ringY)
    // And both sit above the row-wide `CombatSkirmishClickTargets` plane at y = 0 (H-N1).
    expect(ringY).toBeGreaterThan(0)
  })

  it('no candidate at all adds NOTHING to the scene graph — not an empty group', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([])
    mount(tableFor(s))
    expect(container.innerHTML).toBe('')
  })
})

describe('degrades rather than throws', () => {
  it('a candidate whose unit has left the board (destroyed mid-reseed) is simply not offered', () => {
    // H12's shape, as it actually reaches this component: `Applier.applyUnitDestroyed` removes the
    // unit from `state.units` and `projectBattle.ts:64-85` filters the now-dangling id out of the
    // skirmish row, while a `legal` snapshot taken a moment earlier still names it. The stale
    // candidate resolves to no slot, draws nothing, and the surviving candidate still works.
    const s = state()
    const destroyed: CombatState = {
      ...s,
      units: Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== DEF_SUP_A_ID)),
      skirmishes: [{ ...s.skirmishes[0]!, supportingUnits: [DEF_SUP_B_ID] }],
    }
    act(() => useCombatStore.setState(destroyed))
    seedLive([target(0, DEF_SUP_A), target(0, DEF_SUP_B)])
    expect(() => mount(tableFor(destroyed))).not.toThrow()
    expect(clickTargets()).toHaveLength(1)
    expect(targetAt(slotOf(destroyed, tableFor(destroyed), DEF_SUP_B_ID))).toBeTruthy()
  })

  it('a row whose supporter id dangles costs that row its support cues, never the whole overlay', () => {
    // The harder shape: the row still NAMES a unit that is gone, so `supportersBySide` throws. The
    // per-row catch keeps the front-line candidate in the same row usable.
    const s = state()
    const dangling: CombatState = {
      ...s,
      units: Object.fromEntries(Object.entries(s.units).filter(([id]) => id !== DEF_SUP_A_ID)),
    }
    const table = tableFor(s) // the table the viewport still holds from the previous frame
    act(() => useCombatStore.setState(dangling))
    seedLive([target(0, DEF_SUP_A), endOfDestroy(0, DEF_FRONT)])
    expect(() => mount(table)).not.toThrow()
    expect(clickTargets()).toHaveLength(1)
    expect(targetAt(slotOf(s, table, DEF_FRONT_ID))).toBeTruthy()
  })

  it('a unit owned by neither battle side does not blank the overlay', () => {
    const s = state()
    const stranger: CombatUnit = {
      id: 'bu-outsider|terran_marine|7',
      owner: 'p-outsider',
      unitDefId: 'terran_marine',
      race: 'terran',
      assist: false,
    }
    const messy: CombatState = {
      ...s,
      units: { ...s.units, [stranger.id]: stranger },
      skirmishes: [{ ...s.skirmishes[0]!, attackerUnit: stranger.id }],
    }
    act(() => useCombatStore.setState(messy))
    seedLive([target(0, DEF_SUP_A)])
    expect(() => mount(tableFor(messy))).not.toThrow()
    expect(clickTargets()).toHaveLength(1)
  })

  it('a rowless table (rowCount 0) renders nothing and never throws', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([target(0, DEF_SUP_A)])
    expect(() => mount(combatSlots({ rowCount: 0, supportCounts: { viewer: [], opponent: [] } }, ROOMY))).not.toThrow()
    expect(container.innerHTML).toBe('')
  })
})
