// @vitest-environment jsdom
/**
 * CombatScene.test — proves the COMPOSITION (doc 03 §7, doc 08 §3): exactly the five documented
 * children are rendered, each with exactly the props doc 03 §6's sketch specifies, so B.4/B.5/D.3
 * can trust the props their own stub already declares without re-deriving them by reading this file.
 *
 * `@react-three/fiber`'s `Canvas` is mocked as a plain pass-through (not the repo's usual
 * `Canvas: () => null` — that would make every child below unreachable, which is exactly what this
 * file needs to disprove). Every composed child is mocked to a prop-recording stub instead of its
 * real body, so this test is independent of B.4/B.5/D.3's own landing state or content.
 */
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls: Record<string, unknown> = {}

vi.mock('@react-three/fiber', () => ({
  Canvas: (props: { children: ReactNode }) => <>{props.children}</>,
}))

vi.mock('./CombatCameraRig', () => ({
  CombatCameraRig: (props: unknown) => {
    calls.CombatCameraRig = props
    return null
  },
}))

vi.mock('./CombatBackdrop', () => ({
  CombatBackdrop: (props: unknown) => {
    calls.CombatBackdrop = props
    return null
  },
}))

vi.mock('./CombatSkirmishRows', () => ({
  CombatSkirmishRows: (props: unknown) => {
    calls.CombatSkirmishRows = props
    return null
  },
}))

vi.mock('./CombatDragGhost', () => ({
  CombatDragGhost: (props: unknown) => {
    calls.CombatDragGhost = props
    return null
  },
}))

vi.mock('../common/staging/PieceLights', () => ({
  PieceLights: () => {
    calls.PieceLights = true
    return null
  },
}))

import { CombatScene } from './CombatScene'
import type { CombatSlotTable } from './combatTypes'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'

const TABLE: CombatSlotTable = {
  slots: [
    {
      id: 'sk0-viewer-frontline',
      row: 0,
      side: 'viewer',
      kind: 'frontline',
      index: 0,
      position: [0.55, 0, 0],
      half: [0.22, 0.22],
    },
  ],
  rowCount: 1,
  halfExtentX: 2,
  rowPitch: 1.05,
  cardColumn: { viewer: 2.1, opponent: 2.1 },
  distance: 9.4,
}

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  for (const key of Object.keys(calls)) delete calls[key]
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

describe('CombatScene — composes exactly the five documented children (doc 03 §6)', () => {
  it('renders CombatCameraRig with only `distance`', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    expect(calls.CombatCameraRig).toEqual({ distance: 9.4 })
  })

  it('renders PieceLights (verbatim reuse, zero props — H4)', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    expect(calls.PieceLights).toBe(true)
  })

  it('renders CombatBackdrop with textureUrl=null (the store\'s default EMPTY_COMBAT_STATE planetId, unmapped) and the SAME table instance (no copy)', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    expect(calls.CombatBackdrop).toEqual({ textureUrl: null, table: TABLE, distance: 9.4 })
    expect((calls.CombatBackdrop as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it(
    '[Iteration 8, single-plane-backdrop task] CombatBackdrop gets the EXACT SAME `distance` as ' +
      'CombatCameraRig — the single image plane is positioned relative to the camera, so a ' +
      'divergence here is how the backdrop would end up in front of a unit',
    () => {
      act(() => {
        root = createRoot(container)
        root.render(<CombatScene table={TABLE} distance={9.4} />)
      })
      const backdrop = calls.CombatBackdrop as { distance: number }
      const rig = calls.CombatCameraRig as { distance: number }
      const ghost = (calls.CombatDragGhost as { table: { distance: number } }).table
      expect(backdrop.distance).toBe(rig.distance)
      expect(backdrop.distance).toBe(ghost.distance)
    },
  )

  it(
    '[Iteration 8, real-backdrop-art task] a mapped (planetId, areaIndex) in the store resolves ' +
      'to the real backdrop url — proves the wiring, not just the null-degrade case above',
    () => {
      useCombatStore.setState({ ...EMPTY_COMBAT_STATE, planetId: 'tarsonis', areaIndex: 1 })
      act(() => {
        root = createRoot(container)
        root.render(<CombatScene table={TABLE} distance={9.4} />)
      })
      expect(calls.CombatBackdrop).toEqual({
        textureUrl: '/assets/combat/backdrops/desert_gas.png',
        table: TABLE,
        distance: 9.4,
      })
    },
  )

  it('an unmapped planetId in the store still degrades to textureUrl=null, not a throw', () => {
    useCombatStore.setState({ ...EMPTY_COMBAT_STATE, planetId: 'not-a-real-planet', areaIndex: 0 })
    expect(() => {
      act(() => {
        root = createRoot(container)
        root.render(<CombatScene table={TABLE} distance={9.4} />)
      })
    }).not.toThrow()
    expect(calls.CombatBackdrop).toEqual({ textureUrl: null, table: TABLE, distance: 9.4 })
  })

  it('renders CombatSkirmishRows with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    expect(calls.CombatSkirmishRows).toEqual({ table: TABLE })
    expect((calls.CombatSkirmishRows as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('gives CombatDragGhost the table the field is drawn from', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    expect(calls.CombatDragGhost).toEqual({ table: TABLE })
  })

  it('re-renders with a new table/distance thread the new values to every consumer', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatScene table={TABLE} distance={9.4} />)
    })
    const table2: CombatSlotTable = { ...TABLE, slots: [], rowCount: 0, halfExtentX: 2.76 }
    act(() => {
      root!.render(<CombatScene table={table2} distance={7.2} />)
    })
    expect(calls.CombatCameraRig).toEqual({ distance: 7.2 })
    expect(calls.CombatDragGhost).toEqual({ table: table2 })
    expect(calls.CombatBackdrop).toEqual({ textureUrl: null, table: table2, distance: 7.2 })
    expect(calls.CombatSkirmishRows).toEqual({ table: table2 })
  })
})
