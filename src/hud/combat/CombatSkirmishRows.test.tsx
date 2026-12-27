// @vitest-environment jsdom
/**
 * CombatSkirmishRows.test — proves the COMPOSITION: exactly the five documented children are
 * rendered, each handed the SAME `table` instance (no copy), so C.2/D.3/F.5 can trust the prop
 * their own stub already declares without re-deriving it by reading this file.
 *
 * `CombatChoiceOverlay` was added as the fifth — same discipline, same one-line mount, and the
 * same reason it is asserted here rather than trusted: this file is the only place that can
 * prove the child is mounted at all and handed the real table instance.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls: Record<string, unknown> = {}

vi.mock('./CombatMotion', () => import('./combatMotionStub'))
vi.mock('./CombatUnitSlots', () => ({
  CombatUnitSlots: (props: unknown) => {
    calls.CombatUnitSlots = props
    return null
  },
}))

vi.mock('./CombatCardSlots', () => ({
  CombatCardSlots: (props: unknown) => {
    calls.CombatCardSlots = props
    return null
  },
}))

vi.mock('./CombatSlotHighlights', () => ({
  CombatSlotHighlights: (props: unknown) => {
    calls.CombatSlotHighlights = props
    return null
  },
}))

vi.mock('./CombatSkirmishClickTargets', () => ({
  CombatSkirmishClickTargets: (props: unknown) => {
    calls.CombatSkirmishClickTargets = props
    return null
  },
}))

// The fifth child — the step-7/8 unit choosers. Mocked to a prop-recording stub like the other
// four, so this stays a test of the COMPOSITION and never of the overlay's own body (which has
// its own colocated test).
vi.mock('./CombatChoiceOverlay', () => ({
  CombatChoiceOverlay: (props: unknown) => {
    calls.CombatChoiceOverlay = props
    return null
  },
}))
vi.mock('./CombatRowNumbers', () => ({
  CombatRowNumbers: (props: unknown) => {
    calls.CombatRowNumbers = props
    return null
  },
}))

import { CombatSkirmishRows } from './CombatSkirmishRows'
import type { CombatSlotTable } from './combatTypes'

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
  distance: 9.6,
}

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  for (const key of Object.keys(calls)) delete calls[key]
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
})

describe('CombatSkirmishRows — composes the parts of the 3D board', () => {
  it('renders CombatUnitSlots with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatUnitSlots).toEqual({ table: TABLE })
    expect((calls.CombatUnitSlots as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('renders CombatCardSlots with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatCardSlots).toEqual({ table: TABLE })
    expect((calls.CombatCardSlots as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('renders CombatSlotHighlights with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatSlotHighlights).toEqual({ table: TABLE })
    expect((calls.CombatSlotHighlights as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('renders CombatSkirmishClickTargets with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatSkirmishClickTargets).toEqual({ table: TABLE })
    expect((calls.CombatSkirmishClickTargets as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('renders CombatChoiceOverlay with only `table`, the same instance', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatChoiceOverlay).toEqual({ table: TABLE })
    expect((calls.CombatChoiceOverlay as { table: CombatSlotTable }).table).toBe(TABLE)
  })

  it('numbers the rows to match the skirmish panels, and marks resolved ones', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(calls.CombatRowNumbers).toEqual({ rowCount: 1, rowPitch: 1.05, resolved: [] })
  })

  it('renders nothing else (no stray DOM, no other child)', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    expect(Object.keys(calls).sort()).toEqual(
      [
        'CombatCardSlots',
        'CombatChoiceOverlay',
        'CombatRowNumbers',
        'CombatSkirmishClickTargets',
        'CombatSlotHighlights',
        'CombatUnitSlots',
      ].sort(),
    )
    expect(container.innerHTML).toBe('')
  })

  it('a re-render with a new table instance threads it to every child', () => {
    act(() => {
      root = createRoot(container)
      root.render(<CombatSkirmishRows table={TABLE} />)
    })
    const table2: CombatSlotTable = { ...TABLE, slots: [], rowCount: 0, halfExtentX: 2.76 }
    act(() => {
      root!.render(<CombatSkirmishRows table={table2} />)
    })
    expect(calls.CombatUnitSlots).toEqual({ table: table2 })
    expect(calls.CombatCardSlots).toEqual({ table: table2 })
    expect(calls.CombatSlotHighlights).toEqual({ table: table2 })
    expect(calls.CombatSkirmishClickTargets).toEqual({ table: table2 })
    expect(calls.CombatChoiceOverlay).toEqual({ table: table2 })
  })
})
