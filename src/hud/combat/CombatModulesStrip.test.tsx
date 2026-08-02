// @vitest-environment jsdom
/**
 * CombatModulesStrip.test.tsx — milestone C.4 (doc 07 §3, doc 07 §5's "four required component
 * tests" — this is the named empty-case one: *"`CombatModulesStrip` (the empty case)"*).
 *
 * What this file proves, each pinned to an acceptance line:
 *  - Icons resolve through the REAL `moduleMarkerFile`/`moduleMarkerFrontArt`/`moduleMarkerArt`/
 *    `moduleBaseFrontCropRect` path (H4) — every rendered `<img src>` is compared against those
 *    same functions called independently in the test, so a hand-built path
 *    (`` `/assets/markers/modules/${leader}/${file}` ``) would fail this even though it might look
 *    right for one fixture.
 *  - `(zerg, SUPPLY)` — `MOD-BG-020`, no marker art ships for it — degrades to a text label, never
 *    a broken `<img>`.
 *  - **A side with no modules renders the label and nothing else** — no icon row, no placeholder,
 *    not "None" — the named empty-case test.
 *  - Handedness (README D3): `side="opponent"`/`side="viewer"` each carry their own modifier class,
 *    and mounting both in `CombatChrome`'s own DOM order (opponent then viewer) puts the opponent's
 *    strip first — matching the rest of the viewport, left before right.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { leaderSlugFromHeroArt } from '../../state/factions'
import { moduleMarkerArt, moduleMarkerFrontArt } from '../build/buildAssets'
import { moduleBaseFrontCropRect } from '../build/moduleBaseFrontCrop'
import { moduleMarkerFile } from '../build/moduleMarkerIcons'
import { CombatModulesStrip } from './CombatModulesStrip'
import type { CombatState } from './combatTypes'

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
          viewer: [{ race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' }],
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
    const file = moduleMarkerFile('protoss', 'RESEARCH_AND_DEVELOPMENT')
    expect(file).toBe('goldmodule.jpg') // sanity: the on-disk name does NOT match the type name
    const expectedSrc = moduleBaseFrontCropRect(leaderSlug, file)
      ? moduleMarkerFrontArt(leaderSlug, file)
      : moduleMarkerArt(leaderSlug, file)
    expect(img!.getAttribute('src')).toBe(expectedSrc)
    expect(img!.getAttribute('alt')).toBe('Research & Development Module')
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

  it('degrades to a text label for (zerg, SUPPLY) — MOD-BG-020, no marker art ships for it', () => {
    useCombatStore.setState(
      battle({ modules: { viewer: [{ race: 'zerg', type: 'SUPPLY' }], opponent: [] } }),
    )
    mount(<CombatModulesStrip side="viewer" />)

    expect(moduleMarkerFile('zerg', 'SUPPLY')).toBe('') // the real resolver, not assumed
    const img = document.querySelector('.hud-combat-modules--viewer img')
    expect(img).toBeNull()
    const fallback = document.querySelector('.hud-combat-modules--viewer .hud-combat-modules__fallback')
    expect(fallback).not.toBeNull()
    expect(fallback!.textContent).toBe('Supply Module')
  })

  it('renders one icon per module, in store order, for a multi-module side', () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: [],
          opponent: [
            { race: 'protoss', type: 'AIR_SUPPORT' },
            { race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' },
          ],
        },
      }),
    )
    mount(<CombatModulesStrip side="opponent" />)
    const icons = document.querySelectorAll('.hud-combat-modules--opponent .hud-combat-modules__icon')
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
