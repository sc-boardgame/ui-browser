// @vitest-environment jsdom
/**
 * CombatModulesStrip.test.tsx — milestone C.4 (doc 07 §3, doc 07 §5's "four required component
 * tests" — this is the named empty-case one: *"`CombatModulesStrip` (the empty case)"*).
 * Updated for G.4 (iteration 8): only AIR_SUPPORT modules are rendered.
 *
 * What this file proves, each pinned to an acceptance line:
 *  - Only AIR_SUPPORT modules are shown; other types (SUPPLY, RESEARCH_AND_DEVELOPMENT) are filtered.
 *  - Icons resolve through the REAL `moduleMarkerFile`/`moduleMarkerFrontArt`/`moduleMarkerArt`/
 *    `moduleBaseFrontCropRect` path (H4) — every rendered `<img src>` is compared against those
 *    same functions called independently in the test, so a hand-built path
 *    (`` `/assets/markers/modules/${leader}/${file}` ``) would fail this even though it might look
 *    right for one fixture.
 *  - **A side with no air-support modules renders the label and nothing else** — no icon row, no placeholder,
 *    not "None" — the empty-render path is now much more common (e.g., a side with only SUPPLY + R&D).
 *  - Handedness (README D3): `side="opponent"`/`side="viewer"` each carry their own modifier class,
 *    and mounting both in `CombatChrome`'s own DOM order (opponent then viewer) puts the opponent's
 *    strip first — matching the rest of the viewport, left before right.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { leaderSlugFromHeroArt } from '../../state/factions'
import { moduleMarkerArt, moduleMarkerFrontArt } from '../build/buildAssets'
import { moduleBaseFrontCropRect } from '../build/moduleBaseFrontCrop'
import { MODULE_TYPES, moduleMarkerFile } from '../build/moduleMarkerIcons'
import { CombatModulesStrip } from './CombatModulesStrip'
import type { CombatState } from './combatTypes'

/**
 * Partial mock: spread the original module and override only moduleMarkerFile to allow
 * testing the fallback branch. Without spreading, this pattern has historically zeroed
 * out test collection for this file. The mock delegates to the real implementation by
 * default; tests can override specific return values as needed.
 */
vi.mock(import('../build/moduleMarkerIcons'), async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    moduleMarkerFile: vi.fn(actual.moduleMarkerFile),
  }
})

function player(id: string, heroArt: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'protoss',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

/** A minimal, self-consistent battle. `CombatModulesStrip` never reads `skirmishes`/`units`/
 *  `staging`/`hands`, only `attacker`/`defender`/`viewer` (for the player-id lookup) and
 *  `modules`. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-opp',
    defender: 'p-viewer',
    viewer: 'p-viewer', // viewer is the DEFENDER (README D3's own stress case)
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(node: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(node)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({ ...s, players: [] }))
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  vi.mocked(moduleMarkerFile).mockRestore()
})

describe('CombatModulesStrip — mount safety', () => {
  it('renders without throwing against the closed/empty store', () => {
    expect(() => mount(<CombatModulesStrip side="viewer" />)).not.toThrow()
  })
})

describe('CombatModulesStrip — the empty case (doc 07 §5\'s named test)', () => {
  it('renders the label and NOTHING else when the side has no modules', () => {
    useCombatStore.setState(battle({ modules: { viewer: [], opponent: [] } }))
    mount(<CombatModulesStrip side="viewer" />)

    const root_ = document.querySelector('.hud-combat-modules--viewer')
    expect(root_).not.toBeNull()
    expect(root_!.querySelector('.hud-combat-modules__label')?.textContent).toBe('Active Modules')
    // No row, no icon, no placeholder tile of any kind — not even an empty row.
    expect(root_!.querySelector('.hud-combat-modules__row')).toBeNull()
    expect(root_!.querySelectorAll('img').length).toBe(0)
    expect(root_!.querySelectorAll('.hud-combat-modules__fallback').length).toBe(0)
  })

  it('renders nothing extra for the opponent side either, independently of the viewer side', () => {
    useCombatStore.setState(
      battle({ modules: { viewer: [{ race: 'terran', type: 'SUPPLY' }], opponent: [] } }),
    )
    mount(<CombatModulesStrip side="opponent" />)
    const root_ = document.querySelector('.hud-combat-modules--opponent')
    expect(root_!.querySelector('.hud-combat-modules__row')).toBeNull()
    expect(root_!.querySelector('.hud-combat-modules__label')?.textContent).toBe('Active Modules')
  })
})

describe('CombatModulesStrip — icons resolve through moduleMarkerIcons.ts, never a hand-built path (H4)', () => {
  it("uses the SIDE'S OWN player's leader art, resolved through the real build-overlay path", () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [{ race: 'protoss', type: 'AIR_SUPPORT' }],
          opponent: [],
        },
      }),
    )
    useGameStore.setState({ players: [player('p-viewer', '/assets/heroes/tassadar.png')] })
    mount(<CombatModulesStrip side="viewer" />)

    const img = document.querySelector('.hud-combat-modules--viewer img') as HTMLImageElement | null
    expect(img).not.toBeNull()

    // Independently re-derived through the SAME real functions the component must call — not a
    // literal string. A hand-built `/assets/markers/modules/${leader}/${file}` path would only
    // accidentally match this if it happened to reproduce every one of these steps.
    const leaderSlug = leaderSlugFromHeroArt('/assets/heroes/tassadar.png')
    const file = moduleMarkerFile('protoss', 'AIR_SUPPORT')
    expect(file).toBe('airsupportmodule.jpg')
    const expectedSrc = moduleBaseFrontCropRect(leaderSlug, file)
      ? moduleMarkerFrontArt(leaderSlug, file)
      : moduleMarkerArt(leaderSlug, file)
    expect(img!.getAttribute('src')).toBe(expectedSrc)
    expect(img!.getAttribute('alt')).toBe('Air Support Module')
  })

  it('resolves the OPPONENT side to the opponent player, regardless of attacker/defender axis', () => {
    useCombatStore.setState(
      battle({
        attacker: 'p-opp',
        defender: 'p-viewer',
        viewer: 'p-viewer',
        modules: { viewer: [], opponent: [{ race: 'protoss', type: 'AIR_SUPPORT' }] },
      }),
    )
    useGameStore.setState({ players: [player('p-opp', '/assets/heroes/aldaris.png')] })
    mount(<CombatModulesStrip side="opponent" />)

    const img = document.querySelector('.hud-combat-modules--opponent img') as HTMLImageElement | null
    expect(img).not.toBeNull()
    const leaderSlug = leaderSlugFromHeroArt('/assets/heroes/aldaris.png')
    const file = moduleMarkerFile('protoss', 'AIR_SUPPORT')
    const expectedSrc = moduleBaseFrontCropRect(leaderSlug, file)
      ? moduleMarkerFrontArt(leaderSlug, file)
      : moduleMarkerArt(leaderSlug, file)
    expect(img!.getAttribute('src')).toBe(expectedSrc)
  })

  it('renders one icon per air-support module, filtering out other types', () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [],
          opponent: [
            { race: 'protoss', type: 'AIR_SUPPORT' },
            { race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' },
            { race: 'protoss', type: 'AIR_SUPPORT' },
          ],
        },
      }),
    )
    mount(<CombatModulesStrip side="opponent" />)
    const icons = document.querySelectorAll('.hud-combat-modules--opponent .hud-combat-modules__icon')
    // Only the two AIR_SUPPORT modules render; RESEARCH_AND_DEVELOPMENT is filtered out
    expect(icons.length).toBe(2)
  })
})

describe('CombatModulesStrip — handedness (README D3): opponent left, viewer right', () => {
  it('carries a side-specific modifier class so CombatChrome can place it correctly', () => {
    useCombatStore.setState(battle())
    mount(
      <>
        <CombatModulesStrip side="opponent" />
        <CombatModulesStrip side="viewer" />
      </>,
    )
    const nodes = document.querySelectorAll('.hud-combat-modules')
    expect(nodes.length).toBe(2)
    // DOM order matches `CombatChrome.tsx`'s own `CHROME_SIDES = ['opponent', 'viewer']` — opponent
    // first (left), viewer second (right), the same order every other combat band composes in.
    expect(nodes[0]!.className).toContain('hud-combat-modules--opponent')
    expect(nodes[1]!.className).toContain('hud-combat-modules--viewer')
  })
})

describe('CombatModulesStrip — shared module guard (item 8)', () => {
  it('MODULE_TYPES.length === 6 — moduleMarkerIcons.ts was not simplified', () => {
    expect(MODULE_TYPES.length).toBe(6)
    expect(MODULE_TYPES).toContain('SUPPLY')
    expect(MODULE_TYPES).toContain('AIR_SUPPORT')
    expect(MODULE_TYPES).toContain('RESEARCH_AND_DEVELOPMENT')
    expect(MODULE_TYPES).toContain('DEFENSIVE')
    expect(MODULE_TYPES).toContain('ASSIST')
    expect(MODULE_TYPES).toContain('OFFENSIVE')
  })
})

describe('CombatModulesStrip — filtering (item 8): only AIR_SUPPORT modules render', () => {
  it('renders only the air-support icon when a side has all three module types', () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [
            { race: 'protoss', type: 'SUPPLY' },
            { race: 'protoss', type: 'AIR_SUPPORT' },
            { race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' },
          ],
          opponent: [],
        },
      }),
    )
    useGameStore.setState({ players: [player('p-viewer', '/assets/heroes/tassadar.png')] })
    mount(<CombatModulesStrip side="viewer" />)

    // Exactly one icon rendered
    const icons = document.querySelectorAll('.hud-combat-modules--viewer .hud-combat-modules__icon')
    expect(icons.length).toBe(1)

    // It is the air-support icon, resolved through the real path (H4)
    const img = document.querySelector('.hud-combat-modules--viewer img') as HTMLImageElement | null
    expect(img).not.toBeNull()
    const leaderSlug = leaderSlugFromHeroArt('/assets/heroes/tassadar.png')
    const file = moduleMarkerFile('protoss', 'AIR_SUPPORT')
    const expectedSrc = moduleBaseFrontCropRect(leaderSlug, file)
      ? moduleMarkerFrontArt(leaderSlug, file)
      : moduleMarkerArt(leaderSlug, file)
    expect(img!.getAttribute('src')).toBe(expectedSrc)
    expect(img!.getAttribute('alt')).toBe('Air Support Module')
  })

  it("also renders Brood War's Defensive module, which acts during a battle (MOD-BW-120)", () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [
            { race: 'protoss', type: 'ASSIST' },
            { race: 'protoss', type: 'DEFENSIVE' },
            { race: 'protoss', type: 'OFFENSIVE' },
          ],
          opponent: [],
        },
      }),
    )
    useGameStore.setState({ players: [player('p-viewer', '/assets/heroes/tassadar.png')] })
    mount(<CombatModulesStrip side="viewer" />)

    const imgs = document.querySelectorAll('.hud-combat-modules--viewer img')
    expect(Array.from(imgs, (img) => img.getAttribute('alt'))).toEqual(['Defensive Module'])
  })

  it('renders the label and zero icons when a side has only non-air-support modules', () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [
            { race: 'protoss', type: 'SUPPLY' },
            { race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' },
          ],
          opponent: [],
        },
      }),
    )
    mount(<CombatModulesStrip side="viewer" />)

    // Label is rendered
    const label = document.querySelector('.hud-combat-modules--viewer .hud-combat-modules__label')
    expect(label?.textContent).toBe('Active Modules')

    // But no row, no icons, no fallbacks
    const root_ = document.querySelector('.hud-combat-modules--viewer')
    expect(root_!.querySelector('.hud-combat-modules__row')).toBeNull()
    expect(root_!.querySelectorAll('img').length).toBe(0)
    expect(root_!.querySelectorAll('.hud-combat-modules__fallback').length).toBe(0)
  })
})

describe('CombatModulesStrip — fallback text when module art is unavailable', () => {
  it('degrades to a text label when moduleMarkerFile returns empty for an AIR_SUPPORT module', () => {
    // Mock moduleMarkerFile to return '' for protoss AIR_SUPPORT, simulating a missing marker
    // (currently only (zerg, SUPPLY) is missing, but the defensive branch must handle any future
    // race/type pair added to MODULE_MARKER_MISSING)
    vi.mocked(moduleMarkerFile).mockReturnValue('')

    useCombatStore.setState(
      battle({
        modules: {
          viewer: [{ race: 'protoss', type: 'AIR_SUPPORT' }],
          opponent: [],
        },
      }),
    )
    useGameStore.setState({ players: [player('p-viewer', '/assets/heroes/tassadar.png')] })
    mount(<CombatModulesStrip side="viewer" />)

    // The icon container is still rendered (row exists)
    const row = document.querySelector('.hud-combat-modules--viewer .hud-combat-modules__row')
    expect(row).not.toBeNull()

    // Exactly one icon wrapper renders
    const icons = document.querySelectorAll('.hud-combat-modules--viewer .hud-combat-modules__icon')
    expect(icons.length).toBe(1)

    // But no <img> tag — the fallback text is rendered instead
    const img = document.querySelector('.hud-combat-modules--viewer img')
    expect(img).toBeNull()

    // The fallback span contains the module's display name
    const fallback = document.querySelector(
      '.hud-combat-modules--viewer .hud-combat-modules__fallback',
    ) as HTMLElement | null
    expect(fallback).not.toBeNull()
    expect(fallback!.textContent).toBe('Air Support Module')

    // The icon span carries the title attribute for hover text
    expect(icons[0]!.getAttribute('title')).toBe('Air Support Module')
  })
})
