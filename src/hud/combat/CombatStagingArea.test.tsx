// @vitest-environment jsdom
/**
 * CombatStagingArea.test.tsx — milestone B.6 (doc 07 §3), the H4 reuse gate applied to band 2.
 *
 * ## The two `@react-three/fiber` mocks, and why they differ from every other combat test
 *
 * Every other combat test (`CombatViewport.test.tsx`, `SetupStaging.test.tsx`,
 * `BuildingModal.units.test.tsx`) stubs `<Canvas>` as `() => null` — its children never mount, so
 * those files can only prove a tile's OUTER DOM (`.hud-staging-tile`, its label, its modifier
 * class), never what `model` prop actually reached the canvas. That is not enough here: doc 08 §6
 * makes "a placeholder, a text label, or a hand-rolled equivalent where [a real 3D renderer] was
 * specified" a FAILED milestone "however green the tests are" — the whole point of this file is to
 * catch exactly that regression, so it needs the model to actually render.
 *
 * So `<Canvas>` here is mocked as a transparent pass-through (renders its `children`, nothing else)
 * rather than `() => null`. `PieceLights` (plain R3F intrinsics — `<ambientLight>`/
 * `<directionalLight>`, no hooks) mounts for real under that, exactly as `CardMarker.test.tsx`
 * mounts real R3F intrinsics directly with plain `react-dom` — no WebGL context is needed because
 * nothing here uses one.
 *
 * The real `<UnitModel>` cannot mount this way, though: `useUnitModel` calls R3F's `useLoader`
 * (mocked to `() => null` — the standing convention, since jsdom can't load an `.obj`), and
 * `useUnitModel`'s own body then calls `obj.updateMatrixWorld(...)` on that `null`, which throws.
 * So `scene/map/tokens/UnitModel` is mocked at the module boundary to a tiny stub that renders a
 * `data-*`-tagged `<div>` from its OWN props — the same "mock the child, assert the props it
 * received" technique `StagingModal.technologyHover.test.tsx` uses for `StagingCanvas`. This proves
 * the exact thing H4 cares about: `CombatStagingArea`'s production code constructs a real
 * `<UnitModel modelUrl=... color=... scale=... />` element (imported from the SAME module the map's
 * own tokens use) and hands it to `StagingTile` as `model` — not a `<span>` with the unit's name in
 * it, which is what iteration 7 shipped in the sibling surface this file is guarding against.
 */
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: (props: { children?: ReactNode }) => <>{props.children}</>,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

interface CapturedModel {
  modelUrl: string
  color: string
  scale?: number
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({ modelUrl: props.modelUrl, color: props.color, scale: props.scale })
    return (
      <div
        className="test-unit-model-stub"
        data-model-url={props.modelUrl}
        data-color={props.color}
        data-scale={props.scale}
      />
    )
  },
}))

import { playerColor, raceColor } from '../../state/palette'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import type { PlayerSummary } from '../../engine/types'
import { CombatDragContext } from './combatDragApi'
import { CombatStagingArea } from './CombatStagingArea'
import type { CombatState, CombatUnit } from './combatTypes'

const V1: CombatUnit = { id: 'v-marine-1', owner: 'p-viewer', unitDefId: 'marine', race: 'terran', assist: false }
const V2: CombatUnit = { id: 'v-firebat-1', owner: 'p-viewer', unitDefId: 'firebat', race: 'terran', assist: false }
const O1: CombatUnit = { id: 'o-zealot-1', owner: 'p-opponent', unitDefId: 'zealot', race: 'protoss', assist: false }

function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: 'p-opponent',
    defender: 'p-viewer',
    viewer: 'p-viewer',
    units: { [V1.id]: V1, [V2.id]: V2, [O1.id]: O1 },
    // Mirrors EXAMPLE_BATTLE's own shape (doc 06 §3.1's CORRECTION): the viewer has leftovers, the
    // opponent's staging is empty — the required empty-panel case.
    staging: { viewer: [V1.id, V2.id], opponent: [] },
    ...overrides,
  }
}

function player(id: string, colorIndex: number): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'terran',
    colorIndex,
    conquestPoints: 0,
    isActive: false,
    heroArt: `/assets/heroes/${id}.png`,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(side: 'viewer' | 'opponent', startDrag: (...args: unknown[]) => void = () => {}): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragContext.Provider value={{ startDrag: startDrag as never }}>
        <CombatStagingArea side={side} />
      </CombatDragContext.Provider>,
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedModels = []
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState({ players: [] })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState({ players: [] })
})

describe('CombatStagingArea — mount safety', () => {
  it('mounts both sides without throwing when the battle is empty', () => {
    expect(() => mount('opponent')).not.toThrow()
    expect(document.querySelector('.hud-combat-staging--opponent')).not.toBeNull()
  })
})

describe('CombatStagingArea — the tiles are real StagingTiles carrying a real UnitModel (H4)', () => {
  it('renders one .hud-staging-tile per staged unit — the shared component, not a hand-rolled tile', () => {
    useCombatStore.setState(battle())
    mount('viewer')
    const tiles = document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile')
    expect(tiles.length).toBe(2)
    // Structural: StagingTile's own label element, carrying the resolved display name, not the raw
    // unitDefId and not a placeholder.
    const labels = [...document.querySelectorAll('.hud-combat-staging--viewer .hud-staging-tile__label')]
    expect(labels.map((l) => l.textContent)).toEqual(['Marine', 'Firebat'])
  })

  it('hands StagingTile a real <UnitModel>, resolved via unitModelFor — not a label standing in for it', () => {
    useCombatStore.setState(battle())
    mount('viewer')
    // The mocked UnitModel actually mounted (inside the pass-through <Canvas>), proving the
    // production component's `model` prop is a real <UnitModel> element and not e.g. a <span> of
    // text — the exact regression class doc 08 §6 names.
    expect(capturedModels.length).toBe(2)
    expect(capturedModels.every((m) => m.modelUrl.length > 0)).toBe(true)
    // marine/firebat resolve to DIFFERENT model urls — proves the real per-unit unitDefId reached
    // unitModelFor rather than one hard-coded/shared model.
    expect(new Set(capturedModels.map((m) => m.modelUrl)).size).toBe(2)
  })

  it('colours a unit through playerColor(colorIndex) when the owner resolves in gameStore.players', () => {
    useGameStore.setState({ players: [player('p-viewer', 4)] })
    useCombatStore.setState(battle())
    mount('viewer')
    expect(capturedModels.every((m) => m.color === playerColor(4))).toBe(true)
  })

  it('degrades to raceColor(unit.race) when the owner is not in gameStore.players (never throws)', () => {
    // EXAMPLE_BATTLE's own real shape: the opponent player id has no gameStore.players entry.
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    expect(() => mount('opponent')).not.toThrow()
    expect(capturedModels.length).toBe(1)
    expect(capturedModels[0].color).toBe(raceColor('protoss'))
  })
})

describe('CombatStagingArea — empty state: the caption alone, the panel keeps its DOM shape', () => {
  it('the opponent panel (empty in this fixture) still renders its caption and container, no tiles', () => {
    useCombatStore.setState(battle())
    mount('opponent')
    const panel = document.querySelector('.hud-combat-staging--opponent')
    expect(panel).not.toBeNull()
    expect(panel!.querySelector('.hud-combat-staging__caption')!.textContent).toBe('Staging Area')
    expect(panel!.querySelectorAll('.hud-staging-tile').length).toBe(0)
    // No inline height/size ever set from content — the panel's height comes from the containing
    // band (CombatViewport.css's --combat-staging-h), never from this component.
    expect((panel as HTMLElement).style.height).toBe('')
  })

  it('the SAME panel, populated, keeps the identical outer class — only the tile count differs', () => {
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    mount('opponent')
    const panel = document.querySelector('.hud-combat-staging--opponent')!
    expect(panel.className).toBe('hud-combat-staging hud-combat-staging--opponent')
    expect(panel.querySelectorAll('.hud-staging-tile').length).toBe(1)
  })
})

describe('CombatStagingArea — overflow: many units render into ONE scrolling row, never a second panel', () => {
  it('renders every unit into the same .hud-combat-staging__tiles container', () => {
    const many: Record<string, CombatUnit> = {}
    const ids: string[] = []
    for (let i = 0; i < 12; i++) {
      const id = `v-extra-${i}`
      many[id] = { id, owner: 'p-viewer', unitDefId: 'marine', race: 'terran', assist: false }
      ids.push(id)
    }
    useCombatStore.setState(battle({ units: many, staging: { viewer: ids, opponent: [] } }))
    mount('viewer')
    const containers = document.querySelectorAll('.hud-combat-staging--viewer .hud-combat-staging__tiles')
    expect(containers.length).toBe(1)
    expect(containers[0].querySelectorAll('.hud-staging-tile').length).toBe(12)
    // Exactly one panel — a wide side never spawns a second row/panel to fit its contents.
    expect(document.querySelectorAll('.hud-combat-staging--viewer').length).toBe(1)
  })
})

describe('CombatStagingArea — only the viewer panel is a drag source (README D3, the ask)', () => {
  it('the viewer tile starts a combatUnit drag through the real useCombatDrag()/CombatDragContext', () => {
    useCombatStore.setState(battle())
    const startDrag = vi.fn()
    mount('viewer', startDrag)
    const tile = document.querySelector('.hud-combat-staging--viewer .hud-staging-tile') as HTMLElement
    expect(tile).not.toBeNull()
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 12, clientY: 34 }),
      )
    })
    expect(startDrag).toHaveBeenCalledTimes(1)
    const [payload, x, y] = startDrag.mock.calls[0]
    expect(payload).toMatchObject({ kind: 'combatUnit', unitId: V1.id, from: { kind: 'staging' } })
    expect(x).toBe(12)
    expect(y).toBe(34)
  })

  it('the opponent tile attaches NO pointer handler — pointerdown never reaches startDrag', () => {
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    const startDrag = vi.fn()
    mount('opponent', startDrag)
    const tile = document.querySelector('.hud-combat-staging--opponent .hud-staging-tile') as HTMLElement
    expect(tile).not.toBeNull()
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 12, clientY: 34 }),
      )
    })
    expect(startDrag).not.toHaveBeenCalled()
  })

  it('the opponent panel is NOT dimmed/disabled-looking — full opacity, no aria-disabled', () => {
    useCombatStore.setState(battle({ staging: { viewer: [], opponent: [O1.id] } }))
    mount('opponent')
    const tile = document.querySelector('.hud-combat-staging--opponent .hud-staging-tile') as HTMLElement
    expect(tile.getAttribute('aria-disabled')).toBeNull()
    expect(tile.className).not.toMatch(/disabled/i)
    const panel = document.querySelector('.hud-combat-staging--opponent') as HTMLElement
    expect(panel.className).not.toMatch(/disabled/i)
  })
})
