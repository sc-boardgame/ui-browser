// @vitest-environment jsdom
/**
 * <CombatStartOfBattleAbilities> — the combat viewport's step-2 card surface
 * (`docs/agents/tasks/start-of-battle-abilities/PLAN.md` §3, item 4).
 *
 * The CLASSIFICATION is pinned as pure logic in `live/startOfBattleAbilities.test.ts` (which UI
 * `CardId` each command names, how tiles are keyed, when duplicates collapse, when a caption
 * appears). This file only proves the component wires that logic — and
 * `startOfBattleAbilityStore` — to the DOM correctly, plus the four self-gates and the two
 * lifetimes it owns.
 *
 * Uses `react-dom/client` + React's own `act` directly (no testing-library — not a repo
 * dependency), mirroring `CombatCommands.test.tsx`/`EventCardTray.test.tsx`.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { CombatStartOfBattleAbilities } from './CombatStartOfBattleAbilities'
import { submitCombatStartOfBattleAbility } from '../../live/liveGestures'
import type { CombatSkirmish, CombatState, CombatCardPlacement } from './combatTypes'

const ORDER = { owner: 'p-attacker', type: 'MOBILIZE' as const, special: false, index: 0 }
const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const TECH_CARD = 7
const OTHER_TECH_CARD = 9
const EVENT_CARD = 12

const USE_ABILITY = wireCmd({
  '@type': 'UseStartOfBattleAbility',
  player: 'p-defender',
  order: ORDER,
  ability: TECH_CARD,
  payment: [],
})
const USE_EVENT_ABILITY = wireCmd({
  '@type': 'UseEventCardStartOfBattleAbility',
  player: 'p-defender',
  order: ORDER,
  card: EVENT_CARD,
})
const CONSUME_WORKER = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: ORDER,
  ability: OTHER_TECH_CARD,
  unitToDestroy: null,
})
const CONSUME_UNIT = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: ORDER,
  ability: OTHER_TECH_CARD,
  unitToDestroy: { owner: 'p-defender', type: 'zerg_drone', index: 4 },
})
const PASS = wireCmd({ '@type': 'PassStartOfBattleAbilities', player: 'p-defender', order: ORDER })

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

/** Viewer is the DEFENDER, matching this directory's other fixtures. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    step: 'START_OF_BATTLE_ABILITIES',
    awaiting: 'DEFENDER',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [emptySkirmish()],
    resolvedRows: [],
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}

function recordingSession() {
  const submit = vi.fn(
    async (_cmd: Command | Record<string, unknown>) =>
      ({
        ok: true,
        events: [],
      }) as SubmitResult,
  )
  return { session: { submit } as never, submit }
}

/** Live mode on, with `legal` seeded — the two inputs this surface reads. */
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
  setLiveSession(null)
}

function tiles(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hud-combat-sob__tile')]
}

function toggle(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-sob__toggle')
}

function selectedTiles(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hud-combat-sob__tile--selected')]
}

function details(): string[] {
  return [...container.querySelectorAll('.hud-combat-sob__detail')].map((n) => n.textContent ?? '')
}

/** The `<Card>` preview's own id attribute is not exposed, so the card a tile renders is read from
 *  the catalog-driven placeholder face's text — which is why the fixture catalog gives every id a
 *  distinct name. */
function tileCardNames(): string[] {
  return tiles().map((t) => t.textContent ?? '')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
  useGameStore.setState((s) => ({
    ...s,
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [TECH_CARD]: { id: TECH_CARD, name: 'Observers' },
        [OTHER_TECH_CARD]: { id: OTHER_TECH_CARD, name: 'Consume' },
        [uiEventCardId(EVENT_CARD)]: {
          id: uiEventCardId(EVENT_CARD),
          name: 'Advanced Reconnaissance',
        },
      },
    } as typeof s.catalog,
  }))
})

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container.remove()
  goMock()
  useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
})

describe('the four self-gates — nothing in the DOM unless the server is offering something', () => {
  it('renders nothing in mock mode', () => {
    goMock()
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when `legal` offers no ability — Pass alone is not a tile', () => {
    goLive([PASS])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing off step 2 — the server offers no ability command there', () => {
    // Not a step check in the component: `legal` simply holds none, which is the honest reason.
    goLive([wireCmd({ '@type': 'ConfirmArrangement', player: 'p-defender', order: ORDER })])
    useCombatStore.setState(battle({ step: 'ESTABLISH_SKIRMISHES' }))
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing for a spectator, even with abilities in `legal`', () => {
    goLive([USE_ABILITY, PASS])
    useCombatStore.setState(battle({ viewer: 'p-spectator' }))
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })
})

describe('the tiles', () => {
  it('renders one tile per offer, with the right card faces', () => {
    goLive([PASS, USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)
    expect(tileCardNames()[0]).toContain('Observers')
    expect(tileCardNames()[1]).toContain('Advanced Reconnaissance')
  })

  it('renders one tile PER COMMAND — the same card twice when it offers two options', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)
    // Both show the same card face, and each carries its own caption to tell them apart.
    expect(tileCardNames().every((t) => t.includes('Consume'))).toBe(true)
    expect(details()).toEqual([
      'use Consume, destroying a worker',
      'use Consume, destroying zerg_drone #4',
    ])
  })

  it('shows no caption when a card contributes only one tile', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(details()).toEqual([])
  })
})

describe('selection', () => {
  it('clicking a tile selects it, and writes the offer key to the shared store', () => {
    goLive([USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)

    expect(selectedTiles()).toHaveLength(0)
    act(() => tiles()[1]!.click())
    expect(selectedTiles()).toHaveLength(1)
    // The store is what `CombatCommands` reads, so the DOM state and the button area's state are
    // the same fact rather than two.
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(tiles()[1]!.dataset.offerKey)
  })

  it('clicking the SAME tile again deselects it', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()
    act(() => tiles()[0]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBeNull()
    expect(selectedTiles()).toHaveLength(0)
  })

  it('clicking a different tile moves the selection rather than adding one', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    act(() => tiles()[1]!.click())
    expect(selectedTiles()).toHaveLength(1)
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(tiles()[1]!.dataset.offerKey)
  })

  it('clicking a tile NEVER submits — selection and submission are separate', () => {
    // Three of the four commands are irreversible battle decisions (a destroyed worker, a cancelled
    // battle); a stray tap must not commit one. Confirm, in the button area, is the submit.
    const { submit } = goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    expect(submit).not.toHaveBeenCalled()
  })

  it('a keyboard Enter on a tile selects it too', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => {
      tiles()[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()
  })
})

describe('the hide toggle', () => {
  it('hides the tiles and keeps the toggle reachable', () => {
    goLive([USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)

    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(0)
    // The toggle must survive the hide — it is the only way back. (`EventCardTray.css`'s own defect
    // note: as a flex sibling of the row it would have moved when the row vanished.)
    expect(toggle()).not.toBeNull()
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false')

    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(2)
    expect(toggle()!.getAttribute('aria-expanded')).toBe('true')
  })

  it('a hide self-heals on the next fresh offer set — it never leaks into the other side’s turn', () => {
    // Step 2 awaits the ATTACKER, then the DEFENDER (`BattleDecider.java:394-405`), so one battle
    // has two separate offer sets. A hide taken in the first must not silently swallow the second.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(0)

    // The offer is withdrawn (this seat's turn ended) …
    act(() => useLiveStore.getState().setLegal([], 2, 'p-defender'))
    expect(container.innerHTML).toBe('')
    // … and a fresh one arrives.
    act(() => useLiveStore.getState().setLegal([USE_EVENT_ABILITY], 3, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().hidden).toBe(false)
    expect(tiles()).toHaveLength(1)
  })

  it('a deliberate hide survives a reseed that keeps the SAME offers', () => {
    // The self-heal is edge-triggered on empty→non-empty, so an ordinary re-poll of the same offers
    // must not undo a hide the player just asked for.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => toggle()!.click())
    act(() => useLiveStore.getState().setLegal([USE_ABILITY], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().hidden).toBe(true)
    expect(tiles()).toHaveLength(0)
  })
})

describe('a selection that is no longer on offer is dropped', () => {
  it('drops the selection when the reseed withdraws that exact offer', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[1]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()

    // The unit named by the selected offer is gone; the worker option remains.
    act(() => useLiveStore.getState().setLegal([CONSUME_WORKER], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBeNull()
    expect(tiles()).toHaveLength(1)
    expect(selectedTiles()).toHaveLength(0)
  })

  it('keeps the selection when the reseed re-offers the same thing', () => {
    // The key is structural, not identity-based — a reseed hands over freshly-parsed objects.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    const key = useStartOfBattleAbilityStore.getState().selectedKey

    const reparsed = wireCmd({
      '@type': 'UseStartOfBattleAbility',
      player: 'p-defender',
      order: ORDER,
      ability: TECH_CARD,
      payment: [],
    })
    act(() => useLiveStore.getState().setLegal([reparsed], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(key)
    expect(selectedTiles()).toHaveLength(1)
  })
})

/** The shipped stylesheet's text — several assertions below read it, so it is loaded once here
 *  rather than re-read per test. */
async function stylesheet(): Promise<string> {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  return readFileSync(resolve(__dirname, 'CombatStartOfBattleAbilities.css'), 'utf8')
}

/**
 * The DECLARATIONS of one rule, by exact selector.
 *
 * Comments are stripped first, and that is load-bearing rather than tidiness: this stylesheet
 * documents the defect it fixes by quoting the old declarations verbatim, so a naive text match
 * would be satisfied — or falsified — by prose about the bug rather than by the bug. Stripping also
 * makes the brace scan safe, since a comment may contain a `}`.
 *
 * The FIRST match wins, which is the base rule; the phone `@media` block's own copy of the same
 * selector is deliberately out of reach here (it overrides only insets, never alignment).
 */
function ruleBody(css: string, selector: string): string {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const at = bare.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no rule for ${selector}`)
  const open = bare.indexOf('{', at)
  const close = bare.indexOf('}', open)
  return bare.slice(open + 1, close)
}

describe('placement — it floats, and it takes no band flow space (H7)', () => {
  it('is absolutely positioned and click-through except for the row and the toggle', async () => {
    const css = await stylesheet()
    // Same three properties `.hud-combat__commands` relies on: absolute (no flex flow space),
    // click-through frame, per-piece opt-in.
    expect(css).toMatch(/\.hud-combat-sob\s*\{[^}]*position:\s*absolute/)
    expect(css).toMatch(/\.hud-combat-sob\s*\{[^}]*pointer-events:\s*none/)
    expect(css).toMatch(/\.hud-combat-sob__row\s*\{[^}]*pointer-events:\s*auto/)
  })
})

/**
 * ## ⚠⚠ Overflow: every tile must be REACHABLE, and jsdom cannot answer that
 *
 * A maintainer question — *"if a user on the phone has 5 start-of-battle abilities, can they still
 * select from all?"* — and the honest first answer was **no**. The stack centred its content with
 * `justify-content: center` plus a `margin: auto 0` on the row, and centring OVERFLOWING content in
 * a scroll container spills it out of both ends while only the bottom end is reachable (`scrollTop`
 * cannot go negative). Measured in real Chromium: 5 offers on a 393×852 phone put the first row at
 * y = −38.7px at `scrollTop: 0` — permanently out of reach. 18 of 32 viewport/count combinations
 * lost content, desktop included (8 offers at 1280×720: −107px).
 *
 * **This test is a text check on purpose, and it is the weaker half of a pair.** jsdom implements no
 * layout — `scrollHeight`/`getBoundingClientRect` are all zeroes — so no test in this suite can
 * measure reachability. The real check is
 * `docs/agents/tasks/start-of-battle-abilities/verify-overflow.mjs`, which drives this same
 * stylesheet in real Chromium and prints the whole table; it follows the two shipped
 * `verify-geometry.mjs` scripts' by-hand convention. What THIS test buys is that the specific
 * mistake cannot come back silently: `justify-content: center` on this scroll container is now a
 * failing test rather than an invisible regression.
 */
describe('overflow — a long offer list stays reachable', () => {
  it('never centres the scroll container the unsafe way', async () => {
    const css = await stylesheet()
    const stack = ruleBody(css, '.hud-combat-sob__stack')
    // The exact declaration that caused the defect. `safe center` below is fine and must not match:
    // the negative lookahead is what tells the two apart.
    expect(stack).not.toMatch(/justify-content:\s*center\s*;/)
    expect(stack).not.toMatch(/align-content:\s*center\s*;/)
  })

  it('uses `safe center` with a `flex-start` fallback, in that order', async () => {
    const css = await stylesheet()
    const stack = ruleBody(css, '.hud-combat-sob__stack')
    const fallback = stack.indexOf('justify-content: flex-start')
    const safe = stack.indexOf('justify-content: safe center')
    expect(fallback, 'the fallback declaration is missing').toBeGreaterThanOrEqual(0)
    expect(safe, 'the safe-center declaration is missing').toBeGreaterThanOrEqual(0)
    // Order is load-bearing: a browser that does not know the `safe` keyword drops that whole
    // declaration and keeps whichever one came first. `flex-start` first ⇒ it degrades to
    // top-aligned-but-reachable; the other order would degrade back to the defect.
    expect(safe, '`safe center` must come after the fallback').toBeGreaterThan(fallback)
  })

  it('is a scroll container at all, on the axis the row wraps along', async () => {
    const css = await stylesheet()
    const stack = ruleBody(css, '.hud-combat-sob__stack')
    expect(stack).toMatch(/overflow-y:\s*auto/)
    // A vertical finger-drag must scroll this, not fall through to the scene (also asserted from
    // the other side by `hud/common/dnd/touchAction.test.ts`'s sweep, which this file is listed in).
    expect(stack).toMatch(/touch-action:\s*pan-y/)
    // The row WRAPS rather than scrolling sideways — which is what makes vertical the only axis
    // that ever needs to scroll.
    expect(ruleBody(css, '.hud-combat-sob__row')).toMatch(/flex-wrap:\s*wrap/)
  })

  it('the row carries no auto margin — the other half of the same trap', async () => {
    const css = await stylesheet()
    expect(ruleBody(css, '.hud-combat-sob__row')).not.toMatch(/margin:[^;]*auto/)
  })
})

describe('the Retreat card (ui-browser#97): the player picks the area and the survivor order', () => {
  const RETREAT_CARD = 19
  const HYDRA_0 = { owner: 'p-defender', type: 'zerg_hydralisk', index: 0 }
  const HYDRA_1 = { owner: 'p-defender', type: 'zerg_hydralisk', index: 1 }
  const retreatTo = (destAreaIndex: number, units = [HYDRA_0, HYDRA_1]) =>
    wireCmd({
      '@type': 'UseRetreatEventCard',
      player: 'p-defender',
      order: ORDER,
      card: RETREAT_CARD,
      destAreaIndex,
      units,
    })

  function destButtons(): HTMLButtonElement[] {
    return [...container.querySelectorAll<HTMLButtonElement>('.hud-combat-sob__retreat-dest')]
  }

  it('shows ONE tile for the card, and its destinations only once it is selected', () => {
    goLive([retreatTo(0), retreatTo(3), PASS])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(1)
    expect(destButtons()).toHaveLength(0)
    act(() => tiles()[0]!.click())
    expect(destButtons().map((b) => b.textContent)).toEqual(['Area 0', 'Area 3'])
    expect(destButtons().some((b) => b.getAttribute('aria-checked') === 'true')).toBe(false)
  })

  it('submits nothing before an area is picked, then the picked area in the chosen order', () => {
    const rec = goLive([retreatTo(0), retreatTo(3), PASS])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())

    submitCombatStartOfBattleAbility()
    expect(rec.submit).not.toHaveBeenCalled()

    act(() => destButtons()[1]!.click())
    // Keep Hydralisk #1 first.
    act(() =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Move zerg_hydralisk #1 up"]')!
        .click(),
    )
    submitCombatStartOfBattleAbility()
    expect(rec.submit).toHaveBeenCalledWith(retreatTo(3, [HYDRA_1, HYDRA_0]))
  })

  it('preselects the area when the server offers only one', () => {
    goLive([retreatTo(0), PASS])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    expect(destButtons()[0]!.getAttribute('aria-checked')).toBe('true')
  })
})
