// @vitest-environment jsdom
/**
 * CombatDragContext.test — Iteration 8 wave 2, milestone **K.1** (doc 10 K.1's own acceptance line;
 * doc 09 §3.3's gate table). Supersedes the pre-wave-2 (D.1) suite, which tested one un-phased
 * gesture with `combatDrop.ts` FULLY stubbed.
 *
 * ## Why `combatDrop.ts` is spied, not stubbed, this wave
 *
 * `combatDrop.ts` (F.4) is now a real, thoroughly-tested pure module — phase-aware, with its own
 * exhaustive matrix suite (`combatDrop.test.ts`). Re-testing its release table here would duplicate
 * that file's job. What THIS file owns is the WIRING around it: does `CombatDragContext.tsx` forward
 * the LIVE `CombatState` (never a stale drag-start snapshot), tear down its listeners on every exit
 * path, and route every one of `CombatRelease`'s seven kinds to the correct `combatStore` action?
 *
 * So `combatDrop.ts` is mocked as a SPY wrapping the REAL implementation (`vi.importActual` +
 * `vi.fn(actual.fn)`) — a FULL mock of both exports (never a partial mock of a module other files
 * import transitively), calling the real, phase-aware logic by default. That makes the
 * "phase-dependent miss" tests below genuine integration tests against real geometry/phase logic,
 * while individual tests can still override a single call's return (`mockReturnValueOnce`) to drive a
 * specific HIT `CombatRelease` kind without solving the inverse camera projection for a precise
 * on-screen hit — `combatDrop.test.ts` already owns proving hits land correctly; this file needs only
 * one controlled hit per kind to prove the ROUTING.
 *
 * `combatStore` itself is never mocked: every routing test seeds a real, realistic `CombatState` via
 * `openCombat` and asserts on the RESULTING real state — "driven against the real store" (doc 10
 * K.1's acceptance line), not a spy agreeing with itself.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./combatDrop', async () => {
  const actual = await vi.importActual<typeof import('./combatDrop')>('./combatDrop')
  return {
    candidateSlotsFor: vi.fn(actual.candidateSlotsFor),
    resolveCombatRelease: vi.fn(actual.resolveCombatRelease),
  }
})

import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import { CombatDragProvider } from './CombatDragContext'
import { useCombatDrag } from './combatDragApi'
import type { CombatDragApi } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { cardId } from '../../engine/types'
import type {
  CombatCardDragPayload,
  CombatSkirmish,
  CombatState,
  CombatUnit,
  CombatUnitDragPayload,
} from './combatTypes'

const __dirname = dirname(fileURLToPath(import.meta.url))

// -----------------------------------------------------------------------------------------------
// Fixture helpers — reproduced locally (not imported from `combatDrop.test.ts`/`combatModel.test.ts`)
// so this suite has no cross-file test dependency, the same discipline those two files already use.
// -----------------------------------------------------------------------------------------------

function unit(id: string, owner: string): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist: false }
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

/** `viewer === attacker === 'p1'`, so `ESTABLISH_SKIRMISHES`/`RESOLVE_SKIRMISHES`'s fixed ATTACKER
 *  actor and the viewer screen side coincide, keeping every test's expectations single-threaded. Two
 *  rows: row 0 already has a paired front line, one support and one placed card (something to UNDO);
 *  row 1 is fully empty (something to DO) — H5 discipline, asymmetric occupancy. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p1',
    units: {
      'u-front': unit('u-front', 'p1'),
      'u-staged': unit('u-staged', 'p1'),
      'u-support': unit('u-support', 'p1'),
      'd-staged': unit('d-staged', 'p2'),
    },
    staging: { viewer: ['u-staged'], opponent: ['d-staged'] },
    skirmishes: [
      skirmish({
        attackerUnit: 'u-front',
        defenderUnit: null,
        supportingUnits: ['u-support'],
        attackerCards: { ...emptyCards(), standard: cardId(1) },
      }),
      skirmish(),
    ],
    hands: { viewer: [cardId(2)], opponentCount: 0, opponent: [] },
    ...overrides,
  }
}

const UNIT_STAGED: CombatUnitDragPayload = {
  kind: 'combatUnit',
  unitId: 'u-staged',
  from: { kind: 'staging' },
  unitDefId: 'MARINE',
  color: '#fff',
}
/** Stopgapped front-line origin (G.1's CORRECTION, doc 10 §2.1) — `CombatUnitDragPayload.from` has no
 *  `'frontline'` variant, so a placed front-line unit's drag also carries `{ kind: 'staging' }`. */
const UNIT_FRONT: CombatUnitDragPayload = {
  kind: 'combatUnit',
  unitId: 'u-front',
  from: { kind: 'staging' },
  unitDefId: 'MARINE',
  color: '#fff',
}
const UNIT_SUPPORT: CombatUnitDragPayload = {
  kind: 'combatUnit',
  unitId: 'u-support',
  from: { kind: 'support', row: 0 },
  unitDefId: 'ZERGLING',
  color: '#0f0',
}
const CARD_FROM_HAND: CombatCardDragPayload = {
  kind: 'combatCard',
  cardId: cardId(2),
  from: { kind: 'hand' },
  art: null,
  color: '#00f',
}
const CARD_FROM_SLOT: CombatCardDragPayload = {
  kind: 'combatCard',
  cardId: cardId(1),
  from: { kind: 'slot', row: 0, slot: 'standard' },
  art: null,
  color: '#00f',
}

let container: HTMLDivElement
let root: Root | null = null
let api: CombatDragApi | null = null
let addSpy: ReturnType<typeof vi.spyOn>
let removeSpy: ReturnType<typeof vi.spyOn>

function Harness() {
  api = useCombatDrag()
  return null
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragProvider>
        <Harness />
      </CombatDragProvider>,
    )
  })
}

function callsFor(spy: ReturnType<typeof vi.spyOn>, type: string): number {
  return spy.mock.calls.filter((c: unknown[]) => c[0] === type).length
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  api = null
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
  vi.mocked(candidateSlotsFor).mockClear()
  vi.mocked(resolveCombatRelease).mockClear()
  addSpy = vi.spyOn(window, 'addEventListener')
  removeSpy = vi.spyOn(window, 'removeEventListener')
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  addSpy.mockRestore()
  removeSpy.mockRestore()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
})

describe('CombatDragProvider — start: discrete state flips once, listeners attach once', () => {
  it('startDrag flips combatDragStore.dragging and records the payload (a unit payload)', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(useCombatDragStore.getState().payload).toBe(UNIT_STAGED)
  })

  it('startDrag also accepts a CARD payload — the union\'s second kind, same controller', () => {
    mount()
    act(() => api!.startDrag(CARD_FROM_HAND, 10, 20))
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(useCombatDragStore.getState().payload).toBe(CARD_FROM_HAND)
  })

  it('attaches exactly one pointermove/pointerup/pointercancel window listener', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)
  })
})

describe('CombatDragProvider — move: the pointer ref only, never React/store state', () => {
  it('pointermove writes ONLY combatDragPointer — no combatDragStore write, no hit test', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    const before = useCombatDragStore.getState()
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 111, clientY: 222 }))
    })
    expect(getCombatPointer()).toEqual({ clientX: 111, clientY: 222 })
    expect(useCombatDragStore.getState()).toBe(before) // referentially unchanged
    expect(candidateSlotsFor).not.toHaveBeenCalled()
    expect(resolveCombatRelease).not.toHaveBeenCalled()
  })
})

describe('CombatDragProvider — listener teardown on every exit path (unchanged by K.1)', () => {
  it('removes all three window listeners on pointerup, and a later pointermove is inert', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)

    const before = useCombatDragStore.getState()
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5 })))
    expect(useCombatDragStore.getState()).toBe(before)
  })

  it('removes all three listeners on pointercancel, without a ground/candidate query', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(candidateSlotsFor).not.toHaveBeenCalled()
    expect(useCombatDragStore.getState().dragging).toBe(false)
  })

  it('unmount mid-drag removes all three listeners, resets combatDragStore, and calls NO store action', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    const before = useCombatStore.getState()
    mount()

    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(useCombatDragStore.getState().dragging).toBe(true)

    act(() => {
      root!.unmount()
    })
    root = null

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(useCombatDragStore.getState().dragging).toBe(false)
    expect(useCombatDragStore.getState().payload).toBeNull()
    expect(resolveCombatRelease).not.toHaveBeenCalled()
    // Nothing mid-drag ever touched combatStore — an unmount resolves NOTHING (this file's header).
    expect(useCombatStore.getState()).toBe(before)
  })

  it('unmounting with NO drag in progress removes no pointer listeners (nothing was ever added)', () => {
    mount()
    act(() => {
      root!.unmount()
    })
    root = null
    expect(callsFor(removeSpy, 'pointermove')).toBe(0)
    expect(callsFor(removeSpy, 'pointerup')).toBe(0)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(0)
  })

  it('a re-entrant startDrag — even switching from a UNIT payload to a CARD payload — tears down the ' +
    'stale listeners first; a card drag and a unit drag never both run', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    addSpy.mockClear()
    removeSpy.mockClear()

    act(() => api!.startDrag(CARD_FROM_HAND, 30, 40))

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)
    // Exactly one payload is ever live at a time, and it is the LATEST one.
    expect(useCombatDragStore.getState().payload).toBe(CARD_FROM_HAND)

    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))
  })
})

describe('CombatDragProvider — release recomputes fresh state, not a drag-start snapshot', () => {
  it('a phase change made mid-gesture (after startDrag, before release) is what the release sees', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    mount()

    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    // Confirm mid-flight — the drag's payload was captured at pointerdown, but the STATE passed to
    // combatDrop.ts must be read fresh at release time, not the state `startDrag` closed over.
    act(() => useCombatStore.getState().confirmPhase())
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')

    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 5, clientY: 5 })))

    const lastCall = vi.mocked(resolveCombatRelease).mock.calls.at(-1)!
    const stateArg = lastCall[2] as CombatState
    expect(stateArg.step).toBe('ASSIGN_SUPPORT') // fresh, not the stale ESTABLISH_SKIRMISHES
  })

  it('candidateSlotsFor and resolveCombatRelease are both called with the SAME live state reference', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    const liveState = useCombatStore.getState()
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 5, clientY: 5 })))

    // [Iteration 9, B.1] `candidateSlotsFor` gained a fourth parameter, the gate — this call site
    // (`CombatDragContext.tsx`'s `resolveReleaseAt`) passes mock mode's `(u, s) =>
    // canDropUnitOn(state, u, s)` closure, a fresh function reference each call, hence `any(Function)`.
    expect(candidateSlotsFor).toHaveBeenCalledWith(UNIT_STAGED, expect.any(Object), liveState, expect.any(Function))
    const releaseCall = vi.mocked(resolveCombatRelease).mock.calls.at(-1)!
    expect(releaseCall[0]).toBe(UNIT_STAGED)
    expect(releaseCall[2]).toBe(liveState) // the THIRD arg — same live reference, not a stale one
  })
})

describe('CombatDragProvider — pointercancel: a miss, resolved WITHOUT a ground/candidate query, ' +
  'under the phase-dependent miss table (F.4)', () => {
  it('during ESTABLISH_SKIRMISHES, a placed front-line unit\'s cancel unpairs it — via the REAL store', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    mount()

    act(() => api!.startDrag(UNIT_FRONT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(candidateSlotsFor).not.toHaveBeenCalled()
    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerUnit).toBeNull()
    expect(after.staging.viewer).toContain('u-front')
  })

  it('a GENUINE staging-origin unit\'s cancel during ESTABLISH_SKIRMISHES is a no-op (unpair finds nowhere to remove from)', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    mount()

    const before = useCombatStore.getState()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(useCombatStore.getState()).toBe(before) // referentially unchanged
  })

  it('during ASSIGN_SUPPORT, a support-origin unit\'s cancel unassigns it — via the REAL store', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    act(() => api!.startDrag(UNIT_SUPPORT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    const after = useCombatStore.getState()
    expect(after.skirmishes[0].supportingUnits).not.toContain('u-support')
    expect(after.staging.viewer).toContain('u-support')
  })

  it('during ASSIGN_SUPPORT, a staging-origin unit\'s cancel is a silent no-op (kind: none)', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    const before = useCombatStore.getState()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(useCombatStore.getState()).toBe(before)
  })

  it('during PLACE_COMBAT_CARDS, a slot-origin CARD\'s cancel returns it to the hand — via the REAL store', () => {
    const state = battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    act(() => api!.startDrag(CARD_FROM_SLOT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerCards.standard).toBeNull()
    expect(after.hands.viewer).toContain(cardId(1))
  })

  it('during PLACE_COMBAT_CARDS, a hand-origin CARD\'s cancel is a silent no-op — it never left the hand', () => {
    const state = battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    const before = useCombatStore.getState()
    act(() => api!.startDrag(CARD_FROM_HAND, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('CombatDragProvider — all seven CombatRelease kinds route to the correct combatStore action, ' +
  'driven against the real store', () => {
  it('"pair" calls pairSkirmish and really moves the unit onto the front line', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'pair', unitId: 'u-staged', row: 1 })
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 60 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[1].attackerUnit).toBe('u-staged')
    expect(after.staging.viewer).not.toContain('u-staged')
  })

  it('"unpair" calls unpairSkirmish and really clears the front-line slot', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'unpair', unitId: 'u-front' })
    act(() => api!.startDrag(UNIT_FRONT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerUnit).toBeNull()
    expect(after.staging.viewer).toContain('u-front')
  })

  it('"assign" calls assignSupport and really moves the unit into the row\'s supporters', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'assign', unitId: 'u-staged', row: 1 })
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 60 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[1].supportingUnits).toContain('u-staged')
    expect(after.staging.viewer).not.toContain('u-staged')
  })

  it('"unassign" calls unassignSupport and really returns the unit to staging', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'unassign', unitId: 'u-support' })
    act(() => api!.startDrag(UNIT_SUPPORT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[0].supportingUnits).not.toContain('u-support')
    expect(after.staging.viewer).toContain('u-support')
  })

  it('"placeCard" calls placeCombatCard and really places the card, removing it from the hand', () => {
    const state = battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({
      kind: 'placeCard',
      cardId: cardId(2),
      row: 1,
      slot: 'standard',
    })
    act(() => api!.startDrag(CARD_FROM_HAND, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 60 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[1].attackerCards.standard).toBe(cardId(2))
    expect(after.hands.viewer).not.toContain(cardId(2))
  })

  it('"returnCard" calls unplaceCombatCard and really clears the slot, returning the card to the hand', () => {
    const state = battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'returnCard', row: 0, slot: 'standard' })
    act(() => api!.startDrag(CARD_FROM_SLOT, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerCards.standard).toBeNull()
    expect(after.hands.viewer).toContain(cardId(1))
  })

  it('"none" calls NO combatStore action — the store comes back referentially unchanged', () => {
    const state = battle({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    useCombatStore.getState().openCombat(state)
    mount()

    const before = useCombatStore.getState()
    vi.mocked(resolveCombatRelease).mockReturnValueOnce({ kind: 'none' })
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('CombatDragProvider — the DOM ghost (live-defect pass: units vanish behind the staging ' +
  'panels)', () => {
  /** A fake staging panel — `.hud-combat-staging`, the class `overStagingPanel` (`CombatDragContext.tsx`)
   *  queries live via `document.querySelectorAll`. Appended to `document.body` DIRECTLY, never into
   *  `container`: `createRoot(container).render(...)` clears `container`'s existing children on its
   *  first commit, which would silently wipe a panel appended before `mount()`. Cleaned up by this
   *  describe block's own `afterEach` below, not the shared one. `getBoundingClientRect` is
   *  overridden directly on the instance (jsdom lays out nothing for real), the same technique
   *  `CombatDragGhost.test.tsx`'s `fakeGl` fixture uses for the canvas rect. */
  function appendStagingPanel(rect: { left: number; top: number; width: number; height: number }): void {
    const panel = document.createElement('div')
    panel.className = 'hud-combat-staging'
    panel.getBoundingClientRect = () => new DOMRect(rect.left, rect.top, rect.width, rect.height)
    document.body.appendChild(panel)
  }

  afterEach(() => {
    document.querySelectorAll('.hud-combat-staging').forEach((el) => el.remove())
  })

  function ghostEl(): HTMLElement | null {
    return container.querySelector('.hud-combat-drag-ghost')
  }

  it('renders no DOM ghost node before any drag starts', () => {
    mount()
    expect(ghostEl()).toBeNull()
  })

  it('mounts a DOM ghost node for a UNIT payload, coloured from the payload', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(ghostEl()).not.toBeNull()
    const swatch = container.querySelector<HTMLElement>('.hud-combat-drag-ghost__unit')
    expect(swatch).not.toBeNull()
    expect(swatch!.style.background).not.toBe('')
  })

  it('mounts a DOM ghost node for a CARD payload, keyed off its own art/colour — never a unit swatch', () => {
    mount()
    act(() => api!.startDrag(CARD_FROM_HAND, 10, 20))
    expect(container.querySelector('.hud-combat-drag-ghost__unit')).toBeNull()
    const card = container.querySelector<HTMLElement>('.hud-combat-drag-ghost__card')
    expect(card).not.toBeNull()
    // CARD_FROM_HAND.art is null — the CardMarker-style fallback: colour, no background-image.
    // (`style.background = payload.color` is the `background` SHORTHAND, which resets the
    // `background-image` longhand to its initial value `'none'`, not `''` — jsdom's CSSOM follows
    // the same shorthand-reset rule real browsers do.)
    expect(card!.style.backgroundImage).toBe('none')
    expect(card!.style.background).not.toBe('')
  })

  it('a resolved card art URL is painted as a background-image, not the colour fallback', () => {
    mount()
    const withArt = { ...CARD_FROM_HAND, art: '/assets/cards/card-1.png' }
    act(() => api!.startDrag(withArt, 10, 20))
    const card = container.querySelector<HTMLElement>('.hud-combat-drag-ghost__card')!
    expect(card.style.backgroundImage).toContain('/assets/cards/card-1.png')
  })

  it('tracks the pointer via style.transform on every move — imperative, never React state ' +
    '(the render-count probe)', () => {
    let renderCount = 0
    // A counting wrapper around the provider, the same shape `CombatDragGhost.test.tsx`'s own
    // render-count probe uses — it sees every render `CombatDragProvider`'s subtree causes.
    function Probe() {
      renderCount++
      return (
        <CombatDragProvider>
          <Harness />
        </CombatDragProvider>
      )
    }
    act(() => {
      root = createRoot(container)
      root!.render(<Probe />)
    })
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    const countAfterStart = renderCount
    const el = ghostEl()!

    for (const [x, y] of [[100, 100], [200, 300], [400, 50], [10, 10]]) {
      act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y })))
    }
    expect(el.style.transform).toContain('10px')
    // Four `pointermove`s moved the DOM ghost purely by `style.transform`/`style.visibility` writes —
    // no re-render of the provider (or its subtree) beyond the one `begin()` already caused.
    expect(renderCount).toBe(countAfterStart)
  })

  it('with no staging panel mounted, the DOM ghost stays hidden regardless of pointer position ' +
    '(defensive degrade — a test harness with no CombatChrome, per this file\'s own header)', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50 })))
    expect(ghostEl()!.style.visibility).toBe('hidden')
  })

  it('becomes visible only while the pointer is over a staging panel and hides again once it ' +
    'leaves — battlefield → staging → battlefield, the actual defect, both directions in one gesture', () => {
    appendStagingPanel({ left: 0, top: 0, width: 200, height: 100 })
    mount()
    // Starts well outside the panel — the battlefield half of the gesture.
    act(() => api!.startDrag(UNIT_SUPPORT, 500, 500))
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 500, clientY: 500 })))
    expect(ghostEl()!.style.visibility).toBe('hidden')

    // Crosses INTO the staging panel (battlefield → staging) — the exact release a "drag a placed
    // unit back into staging" gesture ends on.
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50 })))
    expect(ghostEl()!.style.visibility).toBe('visible')

    // Crosses back OUT (staging → battlefield) within the SAME gesture.
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 500, clientY: 500 })))
    expect(ghostEl()!.style.visibility).toBe('hidden')
  })

  it('a drag that STARTS over a staging panel (picking a unit up out of staging) shows the DOM ' +
    'ghost from the first live frame — staging → battlefield\'s own origin', () => {
    appendStagingPanel({ left: 0, top: 0, width: 200, height: 100 })
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 50, 50))
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50 })))
    expect(ghostEl()!.style.visibility).toBe('visible')
  })

  it('the gap BETWEEN the two staging panels is not treated as occluding — only the panels ' +
    'themselves are (`CombatStagingArea.css`: the canvas shows through the gap)', () => {
    appendStagingPanel({ left: 0, top: 0, width: 100, height: 100 })
    appendStagingPanel({ left: 300, top: 0, width: 100, height: 100 })
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 50, 50))
    // Squarely in the gap between the two panels (100..300).
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 50 })))
    expect(ghostEl()!.style.visibility).toBe('hidden')
    // Over the SECOND panel.
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 350, clientY: 50 })))
    expect(ghostEl()!.style.visibility).toBe('visible')
  })

  it('unmounts the DOM ghost node on pointerup', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(ghostEl()).not.toBeNull()
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))
    expect(ghostEl()).toBeNull()
  })

  it('unmounts the DOM ghost node on pointercancel', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(ghostEl()).not.toBeNull()
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))
    expect(ghostEl()).toBeNull()
  })

  it('unmounts the DOM ghost node when the provider itself unmounts mid-drag', () => {
    mount()
    act(() => api!.startDrag(UNIT_STAGED, 10, 20))
    expect(ghostEl()).not.toBeNull()
    act(() => {
      root!.unmount()
    })
    root = null
    expect(container.contains(document.querySelector('.hud-combat-drag-ghost'))).toBe(false)
  })
})

describe('README D2 — registers with neither singleton', () => {
  it('none of this milestone\'s four files IMPORTS cameraRegistry, uiStore, useDragToken, ' +
    'scene/dnd/registry, or live/sceneDrop — checked against actual `import` lines only, since the ' +
    'files\' own header comments legitimately NAME all five while explaining their absence', () => {
    const files = [
      'combatDragApi.ts',
      'CombatDragContext.tsx',
      'combatDragStore.ts',
      'combatDragPointer.ts',
    ]
    const forbidden = [/cameraRegistry/, /uiStore/, /useDragToken/, /scene\/dnd\/registry/, /live\/sceneDrop/]
    for (const file of files) {
      const text = readFileSync(resolve(__dirname, file), 'utf8')
      const importLines = text.match(/^import\b.*$/gm) ?? []
      for (const line of importLines) {
        for (const pattern of forbidden) {
          expect(line).not.toMatch(pattern)
        }
      }
    }
  })
})
