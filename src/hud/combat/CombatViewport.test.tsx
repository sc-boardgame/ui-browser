// @vitest-environment jsdom
/**
 * CombatViewport — the component test doc 07 §5 asks for ("open/close/escape"), and this
 * milestone's guard against doc 08 §8's second named crash class: *"a component gated on a
 * condition that was never true → it never appeared at all"*, which Iteration 7's live smoke run
 * caught and no unit test could see. The first `describe` block below is that guard: it does not
 * just assert the CLOSED path renders nothing (trivial, and the old failure mode besides) — it also
 * mounts the component with the store OPEN and asserts real, structured DOM comes out.
 *
 * ## Why `combatSceneLayout.ts` (A.3) is mocked here
 *
 * `CombatViewport` calls `combatSlots`/`combatCameraDistance`/`combatPanLimit` when open (its own
 * header explains why NOT when closed). This file's job is to prove the SHELL wires those calls
 * and the resulting bands together correctly — not to prove the geometry math is right, which is
 * `combatSceneLayout.test.ts`'s job (A.3) alone, per doc 07 §5's split. Mocking the module here
 * means this test is correct and stable regardless of A.3's own landing order.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// See SetupStaging.test.tsx's own header for why: `@react-three/fiber`'s `<Canvas>` needs a
// `ResizeObserver` + WebGL context jsdom does not have. Every combat child is still a stub today
// (returns `null`), so nothing here actually reaches `Canvas` yet, but this keeps the test stable
// the moment B.3/B.6/etc. land their real content.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

// A.3's geometry is real (landed while this milestone was in progress) but this test's job is to
// prove the SHELL wires it up correctly, not to re-prove the geometry — that is
// `combatSceneLayout.test.ts`'s job alone (doc 07 §5's split). Mocking these three functions keeps
// this file's expectations (e.g. `halfExtentX: 2` below) independent of A.3's own tuning.
vi.mock('./combatSceneLayout', () => ({
  combatSlots: vi.fn((input: { rowCount: number }) => ({
    slots: [],
    rowCount: input.rowCount,
    halfExtentX: 2,
  })),
  combatCameraDistance: vi.fn(() => 7.2),
  combatPanLimit: vi.fn(() => 0),
}))

import { PopLayerProvider } from '../common/PopLayer'
import { CombatViewport } from './CombatViewport'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import type { CombatState } from './combatTypes'

/** A minimal, real-shaped battle — one skirmish, one unit per side, nothing placed. Just enough to
 *  exercise the open path; the fixture proper is E.1's job. */
function battleState(): CombatState {
  return {
    open: true,
    step: 'ASSIGN_SUPPORT',
    awaiting: null,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p1',
    defender: 'p2',
    skirmishes: [
      {
        attackerUnit: 'u1',
        defenderUnit: 'u2',
        supportingUnits: [],
        attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
        defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      },
    ],
    viewer: 'p2',
    units: {
      u1: { id: 'u1', owner: 'p1', unitDefId: 'MARINE', race: 'terran', assist: false },
      u2: { id: 'u2', owner: 'p2', unitDefId: 'ZERGLING', race: 'zerg', assist: false },
    },
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <CombatViewport />
      </PopLayerProvider>,
    )
  })
}

/** Renders the exact same `<PopLayerProvider>` shell WITHOUT `<CombatViewport>` at all, into a
 *  throwaway container. Diffing this against `mount()`'s output is the robust form of "contributes
 *  zero DOM": it doesn't hardcode `PopLayerProvider`'s own incidental markup (the `.hud-pop-layer`
 *  portal-target div it always renders), so it stays correct if that markup ever changes. */
function baselineWithoutCombatViewport(): string {
  const el = document.createElement('div')
  let r: Root | null = null
  act(() => {
    r = createRoot(el)
    r.render(<PopLayerProvider>{null}</PopLayerProvider>)
  })
  const html = el.innerHTML
  act(() => r!.unmount())
  return html
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

describe('CombatViewport — closed path contributes zero DOM (the byte-identical-HudOverlay guarantee)', () => {
  it('renders nothing while combatStore.open is false', () => {
    expect(useCombatStore.getState().open).toBe(false)
    mount()
    // Not just "no .hud-combat" — LITERALLY byte-identical to the same tree without
    // `<CombatViewport>` at all. `HudOverlay` mounts it unconditionally as its last child inside
    // `<PopLayerProvider>`; if this component contributes zero DOM when closed, its addition cannot
    // have changed `HudOverlay`'s rendered output one byte, whatever else that tree contains
    // (doc 07 §3, B.1's acceptance line).
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })

  it('stays empty even once a battle has been seeded but not opened', () => {
    useCombatStore.setState({ ...battleState(), open: false })
    mount()
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })
})

describe('CombatViewport — the open path (doc 08 §8: a component gated on a condition that was never true)', () => {
  it('produces real, structured DOM — not just "does not throw"', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.querySelector('.hud-combat')).not.toBeNull()
    expect(document.querySelector('.hud-combat__chrome')).not.toBeNull()
  })

  it('covers the viewport — the modal panel is placed full-screen (COMBAT_PLACEMENT)', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const panel = document.querySelector<HTMLElement>('.hud-combat-modal')
    expect(panel).not.toBeNull()
    // jsdom (matching real browser CSSOM behaviour) normalizes a unitless `'0'` length to `'0px'`
    // on assignment — `COMBAT_PLACEMENT` itself stores the doc-02-literal `'0'` (`combatLayout.ts`).
    expect(panel!.style.top).toBe('0px')
    expect(panel!.style.left).toBe('0px')
    expect(panel!.style.right).toBe('0px')
    expect(panel!.style.bottom).toBe('0px')
    expect(panel!.style.width).toBe('100vw')
    expect(panel!.style.height).toBe('100vh')
  })

  it('renders all five bands, in order, with band 3 (battlefield) empty apart from its pan gutter', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const bands = [...document.querySelectorAll('.hud-combat__band')]
    expect(bands.map((b) => b.className)).toEqual([
      'hud-combat__band hud-combat__band--header',
      'hud-combat__band hud-combat__band--staging',
      'hud-combat__band hud-combat__band--battlefield',
      'hud-combat__band hud-combat__band--modules',
      'hud-combat__band hud-combat__band--hands',
    ])
    const battlefield = document.querySelector('.hud-combat__band--battlefield')!
    // Genuinely empty in the DOM (doc 02 §2.1) apart from the pan rail's own gutter — which itself
    // renders nothing here since `combatPanLimit` is mocked to 0 and `CombatPanRail` self-gates.
    expect([...battlefield.children].map((c) => c.className)).toEqual(['hud-combat__pan-gutter'])
  })

  it('band 3 carries its min-height floor (COMBAT_BATTLEFIELD_MIN_H_PX = 120)', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const battlefield = document.querySelector<HTMLElement>('.hud-combat__band--battlefield')!
    expect(battlefield.style.minHeight).toBe('120px')
  })

  it('writes exactly the 7-token band-vars budget onto .hud-combat, nothing more', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const root = document.querySelector<HTMLElement>('.hud-combat')!
    const combatVars = Array.from({ length: root.style.length }, (_, i) => root.style[i])
      .filter((prop) => prop.startsWith('--combat-'))
      .sort()
    expect(combatVars).toEqual(
      [
        '--combat-backdrop',
        '--combat-ground',
        '--combat-hands-h',
        '--combat-header-h',
        '--combat-modules-h',
        '--combat-panel-bg',
        '--combat-staging-h',
      ].sort(),
    )
  })
})

describe('CombatViewport — exit path: Escape and × both close; the battlefield does not', () => {
  it('the × close button calls combatStore.close()', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const closeBtn = document.querySelector<HTMLButtonElement>('.hud-modal__close')
    expect(closeBtn).not.toBeNull()
    act(() => closeBtn!.click())
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('Escape closes (dismissOnEscape=true, unlike SetupStaging)', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('a pointerdown on the battlefield band does NOT close the viewport', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const battlefield = document.querySelector('.hud-combat__band--battlefield')!
    act(() => {
      battlefield.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }),
      )
    })
    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
  })

  it('close() preserves the rest of the state — reopening shows the battle as it was left', () => {
    useCombatStore.getState().openCombat(battleState())
    useCombatStore.getState().close()
    expect(useCombatStore.getState().skirmishes).toHaveLength(1)
    expect(useCombatStore.getState().attacker).toBe('p1')
  })
})
