// @vitest-environment jsdom
/**
 * CombatSkirmishClickTargets.test.tsx — milestone **F.5** (Iteration 8 wave 2, doc 09 §3.5, doc 10
 * §2.1's F.5 row).
 *
 * No `@react-three/fiber` hook of its own (no `useFrame`/`useThree`), so — like
 * `CombatCardSlots.test.tsx`/`CombatSlotHighlights.test.tsx`/`CombatUnitSlots.test.tsx` — this mounts
 * through plain `react-dom` with no `<Canvas>` at all: unrecognized lowercase JSX tags become
 * ordinary DOM elements, array-valued props serialize as comma-joined attributes, and `onClick`
 * attaches as an ordinary DOM listener reachable via `dispatchEvent` (`CombatCardSlots.test.tsx`'s
 * established idiom for exactly this handler).
 *
 * Per the milestone brief: no partial mock of `combatSceneLayout` — every table here is the REAL
 * `combatSlots()` (imported unmocked), so a target's position/footprint is asserted against the
 * actual slot table, never a hand-typed literal. The store is the REAL `useCombatStore` too (not a
 * spy) — every resolve assertion drives the real `resolveSkirmish` action.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { combatSlots } from './combatSceneLayout'
import { CombatSkirmishClickTargets } from './CombatSkirmishClickTargets'
import type {
  CombatBattleStep,
  CombatSide,
  CombatSkirmish,
  CombatSlotTable,
  CombatState,
} from './combatTypes'
// [Iteration 9, B.8] Own import block, own fixtures, own describe blocks below — APPEND-ONLY, per
// this file's own established idiom (the F.5 sections above are untouched). No cross-file test
// dependency: fixtures are reproduced locally rather than imported from `liveGestures.test.ts` or
// `CombatDragContext.test.tsx`, mirroring both files' own "no cross-file test dependency" rule.
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import type { Command } from 'sc-console/core'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const ATTACKER = 'p-attacker'
const DEFENDER = 'p-defender'

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(overrides: Partial<CombatSkirmish> = {}): CombatSkirmish {
  return {
    attackerUnit: 'a0',
    defenderUnit: 'd0',
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
    ...overrides,
  }
}

function state(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: ATTACKER,
    defender: DEFENDER,
    // Matches EXAMPLE_BATTLE's convention (F.3): the viewer is the DEFENDER, so the ATTACKER — who
    // acts alone in RESOLVE_SKIRMISHES — sits on screen LEFT ('opponent'). This is the harder of the
    // two arrangements to get right (README D3) and the one worth exercising by default.
    viewer: DEFENDER,
    step: 'RESOLVE_SKIRMISHES',
    skirmishes: [skirmish(), skirmish(), skirmish()],
    ...overrides,
  }
}

/** Builds the slot table the same way `CombatViewport.tsx` does: real `supportersBySide` counts fed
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

/** The bounding box a correct implementation must reproduce for `row` — computed independently from
 *  the production `rowFootprint` helper (which is not exported), straight off the real table. */
function expectedFootprint(table: CombatSlotTable, row: number) {
  const rowSlots = table.slots.filter((sl) => sl.row === row)
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const sl of rowSlots) {
    const [x, , z] = sl.position
    const [hx, hz] = sl.half
    minX = Math.min(minX, x - hx)
    maxX = Math.max(maxX, x + hx)
    minZ = Math.min(minZ, z - hz)
    maxZ = Math.max(maxZ, z + hz)
  }
  return {
    position: [(minX + maxX) / 2, 0, (minZ + maxZ) / 2] as [number, number, number],
    half: [(maxX - minX) / 2, (maxZ - minZ) / 2] as [number, number],
  }
}

function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

let container: HTMLDivElement
let root: Root | null = null

function mount(table: CombatSlotTable): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatSkirmishClickTargets table={table} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

/** Every rendered top-level target mesh, keyed by its own footprint. */
function meshes() {
  return [...container.querySelectorAll('mesh')].map((el) => ({
    el,
    position: floats(el.getAttribute('position')) as [number, number, number],
  }))
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

afterEach(() => {
  unmount()
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

describe('gate: renders ONLY during RESOLVE_SKIRMISHES, and only for the acting side', () => {
  const OTHER_STEPS: CombatBattleStep[] = [
    'PLACE_ORDER_TOKEN',
    'START_OF_BATTLE_ABILITIES',
    'DRAW_COMBAT_CARDS',
    'ESTABLISH_SKIRMISHES',
    'ASSIGN_SUPPORT',
    'PLACE_COMBAT_CARDS',
    'RESOLVE_SPLASH_DAMAGE',
    'RESOLVE_RETREATS',
  ]

  it.each(OTHER_STEPS)('renders nothing at step %s', (step) => {
    const s = state({ step, awaiting: 'ATTACKER' })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(0)
  })

  it('renders one target per row at RESOLVE_SKIRMISHES with nothing resolved', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3)
  })

  it('renders nothing for a spectator viewer, even though actingSide itself still resolves (interaction-gating pass)', () => {
    // `actingSide` never returns null for a real attacker/defender pair — `viewerBattleSide` degrades
    // to ATTACKER-on-the-right for a spectator (doc 06 §2), so `actingSide(s)` here is `'viewer'`
    // (RESOLVE_SKIRMISHES's `actingBattleSide` is unconditionally ATTACKER, and the spectator rule
    // puts that ATTACKER on the screen-right/`'viewer'` key). That is NOT the same question as
    // "may this spectator click a target": `canAct` now
    // refuses a spectator outright (`isSpectator`, `state/combatModel.ts`) before its old
    // hot-seat/viewer shortcut is even consulted — this file's own `showTargets` gate
    // (`canAct(combat, acting)`) was ALREADY the one call site that needed no change here; fixing
    // `canAct` once fixed this component for free. Before that fix this test only asserted
    // "does not throw" (a real gap: a spectator could click-resolve a row) — this is the corrected
    // assertion.
    const s = state({ viewer: 'p-nobody', attacker: ATTACKER, defender: DEFENDER })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(0)
  })

  it('a genuine participant (viewer IS the attacker, the RESOLVE_SKIRMISHES actor) is unaffected: targets still render', () => {
    const s = state({ viewer: ATTACKER, attacker: ATTACKER, defender: DEFENDER })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3)
  })
})

describe('positions come from combatSlots(), never a literal', () => {
  it("each target's bounding box matches the REAL table's per-row slot bounds", () => {
    const s = state()
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    mount(table)

    const rendered = meshes()
    expect(rendered).toHaveLength(3)
    for (let row = 0; row < 3; row++) {
      const expected = expectedFootprint(table, row)
      const match = rendered.find(
        (m) =>
          Math.abs(m.position[0] - expected.position[0]) < 1e-9 &&
          Math.abs(m.position[2] - expected.position[2]) < 1e-9,
      )
      expect(match, `no rendered target at row ${row}'s expected position`).toBeTruthy()
    }
  })

  it('a wide (differently-supported) battle still matches the live table, not a cached shape', () => {
    const s = state({
      units: {
        s0: { id: 's0', owner: ATTACKER, unitDefId: 'marine', race: 'terran', assist: false },
        s1: { id: 's1', owner: ATTACKER, unitDefId: 'marine', race: 'terran', assist: false },
      },
      skirmishes: [
        skirmish({ supportingUnits: ['s0', 's1'] }), // row 0: opponent (attacker) has 2 supporters
        skirmish(),
      ],
    })
    const table = tableFor(s)
    act(() => useCombatStore.setState(s))
    mount(table)

    const rendered = meshes()
    expect(rendered).toHaveLength(2)
    for (let row = 0; row < 2; row++) {
      const expected = expectedFootprint(table, row)
      expect(rendered.some((m) => Math.abs(m.position[2] - expected.position[2]) < 1e-9)).toBe(true)
    }
  })
})

describe('clicking resolves — the real store, the real action, nothing more', () => {
  it('clicking an unresolved row calls resolveSkirmish(row) and marks it resolved', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    const [first] = meshes()
    act(() => first.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    expect(useCombatStore.getState().resolvedRows).toContain(0)
  })

  it("clicking marks resolved WITHOUT computing a winner, destroying a unit, or changing step — F.5's scope boundary", () => {
    const s = state({
      skirmishes: [
        skirmish({ attackerUnit: 'a0', defenderUnit: 'd0' }),
        skirmish({ attackerUnit: 'a1', defenderUnit: 'd1' }),
      ],
      units: {
        a0: { id: 'a0', owner: ATTACKER, unitDefId: 'marine', race: 'terran', assist: false },
        d0: { id: 'd0', owner: DEFENDER, unitDefId: 'zealot', race: 'protoss', assist: false },
        a1: { id: 'a1', owner: ATTACKER, unitDefId: 'marine', race: 'terran', assist: false },
        d1: { id: 'd1', owner: DEFENDER, unitDefId: 'zealot', race: 'protoss', assist: false },
      },
    })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    const [first] = meshes()
    act(() => first.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))

    const after = useCombatStore.getState()
    expect(after.step).toBe('RESOLVE_SKIRMISHES') // unchanged — no auto-advance, doc 09 §3.5
    expect(after.units.a0).toBeDefined() // no destruction
    expect(after.units.d0).toBeDefined()
    expect(after.skirmishes[0].attackerUnit).toBe('a0') // no winner computed / unit removed
    expect(after.skirmishes[0].defenderUnit).toBe('d0')
  })

  it('a resolved row has no target; the remaining rows still do', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    expect(meshes()).toHaveLength(3)
    act(() => meshes()[0].el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(meshes()).toHaveLength(2)
  })

  it('two clicks on the same target in one gesture do not double-resolve (idempotent, toBe)', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    const [first] = meshes()
    act(() => {
      first.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      first.el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useCombatStore.getState().resolvedRows).toEqual([0])

    // The exact action the click handler invokes: calling it again directly on an already-resolved
    // row is a referentially-unchanged no-op (F.2's own contract, re-verified through this
    // component's own dependency on it).
    const before = useCombatStore.getState()
    useCombatStore.getState().resolveSkirmish(0)
    expect(useCombatStore.getState()).toBe(before)
  })

  it('rows resolve in ANY order, not just 0→n', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    const table = tableFor(s)
    const row2Position = expectedFootprint(table, 2).position
    const row2Mesh = meshes().find((m) => Math.abs(m.position[2] - row2Position[2]) < 1e-9)!
    act(() => row2Mesh.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useCombatStore.getState().resolvedRows).toEqual([2])

    const row0Position = expectedFootprint(table, 0).position
    const row0Mesh = meshes().find((m) => Math.abs(m.position[2] - row0Position[2]) < 1e-9)!
    act(() => row0Mesh.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useCombatStore.getState().resolvedRows).toEqual([2, 0])

    // Row 1 remains unresolved and still has a target.
    expect(meshes()).toHaveLength(1)
    act(() => meshes()[0].el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useCombatStore.getState().resolvedRows.sort()).toEqual([0, 1, 2])
  })

  it('clicking every row in turn leaves resolvedRows.length === rowCount and does not change step', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))

    while (meshes().length > 0) {
      const [next] = meshes()
      act(() => next.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    }

    const after = useCombatStore.getState()
    expect(after.resolvedRows).toHaveLength(after.skirmishes.length)
    expect(after.step).toBe('RESOLVE_SKIRMISHES')
    expect(meshes()).toHaveLength(0)
  })
})

describe('whose-turn is correct despite STALE `awaiting` — the milestone\'s live negative control', () => {
  it('the attacker can still act with `awaiting` deliberately set to the WRONG side', () => {
    // Doc 09 §1.2: `awaiting` is stale throughout RESOLVE_SKIRMISHES — it names whichever side
    // placed cards second in step 6, never the attacker. A naive `state.awaiting === viewerSide`
    // read would get this backwards. `actingBattleSide` returns 'ATTACKER' unconditionally for this
    // step (BattleDecider.java:1186) regardless of what `awaiting` says.
    const s = state({ awaiting: 'DEFENDER' }) // viewer IS the defender — the naive read would say
    // "it's the viewer's turn", which is wrong: the attacker (screen 'opponent') is acting.
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3) // renders anyway — the attacker (opponent screen side) can act
  })

  it('flipping `awaiting` to the OTHER wrong value renders identically (it is never consulted)', () => {
    const s = state({ awaiting: 'ATTACKER' })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3)
  })

  it('flipping `awaiting` to null renders identically too', () => {
    const s = state({ awaiting: null })
    act(() => useCombatStore.setState(s))
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3)
  })
})

describe('the hot-seat seam, flipped (doc 09 §4.3 item 1 — pre-tested here)', () => {
  afterEach(() => {
    vi.doUnmock('./combatTypes')
    vi.resetModules()
  })

  it('with COMBAT_HOTSEAT = false and a viewer who is the DEFENDER (non-actor), no target renders', async () => {
    vi.resetModules()
    vi.doMock('./combatTypes', async (importOriginal) => {
      const actual = await importOriginal<typeof import('./combatTypes')>()
      return { ...actual, COMBAT_HOTSEAT: false }
    })

    const { useCombatStore: freshStore, EMPTY_COMBAT_STATE: freshEmpty } = await import(
      '../../state/combatStore'
    )
    const { combatSlots: freshCombatSlots } = await import('./combatSceneLayout')
    const { CombatSkirmishClickTargets: FreshComponent } = await import(
      './CombatSkirmishClickTargets'
    )

    const s: CombatState = {
      ...freshEmpty,
      open: true,
      attacker: ATTACKER,
      defender: DEFENDER,
      viewer: DEFENDER, // acting side (ATTACKER) is screen 'opponent' — NOT the local viewer
      step: 'RESOLVE_SKIRMISHES',
      skirmishes: [skirmish()],
    }
    act(() => freshStore.setState(s))

    const freshTable = freshCombatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    act(() => {
      root = createRoot(container)
      root.render(<FreshComponent table={freshTable} />)
    })

    expect(container.querySelectorAll('mesh')).toHaveLength(0)
  })

  it('the SAME flip renders for a viewer who IS the attacker (their own local turn)', async () => {
    vi.resetModules()
    vi.doMock('./combatTypes', async (importOriginal) => {
      const actual = await importOriginal<typeof import('./combatTypes')>()
      return { ...actual, COMBAT_HOTSEAT: false }
    })

    const { useCombatStore: freshStore, EMPTY_COMBAT_STATE: freshEmpty } = await import(
      '../../state/combatStore'
    )
    const { combatSlots: freshCombatSlots } = await import('./combatSceneLayout')
    const { CombatSkirmishClickTargets: FreshComponent } = await import(
      './CombatSkirmishClickTargets'
    )

    const s: CombatState = {
      ...freshEmpty,
      open: true,
      attacker: ATTACKER,
      defender: DEFENDER,
      viewer: ATTACKER, // acting side (ATTACKER) IS the local viewer this time
      step: 'RESOLVE_SKIRMISHES',
      skirmishes: [skirmish()],
    }
    act(() => freshStore.setState(s))

    const freshTable = freshCombatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    act(() => {
      root = createRoot(container)
      root.render(<FreshComponent table={freshTable} />)
    })

    expect(container.querySelectorAll('mesh')).toHaveLength(1)
  })
})

// =================================================================================================
// Iteration 9, milestone B.8 (doc 01 §C.5, doc 02 §4.1) — live mode.
//
// APPEND-ONLY section, per this file's own established idiom above — nothing above this line is
// touched. Every fixture below is reproduced locally rather than imported from `liveGestures.test.ts`
// or `CombatDragContext.test.tsx` (both files' own "no cross-file test dependency" rule).
// `matchResolveSkirmish` (`commandBridge.ts`) is a plain `(@type, skirmishIndex)` filter over `legal`
// with no `player`/`index`/`wireView` dependency, so seeding `useLiveStore.legal` directly — with no
// `setProjection`, no `ProjectionIndex` — is enough to drive both `combatAcceptsResolveSkirmish` and
// `submitCombatResolveSkirmish` for real.
// =================================================================================================

function resolveCmd(skirmishIndex: number): Command {
  return { '@type': 'ResolveSkirmish', player: ATTACKER, order: 'o1', skirmishIndex } as unknown as Command
}

/** A session that records every submit and answers ok — this file's own local copy of
 *  `liveGestures.test.ts`'s `recordingSession` helper (no cross-file test dependency). */
function recordingSession() {
  const submit = vi.fn(async (_cmd: Command) => ({ ok: true, events: [] }))
  return { session: { submit } as never, submit }
}

/** All eight `combatStore` mutating actions, spied WITHOUT wrapping — B.8's own acceptance line
 *  ("calls no store action"), the identical shape `CombatDragContext.test.tsx`'s B.2 section uses. */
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

/** Live mode ON + a legal set — the minimal seed every test below shares. */
function seedLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: ATTACKER, mapLive: true })
  useLiveStore.getState().setLegal(legal, 1, ATTACKER)
}

function resetLive(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
  setLiveSession(null)
}

describe('B.8 — live mode: which rows are clickable comes from `legal`, never from `combat.resolvedRows`', () => {
  beforeEach(resetLive)
  afterEach(() => {
    resetLive()
    vi.restoreAllMocks()
  })

  it('a row still offered by the server renders a target even though the LOCAL projection already marks it resolved', () => {
    // The point of this test: a naive port of F.5's own gate would read `combat.resolvedRows` and
    // hide row 1 here. The server disagrees (still offers `ResolveSkirmish` for it), and the server
    // must win — doc 01 §C.5's whole instruction for this milestone.
    const s = state({ resolvedRows: [1] })
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(0), resolveCmd(1)])
    mount(tableFor(s))
    expect(meshes()).toHaveLength(2)
  })

  it('a row absent from `legal` has no target, even though it is NOT in the local resolvedRows', () => {
    const s = state() // resolvedRows: [] locally — every row looks unresolved from the client alone
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(1)]) // the server offers only row 1
    mount(tableFor(s))
    expect(meshes()).toHaveLength(1)
  })

  it('a pending resolution decision blocks EVERY row at once, not just the one being resolved — ' +
    're-verified directly against LegalCommandGenerator.legalResolveSkirmishes (:1470-1486, returns ' +
    'List.of() the instant resolvingSkirmish().isPresent()) and BattleDecider.decideResolveSkirmish ' +
    '(:1188-1190, SkirmishResolutionPending) before writing this gate', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([]) // the server's own answer while a decision is pending: no ResolveSkirmish at all
    mount(tableFor(s))
    expect(meshes()).toHaveLength(0)
  })

  it('a spectator still sees no targets live — canAct/isSpectator gates first, unaffected by the live branch', () => {
    const s = state({ viewer: 'p-nobody', attacker: ATTACKER, defender: DEFENDER })
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(0), resolveCmd(1), resolveCmd(2)])
    mount(tableFor(s))
    expect(meshes()).toHaveLength(0)
  })

  it('mock mode (no active seat) ignores `legal` entirely — the local resolvedRows gate still drives it', () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    // `legal` is populated, but live mode is OFF (no active seat) — must have zero effect.
    useLiveStore.getState().setLegal([], 1, ATTACKER)
    mount(tableFor(s))
    expect(meshes()).toHaveLength(3)
  })

  it("a legal-cache refresh alone (no combatStore/wireView change) updates which rows are clickable — proves the `useLiveLegalSeq()` subscription, not just `combat`'s own", () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(0)])
    mount(tableFor(s))
    expect(meshes()).toHaveLength(1)

    act(() => {
      useLiveStore.getState().setLegal([resolveCmd(0), resolveCmd(1), resolveCmd(2)], 2, ATTACKER)
    })
    expect(meshes()).toHaveLength(3)
  })
})

describe('B.8 — live mode: clicking submits ResolveSkirmish and mutates NOTHING locally', () => {
  beforeEach(resetLive)
  afterEach(() => {
    resetLive()
    vi.restoreAllMocks()
  })

  it('a click submits exactly the server-offered ResolveSkirmish (selected, never built) and calls no combatStore action', async () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    const legal = [resolveCmd(0), resolveCmd(1), resolveCmd(2)]
    seedLive(legal)
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount(tableFor(s))

    const spies = spyOnAllEightCombatStoreActions()
    const [first] = meshes() // row 0, ascending render order
    act(() => first.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(legal[0]) // referential identity — selected, not constructed
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    // No optimistic write: `resolvedRows` is untouched by the click itself (README E2 — only a
    // reseed's `openCombat` writes `combatStore` in live mode).
    expect(useCombatStore.getState().resolvedRows).toEqual([])
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')
  })

  it('clicking every rendered row submits one ResolveSkirmish each, never a store mutation, in whatever order they are clicked', async () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(0), resolveCmd(1), resolveCmd(2)])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount(tableFor(s))
    const spies = spyOnAllEightCombatStoreActions()

    for (const m of meshes()) {
      act(() => m.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    }
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(3)
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  it('a row the server withdrew mid-gesture (a reseed race) degrades SILENTLY on click — no throw, nothing submitted, no store mutation (this is the pre-checked-gesture degrade `liveGestures.ts` documents, not the pending stall)', async () => {
    const s = state()
    act(() => useCombatStore.setState(s))
    seedLive([resolveCmd(0)])
    const { session, submit } = recordingSession()
    setLiveSession(session)
    mount(tableFor(s))
    const spies = spyOnAllEightCombatStoreActions()

    const [first] = meshes()
    // The legal cache moves out from under the already-rendered target — reachable because
    // `useLiveLegalSeq()` re-renders (and hides) the target only on ITS NEXT render, not
    // synchronously with the store write.
    useLiveStore.getState().setLegal([], 2, ATTACKER)
    expect(() => {
      act(() => first.el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    }).not.toThrow()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })
})
