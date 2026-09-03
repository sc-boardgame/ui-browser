// @vitest-environment jsdom
/**
 * CombatViewport — the component test doc 07 §5 asks for ("open/close/escape"), and this
 * milestone's guard against doc 08 §8's second named crash class: *"a component gated on a
 * condition that was never true → it never appeared at all"*, which Iteration 7's live smoke run
 * caught and no unit test could see. The first `describe` block below is that guard: it does not
 * just assert the CLOSED path renders nothing (trivial, and the old failure mode besides) — it also
 * mounts the component with the store OPEN and asserts real, structured DOM comes out.
 *
 * ## `combatSceneLayout.ts` (A.3) is used FOR REAL here, not mocked
 *
 * An earlier version of this file mocked `combatSlots`/`combatCameraDistance`/`combatPanLimit` with
 * three hand-picked stubs. That broke the moment B.4's `CombatBackdrop` (a real child of `CombatScene`
 * now that Wave 2 is fully landed) reached for a fourth export, `CARD_W`, from the same module: a
 * PARTIAL `vi.mock` replaces the whole module namespace, so any import the mock doesn't list becomes
 * `undefined` — which is a hard ESM load error, not a graceful `undefined`, and took the entire test
 * file down to 0 collected tests. A.3's module is real, fast (no THREE, no React) and pure, so there
 * is no reason to mock it at all: every assertion below either doesn't depend on the exact geometry
 * (the shell/band structure, the exit path) or is written against the fixture's actual, real
 * `combatPanLimit` result rather than an invented one. Re-proving the GEOMETRY itself is still
 * `combatSceneLayout.test.ts`'s job alone (doc 07 §5's split) — this file only proves the shell wires
 * whatever that module returns into the right places.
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
// `ResizeObserver` + WebGL context jsdom does not have. `CombatScene` (B.3, real now) renders a real
// `<Canvas>`; stubbing it to `null` means nothing inside it (the 3D battlefield content) mounts in
// jsdom, which is correct — this file only exercises the DOM chrome, never the WebGL scene.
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
import {
  COMBAT_BATTLEFIELD_MIN_H_PX,
  COMBAT_HANDS_H,
  COMBAT_HEADER_H,
  COMBAT_MODULES_H,
  COMBAT_STAGING_H,
} from './combatLayout'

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

  it('every composed child actually renders its own real content — not one silently gated to null', () => {
    // Now that Wave 2 is fully landed, every band's content is a REAL component (CombatHeader,
    // CombatStagingArea × 2, CombatModulesStrip × 2, CombatHands), not a `return null` stub. This is
    // the direct check for doc 08 §8's crash class at the COMPOSITION level: it would fail if any one
    // of the five ever regressed to rendering nothing for a perfectly ordinary battle, even though
    // `CombatChrome`'s own wrapper divs (checked above) would still be present either way.
    //
    // [Staging-disappears task] `battleState()` stages nothing, and a staging panel with nothing
    // staged now legitimately renders `null` — so this composition check has to hand each side a
    // staged unit to still be asking its original question ("is the child WIRED", not "does the child
    // have content today"). The deliberate `null` is a separate, directly-owned contract, pinned in
    // `CombatStagingArea.test.tsx`; conflating the two here would let a genuinely unwired panel hide
    // behind the new empty-state rule.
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
    expect(document.querySelector('.hud-combat-header')).not.toBeNull()
    expect(document.querySelector('.hud-combat-staging--opponent')).not.toBeNull()
    expect(document.querySelector('.hud-combat-staging--viewer')).not.toBeNull()
    expect(document.querySelector('.hud-combat-modules--opponent')).not.toBeNull()
    expect(document.querySelector('.hud-combat-modules--viewer')).not.toBeNull()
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
    // Iteration 13, M1 pin update (docs/agents/tasks/iteration13/04-milestones.md §6's "change it
    // in its own commit with the reason stated"): '100vh' -> '100dvh'. This panel is a FILL to
    // the true bottom edge (a full-screen modal), not a proportion, so it takes `dvh` under
    // 02-platform-foundations.md §1.2's rule ("dvh for anything that must reach the bottom edge,
    // vh for anything that is a proportion"). The combat band heights are NOT part of this
    // change and stay `vh` deliberately — making them dynamic would re-derive the battlefield
    // projection mid-drag every time the address bar slides (hazard H6).
    expect(panel!.style.height).toBe('100dvh')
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
    // Genuinely empty in the DOM (doc 02 §2.1) apart from the pan rail's OWN gutter div, which
    // `CombatChrome` always renders. Whatever `CombatPanRail` itself does with the real
    // `combatPanLimit` (it self-gates to `null` for this tiny one-row, no-supporter fixture, since
    // the whole battlefield already fits — see the next `it`) happens INSIDE that div, so this
    // assertion — checking only the battlefield band's direct children — holds regardless.
    expect([...battlefield.children].map((c) => c.className)).toEqual(['hud-combat__pan-gutter'])
  })

  it('the real combatPanLimit for this tiny fixture is 0, so the pan rail itself renders nothing', () => {
    // The direct, non-mocked check that band 3's gutter really is empty end-to-end, not just
    // "whatever CombatPanRail decides to do with a stub". One skirmish, no supporters on either
    // side — the smallest possible battle — comfortably fits the default viewport, so
    // `combatPanLimit` is 0 and `CombatPanRail` (`limit <= 0`) returns `null` for real.
    useCombatStore.getState().openCombat(battleState())
    mount()
    const gutter = document.querySelector('.hud-combat__pan-gutter')!
    expect(gutter.children).toHaveLength(0)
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

/**
 * ⭐ [The combat-hand unification task] The shared `Modal` × is GONE from this viewport
 * (`showClose={false}`) — maintainer: *"there is an unnecessary close button in the top right
 * corner in the combat ui."*
 *
 * This describe block used to open with *"the × close button calls combatStore.close()"*. That test
 * is not weakened or deleted, it is REPOINTED, because the thing it actually guarded is "this
 * viewport has a working button that closes it", and it still does — `CombatHeader`'s "Back to map",
 * band 1, top LEFT, documented in its own header as *always present*, calling the identical
 * `useCombatStore.getState().close()`. Two further exits are asserted elsewhere in this file and are
 * unaffected: Escape (immediately below) and, once a battle latches,
 * `CombatCommands`' "Leave combat area" (the terminal-latch block, which now drives every one of its
 * dismissals through that button rather than through the ×). The × was a fourth control for the same
 * one action, and — per `CombatViewport.css`'s own deleted comment — one that had to be given an
 * explicit z-index just to be clickable at all, because the opaque header painted over it.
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
    const backBtn = document.querySelector<HTMLButtonElement>('.hud-combat-header__back')
    expect(backBtn).not.toBeNull()
    expect(backBtn!.getAttribute('aria-label')).toBe('Back to map')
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

/**
 * Pins the live-smoke fix: opening combat completely hid the dev/live console panel, because
 * `ConsolePanel.css` sat at the ordinary `--z-hud-pop` panel baseline (40) while `.hud-combat-modal`
 * sits at `--z-pop-raised` (45) — see the CORRECTION block in
 * `docs/agents/tasks/iteration8/02-viewport-shell-and-layout.md` §5 for the full account.
 *
 * As `cardEnlargeStacking.test.tsx` already established for this repo: `vite.config.ts`'s
 * `test.css: false` means an imported `.css` file is never actually applied in a jsdom render (a
 * `getComputedStyle` read returns browser defaults regardless of what the stylesheet says), so no
 * test here can render the tree and assert "the console panel paints above combat" via computed
 * style. What CAN be pinned, the same way that file does: the actual shipped CSS text, so a future
 * edit that quietly re-collapses the console panel back onto an ordinary tier — or moves combat
 * without moving the console panel to match — fails this suite instead of shipping silently.
 */
describe('z-index tier source of truth — combat viewport vs. the console panel (live smoke defect)', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
  const consoleCss = readFileSync(resolve(__dirname, '..', '..', 'console', 'ConsolePanel.css'), 'utf8')

  it('the combat viewport modal sits at --z-pop-raised, unchanged', () => {
    expect(combatCss).toMatch(/\.hud-modal\.hud-combat-modal\s*{[^}]*z-index:\s*var\(--z-pop-raised\)/)
  })

  it('the console panel sits one tier ABOVE combat — the fix itself', () => {
    // > **CORRECTION (console button moved to the menu).** This row used to require the same tier
    // > on `.console-toggle` as well. That screen-edge tab is gone — its opener is now the top-bar
    // > menu's "Open Console" item — so the pin is the panel alone. The live defect this guards is
    // > unchanged and is entirely about the PANEL: combat covered it, and a console you cannot read
    // > during a battle is the thing doc 07 §7 step 14 forbids. (The toggle needed the same tier
    // > only so it could be *clicked* over combat; a menu item in `TopBar` has never been in
    // > combat's way.)
    expect(consoleCss).toMatch(
      /\.console-panel\s*{[^}]*z-index:\s*calc\(var\(--z-pop-raised\)\s*\+\s*1\)/,
    )
    expect(consoleCss).not.toContain('.console-toggle {') // deleted, not merely unstyled
  })

  it('the console panel stays BELOW --z-pop-blocking — a destructive ConfirmModal still dominates it', () => {
    // Not a literal number comparison (both sides are `calc()` expressions over the same shared
    // `--z-hud-pop` root) — the relationship pinned here is that no ACTUAL `z-index` declaration
    // reads `--z-pop-blocking`. Deliberately narrower than "the string doesn't appear anywhere in
    // the file": this file's own comments legitimately name `--z-pop-blocking` in prose (to explain
    // why the console stays under it) AND, pre-existing and unrelated, name FactionPicker's literal
    // `z-index: 35` — a naive whole-file substring/`[^;]+` scan trips on both. Matching the CSS
    // shape a real declaration actually takes (`z-index: var(...)` / `calc(...)`) is what a comment
    // can't accidentally produce. So `<ConfirmModal>`'s own, already-pinned `--z-pop-blocking` tier
    // (`cardEnlargeStacking.test.tsx`) still wins over the console exactly as before this fix, for
    // exactly the reason doc 02 §5 gives: a destructive confirm must never be obscured by a
    // merely-informational dev panel.
    expect(consoleCss).not.toMatch(/z-index:\s*(?:var|calc)\([^)]*--z-pop-blocking/)
  })
})

/**
 * Pins `test-audit.md` §4.2's WEAK-graded defect (doc 10 §3.2, folded into **W2.0**): band 3's
 * `pointer-events: none` pass-through was asserted by NO test, so a regression there — or in the
 * two more `pointer-events: none` bands item 7 adds — would silently break every drag in a real
 * browser while the suite stayed green. Same `readFileSync` + regex technique as the z-index block
 * above, for the same reason: `vite.config.ts`'s `test.css: false` means jsdom never applies these
 * rules, so no computed-style assertion could catch a regression here either.
 */
describe('pointer-events source of truth — the click-through chain (doc 10 §3.2, item 7)', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
  const modulesCss = readFileSync(resolve(__dirname, 'CombatModulesStrip.css'), 'utf8')
  const handsCss = readFileSync(resolve(__dirname, 'CombatHands.css'), 'utf8')
  // [Staging-disappears task] Band 2's own content wrapper, the `auto` half of its new
  // click-through pair — the same relationship `modulesCss`/`handsCss` above already carry.
  const stagingCss = readFileSync(resolve(__dirname, 'CombatStagingArea.css'), 'utf8')

  it('the chrome overlay is pointer-events: none — the map/canvas convention', () => {
    expect(combatCss).toMatch(/\.hud-combat__chrome\s*{[^}]*pointer-events:\s*none/)
  })

  it('every band is pointer-events: auto by default (the base .hud-combat__band rule)', () => {
    expect(combatCss).toMatch(/\.hud-combat__band\s*{[^}]*pointer-events:\s*auto/)
  })

  it('band 3 (battlefield) overrides back to none — the empty DOM click-throughs to the canvas', () => {
    expect(combatCss).toMatch(/\.hud-combat__band--battlefield\s*{[^}]*pointer-events:\s*none/)
  })

  it('item 7: bands 4 and 5 are now ALSO pointer-events: none on the band container, with no background', () => {
    const modulesRule = /\.hud-combat__band--modules\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''
    const handsRule = /\.hud-combat__band--hands\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''
    expect(modulesRule).toMatch(/pointer-events:\s*none/)
    expect(handsRule).toMatch(/pointer-events:\s*none/)
    expect(modulesRule).not.toMatch(/background/)
    expect(handsRule).not.toMatch(/background/)
  })

  it('item 7: each band\'s own CONTENT wrapper re-enables pointer-events: auto, so its controls still receive input', () => {
    expect(modulesCss).toMatch(/\.hud-combat-modules\s*{[^}]*pointer-events:\s*auto/)
    expect(handsCss).toMatch(/\.hud-combat-hands\s*{[^}]*pointer-events:\s*auto/)
  })

  // [Staging-disappears task] Was: "band 2 (staging) is untouched by item 7 — still no
  // pointer-events override". Item 7 skipped band 2 because band 2 always had two opaque panels
  // filling it, so there was nothing to click through TO. `CombatStagingArea.tsx` now renders `null`
  // for a side with nothing staged (the maintainer's "the staging areas should disappear when all
  // units are placed"), so band 2's 21vh can be entirely empty for most of a battle — and an empty
  // `pointer-events: auto` band would go on swallowing clicks aimed at the farthest skirmish row
  // beneath it. Band 2 now joins the item-7 chain on exactly the terms bands 4/5 are pinned on above.
  it('band 2 (staging) now joins the item-7 chain — none on the container, auto on the panel itself', () => {
    const stagingRule = /\.hud-combat__band--staging\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''
    expect(stagingRule).toMatch(/pointer-events:\s*none/)
    // H7: the band still keeps its own height. The camera fit is solved against this band column's
    // geometry, so hiding the PANELS must never collapse the BAND.
    expect(stagingRule).toMatch(/flex-basis:\s*var\(--combat-staging-h\)/)
    expect(stagingCss).toMatch(/\.hud-combat-staging\s*{[^}]*pointer-events:\s*auto/)
  })
})

/**
 * **H7**, made mechanical (doc 10 §0, §2.7). `COMBAT_CAMERA_DISTANCE_BASE`, `COMBAT_AIM_Z`,
 * `COMBAT_DISTANCE_ROW_BACKOFF` and `BACKDROP_SETBACK` (`combatSceneLayout.ts`, frozen this wave)
 * were numerically re-solved against the MEASURED band-3 window `0.271…0.651` of canvas height —
 * `0.651` is band 4's own top edge, i.e. it is a direct function of the four band-height constants
 * below PLUS band 3's own flex rule. Change any one of them and that edge moves, silently
 * invalidating the fit. This pins both halves so a future change fails the suite, not a screenshot:
 * the literal VALUES in `combatLayout.ts` (so nobody quietly retunes the source of truth) and the
 * shipped CSS TEXT that consumes them (so nobody quietly re-wires the CSS to ignore it, or changes
 * band 3's own flex/min-height rule instead of touching a band height directly).
 */
describe('band-height pin — H7, the camera fit is solved against band 4\'s top edge', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')

  it('the four band-height constants have not moved from the values H7 was solved against', () => {
    expect(COMBAT_HEADER_H).toBe('clamp(44px, 7vh, 64px)')
    expect(COMBAT_STAGING_H).toBe('21vh')
    expect(COMBAT_MODULES_H).toBe('10vh')
    expect(COMBAT_HANDS_H).toBe('15vh')
    expect(COMBAT_BATTLEFIELD_MIN_H_PX).toBe(120)
  })

  it('every band still sizes itself from the matching custom property, not a literal', () => {
    expect(combatCss).toMatch(/\.hud-combat__band--header\s*{[^}]*flex-basis:\s*var\(--combat-header-h\)/)
    expect(combatCss).toMatch(
      /\.hud-combat__band--staging\s*{[^}]*flex-basis:\s*var\(--combat-staging-h\)/,
    )
    expect(combatCss).toMatch(
      /\.hud-combat__band--modules\s*{[^}]*flex-basis:\s*var\(--combat-modules-h\)/,
    )
    expect(combatCss).toMatch(/\.hud-combat__band--hands\s*{[^}]*flex-basis:\s*var\(--combat-hands-h\)/)
  })

  it('band 3 (battlefield) still takes the REMAINDER — flex: 1 1 auto, not a fixed share', () => {
    const rule = /\.hud-combat__band--battlefield\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''
    expect(rule).toMatch(/flex:\s*1\s+1\s+auto/)
    expect(rule).not.toMatch(/flex-basis/)
  })

  it("band 3's min-height floor is still the hand-mirrored 120px, matching COMBAT_BATTLEFIELD_MIN_H_PX", () => {
    const rule = /\.hud-combat__band--battlefield\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''
    const match = /min-height:\s*(\d+)px/.exec(rule)
    expect(match).not.toBeNull()
    expect(Number(match?.[1])).toBe(COMBAT_BATTLEFIELD_MIN_H_PX)
  })
})

// ── E.1: the viewport is MOUNTED so it can be OPENED (iteration9 doc 02 §E, milestone E.1) ────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.
//
// The acceptance line this block exists for: *"the hook runs while `open === false` — asserted by
// opening the viewport from a frame with the store closed."* Everything above proves the closed
// path contributes zero DOM; nothing above proves the closed path still OBSERVES. That distinction
// is doc 08 §8's second crash class — a component gated on a condition that was never true — and
// this repo has shipped it before.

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
  const execution = { '@kind': 'ExecutionFrame', current: E1_ATTACKER, revealed: null, ...BASE_RULESET_EXECUTION }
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
    // Pinned the OLD (defective) close-on-conclusion behaviour until this task. The terminal-latch
    // fix: a battle leaving the wire no longer closes the viewport — see `useCombatLifecycle`'s own
    // CORRECTION in `live/liveReact.ts` for the full citation of the engine cascade that made the
    // old behaviour dangerous (the player's own final-resolve click could make the window vanish).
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
    // `HudOverlay` mounts this component unconditionally as its last child; a byte-identical
    // closed subtree is what makes that mount free for every player who is not in a battle.
    expect(useLiveStore.getState().wireView).toBeNull()
    mount()
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })
})

// ── The terminal latch (this task): a concluded battle stays open until dismissed ──────────────
// APPEND-ONLY section — own describe block, nothing above this line touched (the one exception,
// noted at its own callsite above, is updating the E.1 block's "closes when concludes" assertion —
// that assertion pinned exactly the defect this task fixes, so leaving it in place would mean the
// green bar was still asserting the bug). See `live/liveReact.ts`'s `useCombatLifecycle` for the
// full citation of the engine cascade (`Decider.runAutoTransitions`, steps 7-9's auto-transitions)
// that makes "close on the frame leaving the stack" a live crash class rather than a nicety.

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
    expect(document.body.textContent).not.toMatch(/concluded/i)

    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })

    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    expect(document.body.textContent).toMatch(/concluded/i)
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

    // ⭐ [The combat-hand unification task] Was the shared `Modal` ×, which this viewport no longer
    // renders. Dismissal on the LATCHED path goes through the affordance that was designed for it —
    // `CombatCommands`' "Leave combat area", calling the same `combatStore.close()` — so this test
    // now proves the thing the × was standing in for: a concluded battle is still dismissible, by a
    // control the player can actually see, and it must be, or the terminal latch would trap them.
    expect(document.querySelector('.hud-modal__close')).toBeNull()
    const closeBtn = document.querySelector<HTMLButtonElement>('.hud-combat-commands__leave')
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
    const closeBtn = document.querySelector<HTMLButtonElement>('.hud-combat-commands__leave')!
    expect(closeBtn).not.toBeNull()
    act(() => closeBtn.click())
    expect(useCombatStore.getState().open).toBe(false)

    // A genuinely new battle frame lands.
    act(() => {
      useLiveStore.getState().setProjection(e1Wire(true) as never, e1Index())
    })

    expect(useCombatStore.getState().open).toBe(true)
    expect(document.querySelector('.hud-combat-modal')).not.toBeNull()
    // The PREVIOUS battle's concluded banner is gone — a fresh frame clears the latch.
    expect(document.body.textContent).not.toMatch(/concluded/i)
  })

  it('a frame with no battle that was never preceded by one does not open anything (no latch either)', () => {
    useConsoleStore.setState({ activeSeat: E1_ATTACKER, mapLive: true })
    useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    mount()
    expect(useCombatStore.getState().open).toBe(false)
    expect(container.innerHTML).toBe(baselineWithoutCombatViewport())
  })

  // The end-to-end proof that `concluded` actually reaches the button area through
  // `<CombatChrome/>` — `CombatCommands.test.tsx`'s own block exercises the prop directly; this is
  // the wiring itself, driven by a real `useCombatLifecycle()` latch rather than a passed-in prop.
  it('the button area shows "Leave combat area" once latched, and it closes the SAME store the ×/Escape path does', () => {
    seedLiveBattle()
    mount()
    // Not shown before the battle concludes — the ordinary turn bar is up instead.
    expect(document.querySelector('.hud-combat-commands__leave')).toBeNull()

    act(() => {
      useLiveStore.getState().setProjection(e1Wire(false) as never, e1Index())
    })

    const leaveBtn = document.querySelector<HTMLButtonElement>('.hud-combat-commands__leave')
    expect(leaveBtn).not.toBeNull()
    expect(leaveBtn?.textContent).toBe('Leave combat area')
    // No stale skirmish-progress line alongside it.
    expect(document.querySelector('.hud-combat-commands__resolve-count')).toBeNull()

    act(() => leaveBtn!.click())
    expect(useCombatStore.getState().open).toBe(false)
    expect(document.querySelector('.hud-combat-modal')).toBeNull()
  })
})

// ── The retreat: the viewport steps aside for the MAP (retreat task) ──────────────────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.
//
// This REPLACES two older sections, "The retreat handoff (R.1)" and "The destination pick HIDES the
// viewport (R.2)". Both were built around an affordance that no longer exists:
//
//   R.1  `[Choose where to retreat]` → a chooser of destination rows.
//   R.2  the same button → armed a pick, lighting up clickable areas on the board.
//
// The maintainer: *"When retreating units there still is the option IN the combat ui to select where
// to retreat to — remove that! Retreating should only be happening via the map (drag and drop)."*
// So the button, the pick flag, `scene/map/RetreatDestinationMarkers.tsx` and the whole
// `liveGestures` pick section are deleted, and with them every test that drove them.
//
// ⚠⚠ What survives from R.1 unchanged, and is the most important thing in this file: **the terminal
// latch must survive a retreat.** `decideRetreat` ends in `concludeBattle` in the same call
// (`BattleDecider.java:2430`), so answering a retreat is what makes the frame vanish; and
// `useCombatLifecycle` latches only when a frame leaves the wire while `combatStore.open` was
// already `true`. That is why the viewport HIDES and never CLOSES while a retreat is owed — doc 02
// §F.4's option (a), "stop opening the viewport until the obligation clears", would be closed at
// exactly the instant the frame vanished: no latch, no final position, and no battle marker left to
// reopen from. The difference now is only WHAT drives the hide: the obligation itself, rather than a
// button press. `open` is `true` on the way in, `true` throughout, and `true` when the retreat's own
// response concludes the battle.
import { setLiveSession } from '../../live/sessionRegistry'
import { useRetreatPickerStore } from '../../live/hud/retreatPickerStore'

/** Is the viewport currently stepped aside? The class is the mechanism — see `CombatViewport.css`
 *  §4 — and `vite.config.ts`'s `test.css: false` means jsdom applies no stylesheet, so the class is
 *  what a DOM test can honestly assert. The CSS TEXT behind it is pinned separately below. */
function viewportHidden(): boolean {
  return document.querySelector('.hud-combat-modal')?.classList.contains('hud-combat-modal--picking') ?? false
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
    // The two surfaces that used to answer "where to": R.1's button and R.2's pick bar.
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
    expect(document.querySelector('.hud-combat-modal')!.className).toBe('hud-modal hud-combat-modal')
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
 * stylesheet, so a computed-style assertion could not catch a regression here. What these guard is
 * the difference between "the class is applied" (asserted in the DOM tests above) and "the class
 * does something", which is exactly where a silent regression would live.
 */
describe('the hide mechanism, as shipped CSS (retreat task)', () => {
  const combatCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')
  const noticeCss = readFileSync(resolve(__dirname, 'CombatRetreatNotice.css'), 'utf8')
  const pickingRule = /\.hud-modal\.hud-combat-modal--picking\s*{([^}]*)}/.exec(combatCss)?.[1] ?? ''

  it('the picking modal stops intercepting — pointer-events: none, so the map beneath is clickable', () => {
    expect(pickingRule).toMatch(/pointer-events:\s*none/)
  })

  it('the viewport body is `visibility: hidden`, NOT `display: none` and NOT merely `opacity: 0`', () => {
    // `visibility: hidden` is the load-bearing choice: it makes every descendant un-hit-testable
    // regardless of its own `pointer-events: auto` — which `.hud-combat__commands`,
    // `.hud-combat-hands` and `.hud-combat-modules` all set. `opacity: 0` would leave every one of
    // them still swallowing clicks meant for the board — including, now, the retreat DRAG itself;
    // `display: none` would tear down layout (and, for the `<Canvas>`, risk a context loss) for no
    // gain.
    expect(combatCss).toMatch(
      /\.hud-combat-modal--picking\s+\.hud-combat\s*{[^}]*visibility:\s*hidden/,
    )
    expect(combatCss).not.toMatch(/\.hud-combat-modal--picking\s+\.hud-combat\s*{[^}]*display:\s*none/)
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
