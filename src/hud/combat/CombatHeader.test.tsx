// @vitest-environment jsdom
/**
 * CombatHeader.test.tsx — milestone B.2 (doc 07 §3's B.2 row).
 *
 * What this file proves, each pinned to an acceptance line:
 *  - The title stays centred regardless of name length, asserted STRUCTURALLY: the title element's
 *    own `position: absolute; left: 50%; transform: translate(-50%, -50%)` inline style is identical
 *    whether the two names are short or absurdly long (doc 02 §4's layout rule — jsdom has no real
 *    layout engine, so this is the only assertion that can actually fail if someone "fixes" the
 *    centring back to a `space-between` flex row).
 *  - Every absent-data fallback in doc 02 §4's table, one test per row: the back button is always
 *    present; the opponent name falls through resolved-name -> raw id -> `"Opponent"`; the viewer
 *    name falls through resolved-name -> `"You"` (no id step); the title falls back to `"Combat"`
 *    alone for a null/empty/whitespace-only planet name. No fallback path is ever allowed to render
 *    the literal string `"undefined"` or `"null"`.
 *  - [Iteration 8, real-backdrop-art task] The `[PLACEHOLDER]` badge that used to sit under the
 *    title is REMOVED — see `CombatHeader.tsx`'s own CORRECTION for why (it existed only because
 *    `<CombatBackdrop>` was hardcoded to `textureUrl={null}`, which is no longer true). A dedicated
 *    negative test below asserts it stays gone rather than silently trusting the source diff.
 *  - The back button calls `combatStore.close()` (doc 02 §4.1's exit path) and nothing else — a
 *    listener proves it's the ONLY store mutation the click causes.
 *  - README D3's handedness: the LEFT name always resolves to the non-viewer ("opponent") side's
 *    display name, whether the viewer is the attacker or the defender — the `EXAMPLE_BATTLE` fixture
 *    deliberately makes the viewer the defender specifically to catch an "attacker is always on the
 *    left" implementation that would look right by accident against a naive fixture.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planetId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { CombatHeader } from './CombatHeader'
import type { CombatState } from './combatTypes'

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

/** A minimal, self-consistent battle. Viewer is the ATTACKER by default (overridable), matching
 *  `combatModel.test.ts`'s own convention for the "obvious" direction; the D3 handedness tests below
 *  flip it explicitly. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-attacker',
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatHeader />)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [],
    catalog: { ...s.catalog, planetsMeta: {} },
  }))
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

describe('CombatHeader — mount safety', () => {
  it('renders without throwing against the closed/empty store', () => {
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.hud-combat-header')).not.toBeNull()
  })
})

describe('CombatHeader — back button (doc 02 §4.1)', () => {
  it('is always present', () => {
    useCombatStore.setState(battle())
    mount()
    const btn = document.querySelector('.hud-combat-header__back')
    expect(btn).not.toBeNull()
    expect(btn!.getAttribute('aria-label')).toBe('Back to map')
  })

  it('clicking it calls combatStore.close() and nothing else', () => {
    useCombatStore.setState(battle())
    mount()

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    const btn = document.querySelector('.hud-combat-header__back') as HTMLButtonElement
    act(() => btn.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    unsubscribe()

    expect(useCombatStore.getState().open).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe(
  'CombatHeader — [PLACEHOLDER] badge REMOVED (Iteration 8, real-backdrop-art task) — a real ' +
    'per-planet backdrop image exists now, so the badge no longer has anything honest to say',
  () => {
    it('renders no placeholder badge at all, even against a real battle', () => {
      useCombatStore.setState(battle())
      mount()
      expect(document.querySelector('.hud-combat-header__placeholder-badge')).toBeNull()
      expect(document.body.textContent).not.toContain('[PLACEHOLDER]')
    })

    it('renders no placeholder badge against the closed/empty store either', () => {
      mount()
      expect(document.querySelector('.hud-combat-header__placeholder-badge')).toBeNull()
      expect(document.body.textContent).not.toContain('[PLACEHOLDER]')
    })
  },
)

describe('CombatHeader — title centred regardless of name length (doc 02 §4 layout rule)', () => {
  function titleStyle(): CSSStyleDeclaration {
    const el = document.querySelector('.hud-combat-header__title') as HTMLElement | null
    expect(el).not.toBeNull()
    return el!.style
  }

  it('the title element is taken out of flow and pinned to the container centre — short names', () => {
    useGameStore.setState({
      players: [player('p-attacker', 'Al'), player('p-defender', 'Bo')],
    })
    useCombatStore.setState(battle())
    mount()

    const style = titleStyle()
    expect(style.position).toBe('absolute')
    expect(style.left).toBe('50%')
    expect(style.top).toBe('50%')
    expect(style.transform).toBe('translate(-50%, -50%)')
  })

  it('the SAME centring style holds when both names are absurdly long — proof it is not a flex/grid centring that a wide sibling could shift', () => {
    // battle()'s default viewer is 'p-attacker', so the opponent (left) is 'p-defender' and the
    // viewer (right) is 'p-attacker'.
    const longOpponentName = 'A'.repeat(80)
    const longViewerName = 'B'.repeat(80)
    useGameStore.setState({
      players: [player('p-attacker', longViewerName), player('p-defender', longOpponentName)],
    })
    useCombatStore.setState(battle())
    mount()

    const style = titleStyle()
    expect(style.position).toBe('absolute')
    expect(style.left).toBe('50%')
    expect(style.top).toBe('50%')
    expect(style.transform).toBe('translate(-50%, -50%)')

    // The names actually rendered as given (not silently swapped/truncated to something shorter
    // than the container) — otherwise this test wouldn't be exercising the claim at all.
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe(longOpponentName)
    expect(document.querySelector('.hud-combat-header__name--viewer')?.textContent).toBe(longViewerName)
  })
})

describe('CombatHeader — left name (opponent): resolved name -> id -> "Opponent" (doc 02 §4 table)', () => {
  it('uses the resolved PlayerSummary.name when present', () => {
    useGameStore.setState({ players: [player('p-defender', 'Tassadar')] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe('Tassadar')
  })

  it('falls back to the raw player id when gameStore has no matching player', () => {
    useGameStore.setState({ players: [] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe('p-defender')
  })

  it('falls back to the raw id when the matched player has a whitespace-only name', () => {
    useGameStore.setState({ players: [player('p-defender', '   ')] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe('p-defender')
  })

  it('falls back to the constant "Opponent" when the id itself is unresolvable (empty)', () => {
    useGameStore.setState({ players: [] })
    useCombatStore.setState(EMPTY_COMBAT_STATE) // attacker/defender/viewer all '' -> opponent id ''
    mount()
    const text = document.querySelector('.hud-combat-header__name--opponent')?.textContent
    expect(text).toBe('Opponent')
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('null')
  })
})

describe('CombatHeader — right name (viewer): resolved name -> "You", no id step (doc 02 §4 table)', () => {
  it('uses the resolved PlayerSummary.name when present', () => {
    useGameStore.setState({ players: [player('p-viewer', 'Arcturus Mengsk')] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--viewer')?.textContent).toBe('Arcturus Mengsk')
  })

  it('falls back straight to "You" (never the raw id) when unresolvable', () => {
    useGameStore.setState({ players: [] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    const text = document.querySelector('.hud-combat-header__name--viewer')?.textContent
    expect(text).toBe('You')
    expect(text).not.toBe('p-viewer')
  })

  it('falls back to "You" when the matched player has a whitespace-only name', () => {
    useGameStore.setState({ players: [player('p-viewer', '  ')] })
    useCombatStore.setState(battle({ attacker: 'p-viewer', defender: 'p-defender', viewer: 'p-viewer' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--viewer')?.textContent).toBe('You')
  })
})

describe('CombatHeader — title: combatTitle(planetName, areaIndex), planet resolved via catalog.planetsMeta', () => {
  it('renders "Combat — {name} Area {n+1}" for a resolvable planet (0-based areaIndex -> 1-based label)', () => {
    useGameStore.setState((s) => ({
      catalog: { ...s.catalog, planetsMeta: { [planetId('tarsonis')]: { name: 'Tarsonis', faceArt: '' } } },
    }))
    useCombatStore.setState(battle({ planetId: 'tarsonis', areaIndex: 1 }))
    mount()
    expect(document.querySelector('.hud-combat-header__title-text')?.textContent).toBe(
      'Combat — Tarsonis Area 2',
    )
  })

  it('falls back to "Combat" alone (never "Combat — undefined") when the planet id has no catalog entry', () => {
    useGameStore.setState((s) => ({ catalog: { ...s.catalog, planetsMeta: {} } }))
    useCombatStore.setState(battle({ planetId: 'nonexistent-planet' }))
    mount()
    const text = document.querySelector('.hud-combat-header__title-text')?.textContent
    expect(text).toBe('Combat')
    expect(text).not.toContain('undefined')
  })

  it('falls back to "Combat" alone when planetId is the empty-string sentinel', () => {
    useCombatStore.setState(EMPTY_COMBAT_STATE) // planetId: ''
    mount()
    expect(document.querySelector('.hud-combat-header__title-text')?.textContent).toBe('Combat')
  })

  it('falls back to "Combat" alone when the catalog entry has a whitespace-only name', () => {
    useGameStore.setState((s) => ({
      catalog: { ...s.catalog, planetsMeta: { [planetId('tarsonis')]: { name: '   ', faceArt: '' } } },
    }))
    useCombatStore.setState(battle({ planetId: 'tarsonis' }))
    mount()
    expect(document.querySelector('.hud-combat-header__title-text')?.textContent).toBe('Combat')
  })
})

describe('CombatHeader — README D3: the LEFT name is always the non-viewer side, regardless of attacker/defender', () => {
  it('viewer as ATTACKER: the left (opponent) name resolves to the DEFENDER', () => {
    useGameStore.setState({
      players: [player('p-attacker', 'Viewer Name'), player('p-defender', 'Opponent Name')],
    })
    useCombatStore.setState(battle({ attacker: 'p-attacker', defender: 'p-defender', viewer: 'p-attacker' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe('Opponent Name')
    expect(document.querySelector('.hud-combat-header__name--viewer')?.textContent).toBe('Viewer Name')
  })

  it('viewer as DEFENDER (EXAMPLE_BATTLE\'s own shape): the left (opponent) name resolves to the ATTACKER — the screen never changes handedness', () => {
    useGameStore.setState({
      players: [player('p-attacker', 'Opponent Name'), player('p-defender', 'Viewer Name')],
    })
    useCombatStore.setState(battle({ attacker: 'p-attacker', defender: 'p-defender', viewer: 'p-defender' }))
    mount()
    expect(document.querySelector('.hud-combat-header__name--opponent')?.textContent).toBe('Opponent Name')
    expect(document.querySelector('.hud-combat-header__name--viewer')?.textContent).toBe('Viewer Name')
  })
})
