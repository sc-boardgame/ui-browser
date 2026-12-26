// @vitest-environment jsdom
/**
 * CombatViewport — the component test doc 07 §5 asks for ("open/close/escape"), and this
 * milestone's guard against doc 08 §8's second named crash class: *"a component gated on a
 * condition that was never true → it never appeared at all"*, which Iteration 7's live smoke run
 * caught and no unit test could see.
 */
import { BASE_RULESET_EXECUTION } from '../../engine/__fixtures__/baseRuleset.js'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))

// See SetupStaging.test.tsx's own header for why: `@react-three/fiber`'s `<Canvas>` needs a
// `ResizeObserver` + WebGL context jsdom does not have.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { PopLayerProvider } from '../common/PopLayer'
import { CombatViewport } from './CombatViewport'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import type { CombatState } from './combatTypes'
import { cssRule, readCss } from '../common/cssTestkit'

/** A minimal, real-shaped battle — one skirmish, one unit per side, nothing placed. */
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
        attackerCards: {
          standard: null,
          reinforcement: null,
          standardFromDeck: false,
          faceUp: false,
        },
        defenderCards: {
          standard: null,
          reinforcement: null,
          standardFromDeck: false,
          faceUp: false,
        },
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
    resolvedRows: [],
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
    // `HudOverlay` mounts it unconditionally as its last child inside `<PopLayerProvider>`; if
    // this component contributes zero DOM when closed, its addition cannot have changed
    // `HudOverlay`'s rendered output one byte, whatever else that tree contains.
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

  it('every composed child actually renders its own real content — not one silently gated to null', () => {
    // An empty staging area shows nothing, so each side needs a unit in it.
    const staged = battleState()
    useCombatStore.getState().openCombat({
      ...staged,
      units: {
        ...staged.units,
        u3: { id: 'u3', owner: 'p1', unitDefId: 'MARINE', race: 'terran', assist: false },
        u4: { id: 'u4', owner: 'p2', unitDefId: 'ZERGLING', race: 'zerg', assist: false },
      },
      staging: { viewer: ['u4'], opponent: ['u3'] },
    })
    mount()
    expect(document.querySelector('.combat-header')).not.toBeNull()
    expect(document.querySelector('.hud-combat-staging--opponent')).not.toBeNull()
    expect(document.querySelector('.hud-combat-staging--viewer')).not.toBeNull()
    expect(document.querySelector('.combat-board')).not.toBeNull()
    expect(document.querySelector('.hud-combat-hands')).not.toBeNull()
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
    // pin update: '100vh' -> '100dvh'.
    expect(panel!.style.height).toBe('100dvh')
  })

  it('keeps the pan rail away while the whole battle fits on screen', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    expect(document.querySelector('.hud-combat__field')!.children).toHaveLength(0)
  })
})

/**
 * ⭐ The shared `Modal` × is GONE from this viewport (`showClose={false}`) — maintainer: *"there
 * is an unnecessary close button in the top right corner in the combat ui."*
 */
describe('CombatViewport — exit path: Escape and the header button close; the battlefield does not', () => {
  it('renders no × at all — the removed control', () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    expect(document.querySelector('.hud-modal__close')).toBeNull()
  })

  it("the header's always-present Back-to-map button calls combatStore.close()", () => {
    useCombatStore.getState().openCombat(battleState())
    mount()
    const backBtn = document.querySelector<HTMLButtonElement>('.combat-header__back')
    expect(backBtn).not.toBeNull()
    expect(backBtn!.getAttribute('aria-label')).toBe('Back to the map')
    act(() => backBtn!.click())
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
    const battlefield = document.querySelector('.hud-combat__field')!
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

/**
 * As `cardEnlargeStacking.test.tsx` already established for this repo: `vite.config.ts`'s
 * `test.css: false` means an imported `.css` file is never actually applied in a jsdom render (a
 * `getComputedStyle` read returns browser defaults regardless of what the stylesheet says), so
 * no test here can render the tree and assert "the console panel paints above combat" via
 * computed style.
 */
describe('z-index tier source of truth — combat viewport vs. the console panel (live smoke defect)', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
  const consoleCss = readFileSync(
    resolve(__dirname, '..', '..', 'console', 'ConsolePanel.css'),
    'utf8',
  )

  it('the combat viewport modal sits at --z-pop-raised, unchanged', () => {
    expect(combatCss).toMatch(
      /\.hud-modal\.hud-combat-modal\s*{[^}]*z-index:\s*var\(--z-pop-raised\)/,
    )
  })

  it('the console panel sits one tier ABOVE combat — the fix itself', () => {
    expect(consoleCss).toMatch(
      /\.console-panel\s*{[^}]*z-index:\s*calc\(var\(--z-pop-raised\)\s*\+\s*1\)/,
    )
    expect(consoleCss).not.toContain('.console-toggle {') // deleted, not merely unstyled
  })

  it('the console panel stays BELOW --z-pop-blocking — a destructive ConfirmModal still dominates it', () => {
    // Not a literal number comparison (both sides are `calc` expressions over the same shared
    // `--z-hud-pop` root) — the relationship pinned here is that no ACTUAL `z-index` declaration
    // reads `--z-pop-blocking`.
    expect(consoleCss).not.toMatch(/z-index:\s*(?:var|calc)\([^)]*--z-pop-blocking/)
  })
})

describe('CombatViewport.css — the empty chrome never takes a click meant for the battlefield', () => {
  const css = readCss('./CombatViewport.css', import.meta.url)

  it('the overlay lets clicks through, and each panel takes its own back', () => {
    expect(cssRule(css, '.hud-combat__chrome')).toMatch(/pointer-events:\s*none/)
    for (const [file, selector] of [
      ['./CombatHeader.css', '.combat-header > *'],
      ['./CombatStagingArea.css', '.hud-combat-staging'],
      ['./CombatCommands.css', '.combat-commands'],
      ['./CombatHands.css', '.hud-combat-hands__cluster'],
    ]) {
      expect(cssRule(readCss(file!, import.meta.url), selector!), selector).toMatch(
        /pointer-events:\s*auto/,
      )
    }
  })

  it('the battlefield takes the height the panels leave, and the hands stay above a phone’s home bar', () => {
    expect(cssRule(css, '.hud-combat__field')).toMatch(/flex:\s*1 1 0/)
    expect(cssRule(css, '.hud-combat__hands')).toMatch(/var\(--safe-bottom\)/)
  })
})

// ── E.1: the viewport is MOUNTED so it can be OPENED ──
// The acceptance line this block exists for: *"the hook runs while `open === false` — asserted
// by opening the viewport from a frame with the store closed."* Everything above proves the
// closed path contributes zero DOM; nothing above proves the closed path still OBSERVES.

import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'

const E1_ATTACKER = 'pA'
const E1_DEFENDER = 'pD'

const e1Entry = <K, V>(key: K, value: V) => ({ key, value })

/** A real-shaped wire view whose TOP frame is a `BattleFrame` — the thing the server pushes the
 *  moment a Mobilize lands in an enemy-held area. `battle: false` drops it (battle concluded). */
function e1Wire(battle = true): unknown {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    order: { owner: E1_ATTACKER, type: 'MOBILIZE', special: false, index: 0 },
    planet: 'tarsonis',
    areaIndex: 1,
    attacker: E1_ATTACKER,
    defender: E1_DEFENDER,
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  const execution = {
    '@kind': 'ExecutionFrame',
    current: E1_ATTACKER,
    revealed: null,
    ...BASE_RULESET_EXECUTION,
  }
  const attUnit = { owner: E1_ATTACKER, type: 'terran_marine', index: 0 }
  const defUnit = { owner: E1_DEFENDER, type: 'zerg_zergling', index: 0 }
  return {
    player: E1_ATTACKER,
    state: {
      flow: { stack: battle ? [frame] : [execution] },
      players: [
        e1Entry(E1_ATTACKER, { id: E1_ATTACKER, faction: 'RAYNOR', hand: [], moduleCounts: [] }),
        e1Entry(E1_DEFENDER, { id: E1_DEFENDER, faction: 'KERRIGAN', hand: [], moduleCounts: [] }),
      ],
      units: [
        e1Entry(attUnit, { id: attUnit, planet: 'tarsonis', areaIndex: 1 }),
        e1Entry(defUnit, { id: defUnit, planet: 'tarsonis', areaIndex: 1 }),
      ],
      routes: [],
    },
    handSizes: [e1Entry(E1_DEFENDER, 3)],
  }
}

function e1Index(): ProjectionIndex {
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

function seedLiveBattle(battle = true): void {
  useConsoleStore.setState({ activeSeat: E1_ATTACKER, mapLive: true })
  useLiveStore.getState().setProjection(e1Wire(battle) as never, e1Index())
}

describe('CombatViewport mounts useCombatLifecycle — E.1', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
  })

  afterEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
  })

  it('THE HOOK RUNS WHILE open === false: a frame opens the viewport from a CLOSED store', () => {
    // Deliberately the hostile starting point: the store is closed, so `CombatViewport` renders
    // `null` and contributes no DOM at all. If the observer were mounted behind `open`, or the
    // component were gated in `HudOverlay`, nothing below could ever happen.
    expect(useCombatStore.getState().open).toBe(false)
    seedLiveBattle()

    mount()

    expect(useCombatStore.getState().open).toBe(true)
    expect(useCombatStore.getState().attacker).toBe(E1_ATTACKER)
    // …and the viewport really appeared, not merely a store flag.
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
  })

  it('reseeds in place on a second frame, and LATCHES (stays open) when the battle concludes', () => {
    seedLiveBattle()
    mount()
    expect(useCombatStore.getState().open).toBe(true)

    act(() => {
      useLiveStore.getState().setProjection(e1Wire() as never, e1Index())
    })
    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()

    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })
    // The fix: still open, still showing the modal, with the last real content untouched.
    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(useCombatStore.getState().attacker).toBe(E1_ATTACKER)
  })

  it('MOCK mode with the identical wire state: still zero DOM, still closed (byte-identical)', () => {
    useConsoleStore.setState({ activeSeat: E1_ATTACKER, mapLive: false })
    useLiveStore.getState().setProjection(e1Wire() as never, e1Index())

    mount()

    expect(useCombatStore.getState().open).toBe(false)
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })

  it('with NO session connected at all, the closed path is byte-identical — the E.1 snapshot', () => {
    expect(useLiveStore.getState().wireView).toBeNull()
    mount()
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })
})

// ── The terminal latch: a concluded battle stays open until dismissed ──
// See `live/liveReact.ts`'s `useCombatLifecycle` for the full citation of the engine cascade
// (`Decider.runAutoTransitions`, steps 7-9's auto-transitions) that makes "close on the frame
// leaving the stack" a live crash class rather than a nicety.

describe('CombatViewport — the terminal latch: a concluded battle stays open (this task)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
  })

  afterEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
  })

  it('shows an honest "concluded" indication once the battle leaves the stack — no fabricated outcome', () => {
    seedLiveBattle()
    mount()
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    // Not shown before the battle concludes.
    expect(document.body.textContent).not.toMatch(/The battle is over/)

    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })

    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.body.textContent).toMatch(/The battle is over/)
    // Nothing invented: still exactly the attacker/defender the last REAL reseed wrote. There is no
    // `BattleOutcome`/revealed-card content anywhere on `CombatState` for this hook to have shown
    // even if it wanted to (`projectBattle`'s own header — the event stream is the only place that
    // exists, and this component never reads it).
    expect(useCombatStore.getState().attacker).toBe(E1_ATTACKER)
    expect(useCombatStore.getState().defender).toBe(E1_DEFENDER)
  })

  it('the player can dismiss the latched viewport, and it stays dismissed on a further no-battle reseed', () => {
    seedLiveBattle()
    mount()
    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })
    expect(useCombatStore.getState().open).toBe(true)

    // Dismissal on the LATCHED path goes through the affordance that was designed for it —
    // `CombatCommands`' "Leave combat area", calling the same `combatStore.close` — so this test
    // now proves the thing the × was standing in for: a concluded battle is still dismissible,
    // by a control the player can actually see, and it must be, or the terminal latch would trap
    // them.
    expect(document.querySelector('.hud-modal__close')).toBeNull()
    const closeBtn = document.querySelector<HTMLButtonElement>('.combat-commands__button--primary')
    expect(closeBtn).not.toBeNull()
    act(() => closeBtn!.click())
    expect(useCombatStore.getState().open).toBe(false)
    expect(document.querySelector('.hud-combat-modal')).toBeNull()

    // A further reseed that still carries no battle must not reopen it.
    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })
    expect(useCombatStore.getState().open).toBe(false)
    expect(document.querySelector('.hud-combat-modal')).toBeNull()
  })

  it('a NEW battle after a dismissed, concluded one opens normally — the latch does not swallow it', () => {
    seedLiveBattle()
    mount()
    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })
    // ⭐ [The combat-hand unification task] The latched viewport's own exit, not the removed ×.
    const closeBtn = document.querySelector<HTMLButtonElement>('.combat-commands__button--primary')!
    expect(closeBtn).not.toBeNull()
    act(() => closeBtn.click())
    expect(useCombatStore.getState().open).toBe(false)

    // A genuinely new battle frame lands.
    act(() => {
      useLiveStore.getState().setProjection(e1Wire(true) as never, e1Index())
    })

    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.body.textContent).not.toMatch(/The battle is over/)
  })

  it('a frame with no battle that was never preceded by one does not open anything (no latch either)', () => {
    useConsoleStore.setState({ activeSeat: E1_ATTACKER, mapLive: true })
    useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    mount()
    expect(useCombatStore.getState().open).toBe(false)
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })
})

// ── The retreat: the viewport steps aside for the MAP (retreat task) ──
// `decideRetreat` ends in `concludeBattle` in the same call (`BattleDecider.java:2430`), so
// answering a retreat is what makes the frame vanish; and `useCombatLifecycle` latches only when
// a frame leaves the wire while `combatStore.open` was already `true`. The difference now is
// only WHAT drives the hide: the obligation itself, rather than a button press.
import { setLiveSession } from '../../live/sessionRegistry'
import { useRetreatPickerStore } from '../../live/hud/retreatPickerStore'

/** Is the viewport currently stepped aside? The class is the mechanism — see `CombatViewport.css`
 *  §4 — and `vite.config.ts`'s `test.css: false` means jsdom applies no stylesheet, so the class is
 *  what a DOM test can honestly assert. The CSS TEXT behind it is pinned separately below. */
function viewportHidden(): boolean {
  return (
    document.querySelector('.hud-combat-modal')?.classList.contains('hud-combat-modal--picking') ??
    false
  )
}

const R1_RETREAT = {
  '@type': 'Retreat',
  player: E1_ATTACKER,
  order: { owner: E1_ATTACKER, type: 'MOBILIZE', special: false, index: 0 },
  units: [{ owner: E1_ATTACKER, type: 'terran_marine', index: 0 }],
  route: null,
  destAreaIndex: 2,
} as never

describe('CombatViewport — a retreat owed steps the viewport aside for the map (retreat task)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    useRetreatPickerStore.getState().close()
    setLiveSession(null)
  })

  afterEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    useRetreatPickerStore.getState().close()
    setLiveSession(null)
  })

  it('⭐ NO destination-choosing control exists in the combat UI any more — the whole ask', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([R1_RETREAT], 1, E1_ATTACKER)
    })
    mount()
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.querySelector('.hud-combat-retreat__btn')).toBeNull()
    expect(document.querySelector('.hud-combat__retreat-pick')).toBeNull()
    // …and nothing else clickable snuck in to replace them. The notice is `role="status"` only.
    const notice = document.querySelector('.hud-combat__retreat-notice')
    expect(notice).not.toBeNull()
    expect(notice!.querySelectorAll('button, a, [role="button"], input')).toHaveLength(0)
    expect(notice!.getAttribute('role')).toBe('status')
  })

  it('⭐ hides the viewport while the retreat is owed, so the map underneath is reachable', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([R1_RETREAT], 1, E1_ATTACKER)
    })
    mount()
    expect(viewportHidden()).toBe(true)
  })

  it('⭐⭐ …but NEVER closes it: `open` stays true the whole time, which is what keeps the latch armed', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([R1_RETREAT], 1, E1_ATTACKER)
    })
    mount()
    expect(viewportHidden()).toBe(true)
    // The single fact the whole design rests on. A viewport that had CLOSED here would be closed at
    // the instant `decideRetreat` concluded the battle, and the player would be shown nothing at all
    // about how it ended.
    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat')).not.toBeNull()
  })

  it('the notice is mounted OUTSIDE .hud-combat — the subtree the hide makes invisible', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([R1_RETREAT], 1, E1_ATTACKER)
    })
    mount()
    const notice = document.querySelector('.hud-combat__retreat-notice')!
    expect(notice.closest('.hud-combat')).toBeNull()
    expect(notice.closest('.hud-combat-modal')).not.toBeNull()
  })

  it('adds nothing and hides nothing when no retreat is offered — the ordinary state', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([], 1, E1_ATTACKER)
    })
    mount()
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.querySelector('.hud-combat__retreat-notice')).toBeNull()
    expect(viewportHidden()).toBe(false)
    expect(document.querySelector('.hud-combat-modal')!.className).toBe(
      'hud-modal hud-combat-modal',
    )
  })

  it('⭐ un-hides on its own when the offer goes — no flag to disarm, unlike the deleted pick', () => {
    seedLiveBattle()
    act(() => {
      useLiveStore.getState().setLegal([R1_RETREAT], 1, E1_ATTACKER)
    })
    mount()
    expect(viewportHidden()).toBe(true)
    // The reseed that answers the retreat empties `legal`. The predicate is a pure read of it, so
    // the viewport comes back with nobody clicking anything — and, crucially, with no armed flag
    // able to outlive its offer and open the NEXT battle pre-hidden.
    act(() => {
      useLiveStore.getState().setLegal([], 2, E1_ATTACKER)
    })
    expect(viewportHidden()).toBe(false)
    expect(document.querySelector('.hud-combat__retreat-notice')).toBeNull()
  })

  it('a spectator is never hidden out of the battle for an obligation that is not theirs', () => {
    seedLiveBattle()
    act(() => {
      // A spectator's own `legal` is empty by construction (`legalRetreats` returns nothing to a
      // player who is not the pending side), which is exactly why the gate needs no seat comparison.
      useLiveStore.getState().setLegal([], 1, E1_ATTACKER)
    })
    mount()
    expect(viewportHidden()).toBe(false)
  })
})

/**
 * The CSS behind the hide, pinned as TEXT — same technique and same reason as the z-index and
 * pointer-events blocks above: `vite.config.ts`'s `test.css: false` means jsdom applies no
 * stylesheet, so a computed-style assertion could not catch a regression here.
 */
describe('the hide mechanism, as shipped CSS (retreat task)', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
  const noticeCss = readFileSync(resolve(__dirname, 'CombatRetreatNotice.css'), 'utf8')
  const pickingRule =
    /\.hud-modal\.hud-combat-modal--picking\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''

  it('the picking modal stops intercepting — pointer-events: none, so the map beneath is clickable', () => {
    expect(pickingRule).toMatch(/pointer-events:\s*none/)
  })

  it('the viewport body is `visibility: hidden`, NOT `display: none` and NOT merely `opacity: 0`', () => {
    // `visibility: hidden` is the load-bearing choice: it makes every descendant un-hit-testable
    // regardless of its own `pointer-events: auto` — which `.hud-combat__commands`,
    // `.hud-combat-hands` and `.hud-combat-modules` all set.
    expect(combatCss).toMatch(
      /\.hud-combat-modal--picking\s+\.hud-combat\s*{[^}]*visibility:\s*hidden/,
    )
    expect(combatCss).not.toMatch(
      /\.hud-combat-modal--picking\s+\.hud-combat\s*{[^}]*display:\s*none/,
    )
  })

  it('nothing in the picking rules touches `open`-equivalent chrome — the panel is neutralised, not removed', () => {
    expect(pickingRule).toMatch(/background:\s*none/)
    expect(pickingRule).not.toMatch(/display:\s*none/)
  })

  it('⭐ the notice paints through the neutralised panel, but does NOT take the pointer back', () => {
    // `visibility: visible` is what keeps it painted while its ancestor is hidden. The deleted pick
    // bar also set `pointer-events: auto` here, because it carried Cancel; the notice deliberately
    // does NOT — it has nothing to click, and staying transparent is what stops it intercepting a
    // map drag aimed underneath it, which is now the only way to answer the retreat it describes.
    expect(noticeCss).toMatch(/\.hud-combat__retreat-notice\s*{[^}]*visibility:\s*visible/)
    expect(noticeCss).toMatch(/\.hud-combat__retreat-notice\s*{[^}]*pointer-events:\s*none/)
  })

  it('the notice takes no band flow space either — H7, `combatSceneLayout.ts` is frozen', () => {
    expect(noticeCss).toMatch(/\.hud-combat__retreat-notice\s*{[^}]*position:\s*absolute/)
  })
})
