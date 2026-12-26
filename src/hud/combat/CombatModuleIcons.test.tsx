// @vitest-environment jsdom
/** The modules that act in a battle, as icons on each player's plate in the header. */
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
import { CombatModuleIcons } from './CombatModuleIcons'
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

/** A minimal, self-consistent battle. `CombatModuleIcons` never reads `skirmishes`/`units`/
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

const icons = () => [...container.querySelectorAll('img')].map((img) => img.getAttribute('alt'))

/** The art the build panel uses for the same module. */
function markerArt(heroArt: string): string {
  const leader = leaderSlugFromHeroArt(heroArt)
  const file = moduleMarkerFile('protoss', 'AIR_SUPPORT')
  return moduleBaseFrontCropRect(leader, file)
    ? moduleMarkerFrontArt(leader, file)
    : moduleMarkerArt(leader, file)
}

describe('CombatModuleIcons', () => {
  it('takes no space at all without modules', () => {
    useCombatStore.setState(
      battle({ modules: { viewer: [], opponent: [{ race: 'protoss', type: 'AIR_SUPPORT' }] } }),
    )
    mount(<CombatModuleIcons side="viewer" />)
    expect(container.innerHTML).toBe('')
  })

  it('shows only the modules that act in a battle, one icon each', () => {
    useCombatStore.setState(
      battle({
        modules: {
          viewer: MODULE_TYPES.map((type) => ({ race: 'protoss' as const, type })),
          opponent: [
            { race: 'protoss', type: 'AIR_SUPPORT' },
            { race: 'protoss', type: 'AIR_SUPPORT' },
          ],
        },
      }),
    )
    mount(<CombatModuleIcons side="viewer" />)
    expect(icons()).toEqual(['Air Support Module', 'Defensive Module'])
    act(() => root!.render(<CombatModuleIcons side="opponent" />))
    expect(icons()).toEqual(['Air Support Module', 'Air Support Module'])
  })

  it.each([
    ['viewer', '/assets/heroes/tassadar.png'],
    ['opponent', '/assets/heroes/aldaris.png'],
  ] as const)('uses the art of the player on the %s side', (side, heroArt) => {
    const modules = {
      viewer: [],
      opponent: [],
      [side]: [{ race: 'protoss' as const, type: 'AIR_SUPPORT' as const }],
    }
    useCombatStore.setState(battle({ modules }))
    useGameStore.setState({
      players: [
        player('p-viewer', '/assets/heroes/tassadar.png'),
        player('p-opp', '/assets/heroes/aldaris.png'),
      ],
    })
    mount(<CombatModuleIcons side={side} />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe(markerArt(heroArt))
  })

  it('writes the name where there is no art', () => {
    vi.mocked(moduleMarkerFile).mockReturnValue('')
    useCombatStore.setState(
      battle({ modules: { viewer: [{ race: 'protoss', type: 'AIR_SUPPORT' }], opponent: [] } }),
    )
    mount(<CombatModuleIcons side="viewer" />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('Air Support Module')
  })
})
