// @vitest-environment jsdom
/**
 * CombatCommands.test.tsx — milestone J.1 (doc 10 §2.9, item 9).
 *
 * What this file proves, each pinned to an acceptance line from doc 10's J.1 row:
 *  - A confirm affordance appears for turns 1-5 with phase-appropriate labelling, and NOT during
 *    turn 6 — an `it.each` over all six acting turns of doc 09 §1.3's table, not one representative
 *    case, including the two turns (1 and 6) where `EXAMPLE_BATTLE`-style fixtures ship a
 *    DELIBERATELY STALE `awaiting` (doc 09 §1.2) — a naive `awaiting`-read would name the DEFENDER
 *    on both; this proves the bar always names the ATTACKER there instead.
 *  - Confirm is disabled with F.1's stated reason for each of the three incomplete predicates, and
 *    enabled the instant each is satisfied.
 *  - **The D4 line**: clicking Confirm while disabled never calls `confirmPhase()` (the store's own
 *    state is referentially unchanged — nothing was `set`), but calling `confirmPhase()` directly,
 *    bypassing the button, always succeeds even on the SAME incomplete phase — the gate is in this
 *    component, never in the store.
 *  - Clicking Confirm through all five confirmable turns, driven through the real component and the
 *    real store, lands on `RESOLVE_SKIRMISHES`.
 *  - The bar takes zero flex height: `.hud-combat__commands` is `position: absolute` (own CSS,
 *    text-checked), band 3's frozen `flex: 1 1 auto` rule is untouched (H7, cross-checked against
 *    `CombatViewport.css`, a file this milestone does not own or edit), and the bar's rendered DOM
 *    node is a direct sibling of the band containers, never nested inside one.
 *  - H4: this file's own source never imports `sc-console/core` — see the CORRECTION on that
 *    describe block for why its second, stronger assertion had to go.
 *
 * [Iteration 10, S.3] Everything above the "LIVE MODE" divider near the bottom is MOCK mode
 * (`useIsLiveMode()` is false with no active seat) and is unchanged by that milestone. The blocks
 * below the divider add: step 2's Pass affordance (without which live combat cannot begin at all),
 * the live Confirm submit, and the `legal`-keyed stall banner.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CardId, PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { CombatCommands } from './CombatCommands'
import { CombatChrome } from './CombatChrome'
import { COMBAT_STEP6_FIRST_PLACER } from './combatTypes'
import type { CombatBattleSide, CombatBattleStep, CombatCardPlacement, CombatSkirmish, CombatState } from './combatTypes'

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

function emptyPlacement(): CombatCardPlacement {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function emptySkirmish(): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyPlacement(),
    defenderCards: emptyPlacement(),
  }
}

/** A fully-paired, fully-carded, nothing-in-staging two-row battle — complete for EVERY phase's
 *  predicate simultaneously, so a walk through all five Confirm presses never trips over a disabled
 *  button. `confirmPhase()` never re-checks completeness (D4) and never touches `skirmishes`/
 *  `staging`, so this stays complete across every transition without re-seeding. */
function completeSkirmish(n: number): CombatSkirmish {
  return {
    attackerUnit: `a${n}`,
    defenderUnit: `d${n}`,
    supportingUnits: [],
    attackerCards: { ...emptyPlacement(), standard: (100 + n) as CardId },
    defenderCards: { ...emptyPlacement(), standard: (200 + n) as CardId },
  }
}

/** Viewer is the DEFENDER, matching `EXAMPLE_BATTLE`'s own deliberate choice (doc 06 §3 / D3) — the
 *  attacker sits on the LEFT (`opponent`), which is what makes turn 1 exercise the previously-weak
 *  branch. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [emptySkirmish(), emptySkirmish()],
    resolvedRows: [],
    ...overrides,
  }
}

function completeBattle(overrides: Partial<CombatState> = {}): CombatState {
  return battle({
    skirmishes: [completeSkirmish(1), completeSkirmish(2)],
    staging: { viewer: [], opponent: [] },
    ...overrides,
  })
}

let container: HTMLDivElement
let root: Root | null = null

function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [player('p-attacker', 'Tassadar'), player('p-defender', 'Arcturus')],
  }))
})

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container.remove()
})

function statusText(): string | null {
  return container.querySelector('.hud-combat-commands__status')?.textContent ?? null
}

function confirmButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__confirm')
}

function resolveCountText(): string | null {
  return container.querySelector('.hud-combat-commands__resolve-count')?.textContent ?? null
}

function reasonText(): string | null {
  return container.querySelector('.hud-combat-commands__reason')?.textContent ?? null
}

// -----------------------------------------------------------------------------------------------
// doc 09 §1.3's six acting turns, verbatim — including the two deliberately-stale-`awaiting` rows
// -----------------------------------------------------------------------------------------------

interface TurnCase {
  turn: number
  step: CombatBattleStep
  awaiting: CombatBattleSide | null
  expectedBattleSide: CombatBattleSide
  expectedPlayerName: string
  task: string
  hasConfirm: boolean
  confirmLabel?: string
}

const TURNS: TurnCase[] = [
  {
    turn: 1,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: 'DEFENDER', // deliberately stale (doc 09 §1.2) — a naive read would say DEFENDER
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'pair front-line units',
    hasConfirm: true,
    confirmLabel: 'Confirm pairings',
  },
  {
    turn: 2,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'ATTACKER',
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'assign supporting units',
    hasConfirm: true,
    confirmLabel: 'Confirm support',
  },
  {
    turn: 3,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'DEFENDER',
    expectedBattleSide: 'DEFENDER',
    expectedPlayerName: 'Arcturus',
    task: 'assign supporting units',
    hasConfirm: true,
    confirmLabel: 'Confirm support',
  },
  {
    turn: 4,
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'ATTACKER',
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'place combat cards',
    hasConfirm: true,
    confirmLabel: 'Confirm cards',
  },
  {
    turn: 5,
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'DEFENDER',
    expectedBattleSide: 'DEFENDER',
    expectedPlayerName: 'Arcturus',
    task: 'place combat cards',
    hasConfirm: true,
    confirmLabel: 'Confirm cards',
  },
  {
    turn: 6,
    step: 'RESOLVE_SKIRMISHES',
    awaiting: 'DEFENDER', // deliberately stale (doc 09 §1.2) — a naive read would say DEFENDER
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'resolve skirmishes',
    hasConfirm: false,
  },
]

describe('the six acting turns (doc 09 §1.3) — actor, label, and confirm presence', () => {
  it.each(TURNS)(
    'turn $turn ($step, awaiting=$awaiting): names the $expectedBattleSide, shows "$task"',
    (tc) => {
      useCombatStore.setState(completeBattle({ step: tc.step, awaiting: tc.awaiting }))
      mount(<CombatCommands />)

      expect(statusText()).toBe(`${tc.expectedBattleSide === 'ATTACKER' ? 'Attacker' : 'Defender'} (${tc.expectedPlayerName}): ${tc.task}`)

      if (tc.hasConfirm) {
        const btn = confirmButton()
        expect(btn).not.toBeNull()
        expect(btn?.textContent).toBe(tc.confirmLabel)
        expect(container.querySelector('.hud-combat-commands__resolve-count')).toBeNull()
      } else {
        expect(confirmButton()).toBeNull()
        expect(resolveCountText()).not.toBeNull()
      }
    },
  )

  it('turn 6 shows "All skirmishes resolved" once every row is resolved', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0, 1] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('All skirmishes resolved')
  })

  it('turn 6 shows a partial count while some rows remain', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
  })
})

// -----------------------------------------------------------------------------------------------
// Confirm disabled-with-a-reason, one describe per F.1 predicate (doc 10 J.1's three worked
// examples), each flipping at exactly the boundary.
// -----------------------------------------------------------------------------------------------

describe('Confirm is disabled with a reason when the phase is incomplete, per F.1 predicate', () => {
  it('ESTABLISH_SKIRMISHES: "N of M rows still unpaired"', () => {
    useCombatStore.setState(
      battle({
        step: 'ESTABLISH_SKIRMISHES',
        skirmishes: [completeSkirmish(1), { ...emptySkirmish(), attackerUnit: 'a2' }],
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 of 2 rows still unpaired')

    act(() => {
      useCombatStore.setState((s) => ({
        skirmishes: s.skirmishes.map((sk, i) => (i === 1 ? { ...sk, defenderUnit: 'd2' } : sk)),
      }))
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('ASSIGN_SUPPORT (attacker turn, left/opponent panel): "N units still in the staging area"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'ASSIGN_SUPPORT',
        awaiting: 'ATTACKER',
        staging: { viewer: [], opponent: ['u1'] },
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 unit still in the staging area')

    act(() => {
      useCombatStore.setState({ staging: { viewer: [], opponent: [] } })
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('ASSIGN_SUPPORT (defender turn, right/viewer panel): "N units still in the staging area", pluralised', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'ASSIGN_SUPPORT',
        awaiting: 'DEFENDER',
        staging: { viewer: ['u2', 'u3'], opponent: [] },
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('2 units still in the staging area')
  })

  it('PLACE_COMBAT_CARDS: "N row(s) still need(s) a card"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'ATTACKER',
        skirmishes: [
          completeSkirmish(1),
          { ...completeSkirmish(2), attackerCards: emptyPlacement() },
        ],
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 row still needs a card')

    act(() => {
      useCombatStore.setState((s) => ({
        skirmishes: s.skirmishes.map((sk, i) =>
          i === 1 ? { ...sk, attackerCards: { ...emptyPlacement(), standard: 102 as CardId } } : sk,
        ),
      }))
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('PLACE_COMBAT_CARDS (defender side, both rows missing): reason pluralises to "rows"/"need"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'DEFENDER',
        skirmishes: [
          { ...completeSkirmish(1), defenderCards: emptyPlacement() },
          { ...completeSkirmish(2), defenderCards: emptyPlacement() },
        ],
      }),
    )
    mount(<CombatCommands />)
    expect(reasonText()).toBe('2 rows still need a card')
  })
})

// -----------------------------------------------------------------------------------------------
// The D4 line: disabled-in-the-UI vs. permitted-by-the-store.
// -----------------------------------------------------------------------------------------------

describe('D4: the gate is in the UI, not the store', () => {
  it('clicking Confirm while disabled never calls confirmPhase — the store is untouched', () => {
    useCombatStore.setState(
      battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [emptySkirmish(), emptySkirmish()] }),
    )
    mount(<CombatCommands />)
    const btn = confirmButton()
    expect(btn?.disabled).toBe(true)

    const before = useCombatStore.getState()
    act(() => btn?.click())
    // No `set()` call happened at all — the whole store snapshot is referentially the SAME object,
    // the same `toBe` discipline this store's other actions are tested with.
    expect(useCombatStore.getState()).toBe(before)
    expect(useCombatStore.getState().step).toBe('ESTABLISH_SKIRMISHES')
  })

  it('confirmPhase() called directly on the SAME incomplete phase still succeeds — the store permits it', () => {
    useCombatStore.setState(
      battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [emptySkirmish(), emptySkirmish()] }),
    )
    // Bypasses the component/button entirely.
    useCombatStore.getState().confirmPhase()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('ATTACKER')
  })

  it('clicking Confirm while ENABLED does call confirmPhase and advances the store', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    const btn = confirmButton()
    expect(btn?.disabled).toBe(false)
    act(() => btn?.click())
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
  })
})

// -----------------------------------------------------------------------------------------------
// The full walk: five real Confirm clicks, through the real component and the real store, land on
// RESOLVE_SKIRMISHES — doc 09 §3.4's transition table, driven end to end.
// -----------------------------------------------------------------------------------------------

describe('driving all five confirmable turns through the real component', () => {
  it('lands the store in RESOLVE_SKIRMISHES', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)

    function clickConfirm(): void {
      const btn = confirmButton()
      expect(btn).not.toBeNull()
      expect(btn?.disabled).toBe(false)
      act(() => btn?.click())
    }

    // Turn 1: ESTABLISH_SKIRMISHES -> ASSIGN_SUPPORT, awaiting ATTACKER.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('ATTACKER')

    // Turn 2: ASSIGN_SUPPORT (attacker) -> awaiting DEFENDER, step unchanged.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('DEFENDER')

    // Turn 3: ASSIGN_SUPPORT (defender) -> PLACE_COMBAT_CARDS, awaiting the first placer.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('PLACE_COMBAT_CARDS')
    expect(useCombatStore.getState().awaiting).toBe(COMBAT_STEP6_FIRST_PLACER)

    // Turn 4: PLACE_COMBAT_CARDS (first placer) -> awaiting the other side, step unchanged.
    const otherPlacer: CombatBattleSide = COMBAT_STEP6_FIRST_PLACER === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('PLACE_COMBAT_CARDS')
    expect(useCombatStore.getState().awaiting).toBe(otherPlacer)

    // Turn 5: PLACE_COMBAT_CARDS (second placer) -> RESOLVE_SKIRMISHES.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')

    // No Confirm at turn 6 — a resolve count instead.
    expect(confirmButton()).toBeNull()
    expect(resolveCountText()).toBe('0 of 2 skirmishes resolved')
  })
})

// -----------------------------------------------------------------------------------------------
// Interaction gating: a spectator (viewer is neither attacker nor defender) gets no Confirm
// affordance at all — not a disabled button — while the status line and turn-6 resolved count
// (read-only information) render exactly as they do for a participant.
// -----------------------------------------------------------------------------------------------

describe('interaction gating: a spectator gets no Confirm affordance', () => {
  function spectatorBattle(overrides: Partial<CombatState> = {}): CombatState {
    return completeBattle({ viewer: 'p-spectator', ...overrides })
  }

  it.each(TURNS.filter((t) => t.hasConfirm))(
    'turn $turn ($step): no Confirm button for a spectator, though the status line still names the real actor',
    (tc) => {
      useCombatStore.setState(spectatorBattle({ step: tc.step, awaiting: tc.awaiting }))
      mount(<CombatCommands />)
      expect(confirmButton()).toBeNull()
      expect(reasonText()).toBeNull()
      // Still information, not an affordance: the status line is unchanged from the participant case.
      expect(statusText()).toBe(`${tc.expectedBattleSide === 'ATTACKER' ? 'Attacker' : 'Defender'} (${tc.expectedPlayerName}): ${tc.task}`)
    },
  )

  it('a spectator sees no Confirm even when the phase is complete (not merely disabled)', () => {
    useCombatStore.setState(spectatorBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    expect(confirmButton()).toBeNull()
  })

  it('a spectator still sees the turn-6 resolved-row count — read-only information, not gated', () => {
    useCombatStore.setState(
      spectatorBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
    expect(confirmButton()).toBeNull()
  })

  it('a spectator cannot advance the store: no button exists to click, and the store stays untouched', () => {
    useCombatStore.setState(spectatorBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    const before = useCombatStore.getState()
    expect(confirmButton()).toBeNull()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('a genuine participant (attacker or defender viewer) is unaffected: Confirm still renders', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-defender' }))
    mount(<CombatCommands />)
    expect(confirmButton()).not.toBeNull()
  })
})

// -----------------------------------------------------------------------------------------------
// H7: zero flow space — the bar floats, it is not a sixth band.
// -----------------------------------------------------------------------------------------------

describe('H7: the bar takes no flow space', () => {
  const ownCss = readFileSync(resolve(__dirname, 'CombatCommands.css'), 'utf8')
  // CombatViewport.css is FROZEN this wave and NOT owned by J.1 — read-only, to prove this
  // milestone did not perturb band 3's flex rule, never edited from this file.
  const viewportCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')

  it('.hud-combat__commands is position: absolute in its own stylesheet', () => {
    expect(ownCss).toMatch(/\.hud-combat__commands\s*{[^}]*position:\s*absolute/)
  })

  it('band 3 still takes the remainder — flex: 1 1 auto, untouched by this milestone', () => {
    const rule = /\.hud-combat__band--battlefield\s*{([^}]*)}/.exec(viewportCss)?.[1] ?? ''
    expect(rule).toMatch(/flex:\s*1\s+1\s+auto/)
  })

  it("the four band-height custom properties are still declared exactly as combatLayout.ts sets them", () => {
    expect(viewportCss).toMatch(/\.hud-combat__band--header\s*{[^}]*flex-basis:\s*var\(--combat-header-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--staging\s*{[^}]*flex-basis:\s*var\(--combat-staging-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--modules\s*{[^}]*flex-basis:\s*var\(--combat-modules-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--hands\s*{[^}]*flex-basis:\s*var\(--combat-hands-h\)/)
  })

  it('renders as a SIBLING of the band containers, never nested inside one', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatChrome panLimit={0} concluded={false} />)

    const commands = container.querySelector('.hud-combat__commands')
    expect(commands).not.toBeNull()
    // Its parent is the chrome root itself, not any `.hud-combat__band*` container.
    expect(commands?.parentElement?.className).toBe('hud-combat__chrome')

    // Band 3's own container is unaffected: still exactly the two classes CombatChrome.tsx (frozen,
    // not owned by J.1) hard-codes, with no new descendant class from this milestone.
    const battlefieldBand = container.querySelector('.hud-combat__band--battlefield')
    expect(battlefieldBand?.className).toBe('hud-combat__band hud-combat__band--battlefield')
  })
})

// -----------------------------------------------------------------------------------------------
// H4: the import boundary, checked at the source-text level (the automatic
// `live/importBoundary.test.ts` case for this file covers the same ground structurally; this is a
// belt-and-suspenders text check local to the milestone that made the reuse-vs-sibling call).
// -----------------------------------------------------------------------------------------------

/**
 * ### ⚠ CORRECTION (Iteration 10, S.3) — the second assertion here was stronger than the real rule
 *
 * This block used to assert *"does not import anything under `src/live/**`"*, and S.3 had to delete
 * it. **That assertion never matched the repo's actual boundary.**
 * `src/live/importBoundary.test.ts`'s own trailing note is explicit: *"`src/scene/**` and
 * `src/hud/**` now import `src/live/**` … the `scene/hud → live` arrow is INTENTIONALLY allowed (it
 * is how the map reaches the bridge without touching `sc-console/core`). The only forbidden edge for
 * scene/hud remains a DIRECT `sc-console/core` import."* Two files in this very directory already
 * take that arrow (`CombatViewport.tsx` → `useCombatLifecycle`, `CombatDragContext.tsx` → the eight
 * `submitCombat*` functions), so the assertion was a milestone-local overreach that happened to hold
 * only while this bar had no live behaviour at all.
 *
 * The rule that DOES exist — no direct `sc-console/core` import — is asserted below, unchanged, and
 * is also covered structurally by `importBoundary.test.ts`'s own per-file case for this file. The
 * H4 reuse-vs-sibling argument in `CombatCommands.tsx`'s header is untouched by this: this is still
 * a sibling of `live/hud/CommandsArea.tsx`, not an extraction of it, for all four of the reasons
 * that header lists.
 */
describe('H4: no sc-console/core import (the boundary that actually exists)', () => {
  const source = readFileSync(resolve(__dirname, 'CombatCommands.tsx'), 'utf8')

  it('does not import sc-console/core', () => {
    expect(source).not.toMatch(/from\s+['"]sc-console\/core['"]/)
  })

  /**
   * ### ⚠ CORRECTION (start-of-battle abilities task) — a live-local STORE is not a live component
   *
   * This assertion used to allow exactly `liveGestures`/`liveReact`/`commandBridge` and nothing
   * else, and its stated reason was the right one: never `live/hud/**`, *"which would be reusing
   * the very component the header argues is not reusable"* (`live/hud/CommandsArea.tsx`). That
   * reason is about a COMPONENT — which is what this test's own name says — and the allowlist was
   * a proxy for it that happened to hold while nothing else was needed.
   *
   * Step 2's Confirm/Cancel pair needs one more thing: `live/hud/startOfBattleAbilityStore`, the
   * tiny zustand slice holding which ability tile is selected. It is shared with
   * `hud/combat/CombatStartOfBattleAbilities.tsx` precisely so the two surfaces cannot disagree
   * about what Confirm would submit, and it is data, not UI: no JSX, no React import, no CSS.
   *
   * The precedent is already shipped: `hud/event/EventCardTray.tsx` takes exactly this edge to
   * `live/hud/eventCardPlayStore` for exactly this reason (see that store's own header, which
   * argues at length why the STORE stays in `live/hud/` while its component had to move to
   * `hud/**`). So the rule is narrowed to what it always meant — a `*Store` module is allowed, a
   * component is not — rather than the store being relocated to dodge a proxy.
   */
  it('reaches live/** only through the gesture/hook layer or a live-local store, never a live overlay component', () => {
    const liveImports = [...source.matchAll(/from\s+['"][^'"]*\/live\/([^'"]+)['"]/g)].map((m) => m[1]!)
    expect(liveImports.length).toBeGreaterThan(0)
    const BRIDGE_LAYER = ['liveGestures', 'liveReact', 'commandBridge']
    for (const spec of liveImports) {
      const isBridgeLayer = BRIDGE_LAYER.includes(spec)
      const isLiveLocalStore = /(^|\/)[a-zA-Z]+Store$/.test(spec)
      expect(isBridgeLayer || isLiveLocalStore, spec).toBe(true)
    }
  })

  it('imports no live COMPONENT — the rule the assertion above is a narrowing of', () => {
    // The thing actually forbidden: a `.tsx` under `live/hud/**`. `CommandsArea` is the named case
    // (`CombatCommands.tsx`'s H4 header gives four reasons it cannot be reused here), but the rule
    // is general — this bar composes no live overlay component, only values.
    expect(source).not.toMatch(/from\s+['"][^'"]*\/live\/hud\/[A-Z][^'"]*['"]/)
  })
})

// -----------------------------------------------------------------------------------------------
// [Iteration 10, S.3] LIVE MODE — step 2's Pass, the live Confirm submit, and the stall banner.
//
// Everything above this line is MOCK mode (`useIsLiveMode()` is false with no active seat) and is
// unchanged by this milestone: not one assertion above was edited except the H4 block's own
// CORRECTION. These blocks turn live mode on explicitly and turn it off again afterwards.
// -----------------------------------------------------------------------------------------------

import { vi } from 'vitest'
import type { Command, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useLiveToastStore } from '../../live/hud/liveToasts'

const anyOrder = { owner: 'p-attacker', type: 'MOBILIZE' as const, special: false, index: 0 }
const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const PASS_CMD = wireCmd({ '@type': 'PassStartOfBattleAbilities', player: 'p-defender', order: anyOrder })
const CONFIRM_ARRANGEMENT = wireCmd({ '@type': 'ConfirmArrangement', player: 'p-defender', order: anyOrder })
const CHOOSE_SPLASH = wireCmd({
  '@type': 'ChooseSplashCasualty',
  player: 'p-defender',
  order: anyOrder,
  target: { owner: 'p-defender', type: 'terran_marine', index: 1 },
})

function recordingSession(result: SubmitResult = { ok: true, events: [] } as SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

/** Live mode on, with `legal` seeded — the two inputs every affordance in this bar reads. */
function goLive(legal: Command[]): ReturnType<typeof recordingSession> {
  const rec = recordingSession()
  useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true })
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession(rec.session)
  return rec
}

function goMock(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  setLiveSession(null)
}

function passButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__pass')
}

function waitingText(): string | null {
  return container.querySelector('.hud-combat-commands__waiting')?.textContent ?? null
}

/** Each decision-panel group's text: its heading followed by its button labels. */
function stallItems(): string[] {
  return [...container.querySelectorAll('.hud-combat-commands__decision')].map(
    (n) => n.textContent ?? '',
  )
}

function decisionButtons(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.hud-combat-commands__decision-option')]
}

describe('S.3 — step 2 (START_OF_BATTLE_ABILITIES): the affordance that unblocks live combat', () => {
  afterEach(goMock)

  // ⚠ The regression this milestone exists to remove. `actingBattleSide` returns `null` at this
  // step (`combatModel.ts`'s `default:`), and the old body's `if (battleSide === null) return null`
  // meant the very first frame of every live battle rendered NOTHING — a modal with no way out.
  it('renders a bar at all — never null — which is the whole defect', () => {
    goLive([PASS_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(container.querySelector('.hud-combat__commands')).not.toBeNull()
  })

  it('offers a Pass button to the awaited seat and submits the server’s own command, verbatim', async () => {
    const { submit } = goLive([PASS_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)

    expect(statusText()).toBe('Defender (Arcturus): use or pass start-of-battle abilities')
    const btn = passButton()
    expect(btn).not.toBeNull()

    const beforeStore = useCombatStore.getState()
    act(() => btn?.click())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual`: the command submitted is the exact object out of `legal`.
    expect(submit.mock.calls[0]![0]).toBe(PASS_CMD)
    // Read-only in live mode — the reseed is the only writer of combatStore (README E2).
    expect(useCombatStore.getState()).toBe(beforeStore)
  })

  // The sequencing, as the engine imposes it: `battleInitEvents` (BattleDecider.java:99-112) awaits
  // the ATTACKER first; `closeStartOfBattleTurn` (:394-405) hands to the DEFENDER on the attacker's
  // act and only then draws cards. So the not-yet-awaited seat has no candidate — and must be TOLD
  // whose pass is awaited, not shown a blank bar.
  it('tells the other seat whose pass is awaited, instead of rendering nothing', () => {
    goLive([]) // the server offers this seat nothing at step 2 — the attacker is awaited
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'ATTACKER' }),
    )
    mount(<CombatCommands />)
    expect(passButton()).toBeNull()
    expect(statusText()).toBe('Attacker (Tassadar): use or pass start-of-battle abilities')
    expect(waitingText()).toBe('Waiting for the Attacker (Tassadar).')
  })

  it('a spectator gets no Pass button at all — not a disabled one', () => {
    goLive([PASS_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER', viewer: 'p-spectator' }),
    )
    mount(<CombatCommands />)
    expect(passButton()).toBeNull()
    // Still information: the status line is unchanged for a spectator.
    expect(statusText()).toBe('Defender (Arcturus): use or pass start-of-battle abilities')
  })

  // [hot-seat defect pass] This used to assert the bar rendered NOTHING in mock mode at this step —
  // pinning the very dead-modal artifact this milestone exists to remove, just in the other mode.
  // `actingBattleSide` used to return `null` here (the bug); now it returns `s.awaiting`, which is
  // fresh at step 2 in EVERY mode, mock included. Mock is the demo/hot-seat path, so a player driving
  // it by hand should see whose pass is awaited exactly like a live viewer does — not a blank bar.
  // There is still no Pass button (mock has no live submit path — `canPass` is `live &&` gated) and
  // no waiting line (that is also live-only), so the status line is the only content.
  it('mock mode also renders the bar at this step, with the status line and no affordances', () => {
    goMock()
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(container.querySelector('.hud-combat__commands')).not.toBeNull()
    expect(statusText()).toBe('Defender (Arcturus): use or pass start-of-battle abilities')
    expect(passButton()).toBeNull()
    expect(confirmButton()).toBeNull()
    expect(waitingText()).toBeNull()
  })
})

describe('S.3 — the Confirm bar submits live, and the D4 distinction survives', () => {
  afterEach(goMock)

  it('clicking Confirm in live mode submits the server’s own Confirm*, and never calls confirmPhase', async () => {
    const { submit } = goLive([CONFIRM_ARRANGEMENT])
    useCombatStore.setState(
      completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-attacker' }),
    )
    mount(<CombatCommands />)
    const btn = confirmButton()
    expect(btn?.disabled).toBe(false)

    const before = useCombatStore.getState()
    act(() => btn?.click())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(CONFIRM_ARRANGEMENT)
    // The local store was NOT advanced — `confirmPhase()` never ran (it would have `set()` a fresh
    // state object and moved `step` to ASSIGN_SUPPORT).
    expect(useCombatStore.getState()).toBe(before)
    expect(useCombatStore.getState().step).toBe('ESTABLISH_SKIRMISHES')
  })

  // D4, in live mode: `disabled` still comes from the completeness predicate — a UI affordance —
  // while the store still permits `confirmPhase()` on the very same incomplete phase.
  it('D4 holds in live mode: disabled from the predicate, with the same visible reason', () => {
    goLive([CONFIRM_ARRANGEMENT])
    useCombatStore.setState(
      battle({
        step: 'ESTABLISH_SKIRMISHES',
        viewer: 'p-attacker',
        skirmishes: [completeSkirmish(1), { ...emptySkirmish(), attackerUnit: 'a2' }],
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 of 2 rows still unpaired')
  })

  it('D4’s other half, unchanged: confirmPhase() called directly on that phase still succeeds', () => {
    goLive([CONFIRM_ARRANGEMENT])
    useCombatStore.setState(
      battle({
        step: 'ESTABLISH_SKIRMISHES',
        viewer: 'p-attacker',
        skirmishes: [emptySkirmish(), emptySkirmish()],
      }),
    )
    useCombatStore.getState().confirmPhase()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
  })

  it('a spectator gets no Confirm button in live mode either', () => {
    goLive([CONFIRM_ARRANGEMENT])
    useCombatStore.setState(
      completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-spectator' }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()).toBeNull()
  })

  it('the non-acting participant is told to wait rather than shown a button that could only no-op', () => {
    goLive([])
    // Viewer is the DEFENDER; ESTABLISH_SKIRMISHES is the ATTACKER's step
    // (BattleDecider.java:611/:674/:702 compare `frame.attacker()`, never `awaiting`).
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    expect(confirmButton()).toBeNull()
    expect(waitingText()).toBe('Waiting for the Attacker (Tassadar).')
  })
})

describe('S.3 — the stall banner, keyed on `legal` and never on a pending flag (H17)', () => {
  afterEach(goMock)

  // The step-8 case, which is the one that would have shipped blank: `frame.pending` is null
  // throughout (`autoTransitionSplash` returns no events and waits — BattleDecider.java:528-539),
  // `awaiting` is stale from step 6, and `actingBattleSide` returns null. Only `legal` knows.
  it('RESOLVE_SPLASH_DAMAGE with a legal ChooseSplashCasualty: the decision panel offers it as a button, never the console', () => {
    goLive([CHOOSE_SPLASH])
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SPLASH_DAMAGE', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(stallItems()).toHaveLength(1)
    expect(stallItems()[0]).toContain('Choose a splash casualty')
    expect(stallItems()[0]).not.toContain('console')
    expect(decisionButtons()).toHaveLength(1)
    // The bar narrates the step rather than inventing an actor for it.
    expect(statusText()).toBe('splash damage is being resolved')
  })

  it('the Adaptive-Strategy draw — another `pending === null` stall — is reported the same way', () => {
    goLive([wireCmd({ '@type': 'ChooseAdaptiveStrategyCard', player: 'p-defender', order: anyOrder, card: 7 })])
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()[0]).toContain('Choose an Adaptive Strategy card')
  })

  // ⚠ CORRECTION (Iteration 10, milestone **R.1**) — this test asserted the OPPOSITE and had to be
  // inverted, in the same change that earned the new behaviour.
  //
  // It used to read *"a retreat points at the MAP, never the console"*, and it was right at the
  // time: the only retreat gesture in the app was a unit drag on the map, so the banner sent the
  // player there. **But the viewport is a full-screen modal over the map**, so that instruction
  // named a surface the player could not reach without abandoning the battle — the stall R.1 exists
  // to remove. `Retreat` therefore moved into `VIEWPORT_DRIVEN_BATTLE_COMMANDS`, and the viewport
  // now asks the destination question itself (`hud/combat/CombatRetreatPrompt.tsx`, which reuses
  // the shipped `live/hud/RetreatPicker.tsx` for the unit half). The map drag is untouched and
  // still works for a player who dismissed the viewport by hand.
  //
  // The banner and the prompt render on the SAME surface under the SAME condition (this seat's
  // `legal` holds a `Retreat`), so this is a straight swap of one affordance for a better one —
  // there is no state in which a retreat is owed and neither appears. `commandBridge.test.ts` and
  // `CombatRetreatPrompt.test.tsx` carry the rest of the argument and the end-to-end proof.
  it('a retreat no longer lights the banner at all — the viewport drives it now (R.1)', () => {
    goLive([wireCmd({ '@type': 'Retreat', player: 'p-defender', order: anyOrder, units: [], route: null, destAreaIndex: 1 })])
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_RETREATS', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()).toEqual([])
  })

  it('no banner while every legal battle command has a gesture here', () => {
    goLive([CONFIRM_ARRANGEMENT])
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-attacker' }))
    mount(<CombatCommands />)
    expect(stallItems()).toEqual([])
  })

  it('no banner in mock mode, ever — a client-local viewport has no server offers to stall on', () => {
    goMock()
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()).toEqual([])
  })

  // ---------------------------------------------------------------------------------------------
  // [this task] The maintainer report, its own named test, and the non-regression cases around it.
  //
  // The reported defect: at PLACE_COMBAT_CARDS the server offers `PlaceCombatCardFromDeck` (and,
  // with an active Adaptive Strategy card, `UseAdaptiveStrategy`) UNCONDITIONALLY alongside the
  // hand-card drag `PlaceStandardCard`/`ConfirmCardPlacement`
  // (`LegalCommandGenerator.legalPlaceCombatCardFromDeck`/`legalUseAdaptiveStrategy`, verified
  // against `rulesEngine` HEAD while fixing this) — both are optional extras, never the only way
  // forward, so a defender with a perfectly driveable card drag still saw the alarming banner before
  // this fix. See `CombatCommands.tsx`'s own header CORRECTION for the full argument.
  // ---------------------------------------------------------------------------------------------
  const PLACE_STANDARD_CARD = wireCmd({
    '@type': 'PlaceStandardCard',
    player: 'p-defender',
    order: anyOrder,
    skirmishIndex: 0,
    card: 300,
  })
  const CONFIRM_CARD_PLACEMENT = wireCmd({
    '@type': 'ConfirmCardPlacement',
    player: 'p-defender',
    order: anyOrder,
  })
  const PLACE_FROM_DECK = wireCmd({
    '@type': 'PlaceCombatCardFromDeck',
    player: 'p-defender',
    order: anyOrder,
    skirmishIndex: 0,
  })
  const USE_ADAPTIVE_STRATEGY = wireCmd({
    '@type': 'UseAdaptiveStrategy',
    player: 'p-defender',
    order: anyOrder,
    skirmishIndex: 0,
    card: 9,
  })
  // ⚠ CORRECTION (this task). This used to be `WithdrawCloakedUnit` — the fixture for "a genuine
  // stall with no viewport surface at all". `WithdrawCloakedUnit`/`DeclineCloakWithdrawal` moved to
  // `VIEWPORT_DRIVEN_BATTLE_COMMANDS` this task (they now have a real map-pick surface,
  // `hud/combat/CombatCloakWithdrawalPrompt.tsx`), so they are no longer this kind of fixture at
  // all — see the new test immediately below this one for what they do now.
  // `ChooseAdaptiveStrategyCard` is a genuine remaining console-only stall with no viewport surface
  // (Adaptive Strategy is optional to enter but required to exit once used, and `pending` is `null`
  // throughout — `commandBridge.ts`'s own PANEL_BATTLE_COMMANDS entry).
  const CHOOSE_ADAPTIVE_STRATEGY_CARD = wireCmd({
    '@type': 'ChooseAdaptiveStrategyCard',
    player: 'p-defender',
    order: anyOrder,
    skirmishIndex: 0,
    card: 9,
  })
  const WITHDRAW_CLOAK = wireCmd({
    '@type': 'WithdrawCloakedUnit',
    player: 'p-defender',
    order: anyOrder,
    skirmishIndex: 0,
    destAreaIndex: 1,
  })

  // ⚠ CORRECTION (decision panel). This used to assert the two optional extras were SUPPRESSED
  // while the card drag was available, because the only thing the bar could say about them was
  // "use the console panel". They are buttons now, so they are shown beside Confirm: the panel is
  // the only place a blind deck draw or Adaptive Strategy can be taken from.
  it('the optional extras (deck draw, Adaptive Strategy) are offered as buttons beside the driveable card drag', () => {
    goLive([PLACE_STANDARD_CARD, CONFIRM_CARD_PLACEMENT, PLACE_FROM_DECK, USE_ADAPTIVE_STRATEGY])
    useCombatStore.setState(completeBattle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(confirmButton()).not.toBeNull()
    expect(confirmButton()?.disabled).toBe(false)
    expect(stallItems()).toHaveLength(2)
    expect(stallItems()[0]).toContain('Place a combat card from your deck')
    expect(stallItems()[1]).toContain('Use Adaptive Strategy')
    expect(decisionButtons()).toHaveLength(2)
  })

  it('a genuine stall with no in-scene gesture is answered from the decision panel', () => {
    goLive([CHOOSE_ADAPTIVE_STRATEGY_CARD])
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()).toHaveLength(1)
    expect(stallItems()[0]).toContain('Choose an Adaptive Strategy card')
    expect(stallItems()[0]).not.toContain('console')
  })

  it('this task — WithdrawCloakedUnit no longer lights the banner: it has its own map-pick surface now', () => {
    goLive([WITHDRAW_CLOAK])
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()).toEqual([])
  })

  it('an unknown command type is reported by bare name even alongside a fully driveable action — arm 4 is never suppressed', () => {
    // `ChooseWhateverComesNext` is not, and will never be, a real command type — the same
    // fictitious-unknown fixture `commandBridge.test.ts` uses for the identical arm. Paired here
    // with a driveable `PlaceStandardCard` specifically to prove the difference from a KNOWN
    // optional extra (the previous test): an unrecognised type carries no verification that it is
    // safe to stay quiet about, so it must survive suppression that a hand-classified row does not.
    goLive([PLACE_STANDARD_CARD, wireCmd({ '@type': 'ChooseWhateverComesNext', player: 'p-defender', order: anyOrder })])
    useCombatStore.setState(completeBattle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))
    mount(<CombatCommands />)
    expect(stallItems()).toHaveLength(1)
    expect(stallItems()[0]).toContain('ChooseWhateverComesNext')
  })

  // ⚠ H17, asserted structurally rather than by example: a banner keyed on a pending flag is not
  // merely wrong here, it is unwritable — this component never reads one, and `CombatState` does
  // not carry one. A future edit that reintroduces `pendingDecision` as the gate fails this.
  it('the component never reads a pending flag at all', () => {
    const source = readFileSync(resolve(__dirname, 'CombatCommands.tsx'), 'utf8')
    expect(source).not.toMatch(/state\.pending/)
    expect(source).not.toMatch(/pendingDecision/)
  })
})

// -----------------------------------------------------------------------------------------------
// [this task] The terminal latch: `concluded` swaps the ENTIRE bar for a "Leave combat area" button.
//
// Reproduces the maintainer report directly: turn 6 (`RESOLVE_SKIRMISHES`, `resolvedRows: []`) is
// exactly the frame `useCombatLifecycle`'s latch freezes on (its own CORRECTION in `live/liveReact.ts`
// has the full cascade citation) — the state a real "0 of 1 skirmishes resolved" bug report is made
// of. `concluded` is passed directly here (unit-level, matching this file's own testing idiom)
// rather than driven through a live wire simulation; `CombatViewport.test.tsx`'s terminal-latch
// block is where the prop's ACTUAL source (`useCombatLifecycle`) is exercised end to end.
// -----------------------------------------------------------------------------------------------

function leaveButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__leave')
}

describe('the terminal latch: concluded swaps the bar for "Leave combat area" (this task)', () => {
  it('shows ONLY the Leave button — no status line, no resolve-progress line, no Confirm/Pass/stall', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [] }),
    )
    mount(<CombatCommands concluded />)

    const btn = leaveButton()
    expect(btn).not.toBeNull()
    expect(btn?.textContent).toBe('Leave combat area')

    // Nothing else from `state` is trusted — every one of these reads either `state.step`,
    // `resolvedRows`, `awaiting`, or (in live mode) `legal`, all frozen mid-cascade for a latched
    // battle (this file's own header CORRECTION).
    expect(statusText()).toBeNull()
    expect(resolveCountText()).toBeNull()
    expect(confirmButton()).toBeNull()
    expect(passButton()).toBeNull()
    expect(waitingText()).toBeNull()
    expect(stallItems()).toEqual([])
    // The panel's only child is the button itself.
    const panel = container.querySelector('.hud-combat__commands')
    expect(panel?.children.length).toBe(1)
    expect(panel?.firstElementChild).toBe(btn)
  })

  it('clicking it closes the viewport via combatStore.close() — the same path × / Escape use, and it stays closed', () => {
    useCombatStore.setState(completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))
    mount(<CombatCommands concluded />)
    expect(useCombatStore.getState().open).toBe(true)

    act(() => leaveButton()?.click())
    expect(useCombatStore.getState().open).toBe(false)

    // Re-rendering with the same concluded prop (the parent has not re-seeded) does not reopen it —
    // there is no second writer here, only `close()`.
    mount(<CombatCommands concluded />)
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('a spectator watching a concluded battle gets the Leave button too — unlike Confirm/Pass, it is not withheld', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', viewer: 'p-spectator' }),
    )
    mount(<CombatCommands concluded />)
    expect(leaveButton()).not.toBeNull()

    const before = useCombatStore.getState()
    act(() => leaveButton()?.click())
    expect(useCombatStore.getState()).not.toBe(before)
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('a battle in progress (concluded=false, the default) is unaffected — the ordinary turn-6 bar, no Leave button', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands />)
    expect(leaveButton()).toBeNull()
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
  })

  it('explicit concluded={false} renders identically to omitting the prop', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands concluded={false} />)
    expect(leaveButton()).toBeNull()
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
  })

  it('mock mode never drives concluded=true — pinned explicitly rather than merely assumed', () => {
    // `useCombatLifecycle` only ever sets its latch when `live` is true (`live/liveReact.ts`); mock
    // mode's `live` is always false, so nothing in the debug menu can reach this branch. This test
    // exercises the ordinary mock render (no `concluded` passed, matching every real mock call site)
    // and confirms the bar is the unchanged, pre-existing one.
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    expect(leaveButton()).toBeNull()
    expect(confirmButton()).not.toBeNull()
  })
})

// -----------------------------------------------------------------------------------------------
// [start-of-battle abilities task] Step 2's Confirm/Cancel pair.
//
// The TILES are one component over and are tested there
// (`CombatStartOfBattleAbilities.test.tsx`); this block is only about what the BUTTON AREA does
// with whichever tile is selected, which is the maintainer's own division of the surface: *"The
// button area should only be used for Cancel / Confirm (if there are cards to choose / a card is
// selected)."*
//
// Everything above this line is untouched by that task except the H4 block's own CORRECTION (a
// live-local `*Store` is data, not an overlay component).
// -----------------------------------------------------------------------------------------------

import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { startOfBattleOffersFromLegal } from '../../live/startOfBattleAbilities'

const USE_ABILITY_CMD = wireCmd({
  '@type': 'UseStartOfBattleAbility',
  player: 'p-defender',
  order: anyOrder,
  ability: 7,
  payment: [],
})
const CONSUME_WORKER_CMD = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: anyOrder,
  ability: 9,
  unitToDestroy: null,
})
const CONSUME_UNIT_CMD = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: anyOrder,
  ability: 9,
  unitToDestroy: { owner: 'p-defender', type: 'zerg_drone', index: 4 },
})

/** The key the card surface would write for a given offered command — derived through the SAME
 *  function the component and the submit path use, never hand-typed, so this test cannot drift from
 *  the real key format. */
function keyFor(legal: Command[], command: Command): string {
  const offer = startOfBattleOffersFromLegal(legal, {}).find((o) => o.command === command)
  if (!offer) throw new Error('no offer for that command — the fixture is wrong, not the code')
  return offer.key
}

function abilityConfirmButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__ability-confirm')
}

function abilityCancelButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__ability-cancel')
}

function hintText(): string | null {
  return container.querySelector('.hud-combat-commands__hint')?.textContent ?? null
}

describe('step 2 — Confirm/Cancel for a selected start-of-battle ability', () => {
  afterEach(() => {
    goMock()
    useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
  })

  it('with abilities on offer but nothing selected: Pass, plus a hint — no Confirm, no Cancel', () => {
    goLive([PASS_CMD, USE_ABILITY_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(passButton()).not.toBeNull()
    expect(abilityConfirmButton()).toBeNull()
    expect(abilityCancelButton()).toBeNull()
    expect(hintText()).toBe('Or select the card above to use its ability.')
  })

  it('the hint counts the offers, and is absent when there are none — today’s bar, unchanged', () => {
    goLive([PASS_CMD, CONSUME_WORKER_CMD, CONSUME_UNIT_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(hintText()).toBe('Or select one of the 2 cards above to use its ability.')

    act(() => root?.unmount())
    root = null
    goLive([PASS_CMD])
    mount(<CombatCommands />)
    expect(passButton()).not.toBeNull()
    expect(hintText()).toBeNull()
  })

  it('the hint points at the toggle instead of the cards while they are hidden', () => {
    // "the card above" is a false statement once the player has put the cards away — the hint
    // reads the same `hidden` flag the card surface's toggle writes, so it can never describe a
    // row that is not on screen.
    goLive([PASS_CMD, CONSUME_WORKER_CMD, CONSUME_UNIT_CMD])
    useStartOfBattleAbilityStore.setState({ hidden: true })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(hintText()).toBe('Or show the 2 cards above to use an ability.')
  })

  it('with a tile selected: Confirm + Cancel, and Pass steps aside', () => {
    const legal = [PASS_CMD, USE_ABILITY_CMD]
    goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(abilityConfirmButton()).not.toBeNull()
    expect(abilityCancelButton()).not.toBeNull()
    // Mid-decision: Pass would be a second, contradictory answer on the same bar. Cancel is what
    // gets back to it, which is why Cancel is not optional.
    expect(passButton()).toBeNull()
    expect(hintText()).toBeNull()
  })

  it('Confirm submits the server’s own command, verbatim, and writes nothing to combatStore', async () => {
    const legal = [PASS_CMD, CONSUME_WORKER_CMD, CONSUME_UNIT_CMD]
    const { submit } = goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, CONSUME_UNIT_CMD) })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)

    const beforeStore = useCombatStore.getState()
    act(() => abilityConfirmButton()?.click())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual`: the exact object out of `legal`, and the SECOND Consume option — so a
    // surface that submitted "the first candidate for that card" would fail here.
    expect(submit.mock.calls[0]![0]).toBe(CONSUME_UNIT_CMD)
    // Read-only in live mode — the reseed is the only writer of combatStore (README E2).
    expect(useCombatStore.getState()).toBe(beforeStore)
  })

  it('Cancel submits nothing and clears the selection', () => {
    const legal = [PASS_CMD, USE_ABILITY_CMD]
    const { submit } = goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)

    act(() => abilityCancelButton()?.click())
    expect(submit).not.toHaveBeenCalled()
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBeNull()
    // …and the bar is back to its Pass state, which is the whole point of Cancel existing.
    expect(passButton()).not.toBeNull()
    expect(abilityConfirmButton()).toBeNull()
  })

  it('a selection whose offer is no longer legal shows NO Confirm — not one that would no-op', () => {
    // ⚠ The one-frame window: the card surface drops a stale key in an effect, and an effect runs
    // AFTER the render that produced it. This bar validates the key against the current offer list
    // itself, so it can never paint a button whose click could only degrade silently.
    goLive([PASS_CMD, USE_ABILITY_CMD])
    useStartOfBattleAbilityStore.setState({ selectedKey: 'UseConsume|9|null' })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(abilityConfirmButton()).toBeNull()
    expect(abilityCancelButton()).toBeNull()
    expect(passButton()).not.toBeNull()
  })

  it('a spectator gets neither Confirm nor Cancel, even with a key in the store', () => {
    const legal = [PASS_CMD, USE_ABILITY_CMD]
    goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    useCombatStore.setState(
      completeBattle({
        step: 'START_OF_BATTLE_ABILITIES',
        awaiting: 'DEFENDER',
        viewer: 'p-spectator',
      }),
    )
    mount(<CombatCommands />)
    expect(abilityConfirmButton()).toBeNull()
    expect(abilityCancelButton()).toBeNull()
    expect(passButton()).toBeNull()
    // Still information: the status line is unchanged for a spectator.
    expect(statusText()).toBe('Defender (Arcturus): use or pass start-of-battle abilities')
  })

  it('mock mode is unchanged — no ability buttons and no hint, whatever the store holds', () => {
    goMock()
    useStartOfBattleAbilityStore.setState({ selectedKey: 'UseStartOfBattleAbility|7|' })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(abilityConfirmButton()).toBeNull()
    expect(abilityCancelButton()).toBeNull()
    expect(hintText()).toBeNull()
    expect(statusText()).toBe('Defender (Arcturus): use or pass start-of-battle abilities')
  })

  it('a legal ability no longer lights the stall banner — the notice it replaces is gone', () => {
    // Before this task these four types were CONSOLE_ONLY, so the banner *would* have named them —
    // except that at step 2 the arm-2 filter suppressed it (Pass always makes
    // `combatHasDrivableAction()` true). Neither the banner nor a tile: that was the defect.
    goLive([PASS_CMD, USE_ABILITY_CMD])
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(stallItems()).toEqual([])
  })

  it('the waiting line never appears while an ability decision is on the table', () => {
    // `waiting` used to fire whenever there was no Pass candidate and no Confirm — which would now
    // include the frame where the player has a tile selected and is looking at Confirm/Cancel.
    const legal = [USE_ABILITY_CMD] // no Pass candidate for this seat
    goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    useCombatStore.setState(
      completeBattle({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }),
    )
    mount(<CombatCommands />)
    expect(abilityConfirmButton()).not.toBeNull()
    expect(waitingText()).toBeNull()
  })
})
