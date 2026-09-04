// @vitest-environment jsdom
/**
 * useTileContextSlot.test.tsx — the React wiring between a tile and the context budget.
 *
 * `state/webglContextBudget.test.ts` owns the POLICY (who gets a slot). This file owns what only a
 * mounted component can be wrong about: that a tile asks only while it wants one, that it gives the
 * slot back on unmount as well as on scrolling out, and that the count therefore cannot drift
 * upwards over a session — which is the failure that would silently re-create the very defect the
 * budget exists to prevent.
 *
 * Uses `react-dom/client` + React's own `act`, mirroring `live/hud/CommandsArea.test.tsx` (no
 * testing-library — not a repo dependency).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useTileContextSlot } from './useTileContextSlot'
import { useTileContextBudget } from '../../../state/webglContextBudget'

/** One tile: asks for a slot while `wanted`, and reports the verdict into `granted`. */
function Tile({ wanted, onVerdict }: { wanted: boolean; onVerdict: (v: boolean) => void }) {
  const slot = useTileContextSlot(wanted)
  onVerdict(slot)
  return null
}

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => root.render(node))
}

function granted(): number {
  return useTileContextBudget.getState().granted.length
}

beforeEach(() => {
  useTileContextBudget.getState().resetForTest(3)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useTileContextBudget.getState().resetForTest()
})

describe('a tile holds a slot exactly while it wants one', () => {
  it('asks on mount and is granted when there is room', () => {
    const verdicts: boolean[] = []
    render(<Tile wanted onVerdict={(v) => verdicts.push(v)} />)
    expect(granted()).toBe(1)
    expect(verdicts.at(-1)).toBe(true)
  })

  it('an off-screen tile asks for nothing at all', () => {
    const verdicts: boolean[] = []
    render(<Tile wanted={false} onVerdict={(v) => verdicts.push(v)} />)
    expect(granted()).toBe(0)
    expect(verdicts.at(-1)).toBe(false)
  })

  it('scrolling out releases the slot; scrolling back in re-takes it', () => {
    const verdicts: boolean[] = []
    render(<Tile wanted onVerdict={(v) => verdicts.push(v)} />)
    expect(granted()).toBe(1)

    render(<Tile wanted={false} onVerdict={(v) => verdicts.push(v)} />)
    expect(granted()).toBe(0)
    expect(verdicts.at(-1)).toBe(false)

    render(<Tile wanted onVerdict={(v) => verdicts.push(v)} />)
    expect(granted()).toBe(1)
    expect(verdicts.at(-1)).toBe(true)
  })

  it('unmounting releases the slot — closing an overlay hands every one back', () => {
    render(
      <>
        <Tile wanted onVerdict={() => {}} />
        <Tile wanted onVerdict={() => {}} />
        <Tile wanted onVerdict={() => {}} />
      </>,
    )
    expect(granted()).toBe(3)

    render(<></>)
    expect(granted()).toBe(0)
  })
})

describe('the cap actually binds, and nothing drifts', () => {
  it('a fourth tile under a budget of 3 is refused, and the first three are not disturbed', () => {
    const verdicts = new Map<string, boolean>()
    const tile = (id: string) => <Tile key={id} wanted onVerdict={(v) => verdicts.set(id, v)} />
    render(<>{['a', 'b', 'c', 'd'].map(tile)}</>)

    expect(granted()).toBe(3)
    expect([...verdicts.values()].filter(Boolean)).toHaveLength(3)
    expect([...verdicts.values()].filter((v) => !v)).toHaveLength(1)
  })

  it('the refused tile is served the moment a granted one goes away', () => {
    const verdicts = new Map<string, boolean>()
    const tile = (id: string) => <Tile key={id} wanted onVerdict={(v) => verdicts.set(id, v)} />

    render(<>{['a', 'b', 'c', 'd'].map(tile)}</>)
    expect(verdicts.get('d')).toBe(false)

    render(<>{['b', 'c', 'd'].map(tile)}</>)
    expect(granted()).toBe(3)
    expect(verdicts.get('d')).toBe(true)
  })

  it('mounting and unmounting the same page repeatedly does not leak slots', () => {
    // The drift failure: if a slot were released a render late, or not at all on unmount, a session
    // would creep up to the cap and start refusing canvases for no reason.
    for (let i = 0; i < 10; i++) {
      render(
        <>
          <Tile wanted onVerdict={() => {}} />
          <Tile wanted onVerdict={() => {}} />
        </>,
      )
      expect(granted()).toBe(2)
      render(<></>)
      expect(granted()).toBe(0)
    }
  })

  it('two tiles rendering the same thing are two distinct claims, never one shared id', () => {
    render(
      <>
        <Tile wanted onVerdict={() => {}} />
        <Tile wanted onVerdict={() => {}} />
      </>,
    )
    expect(granted()).toBe(2)
    expect(new Set(useTileContextBudget.getState().granted).size).toBe(2)
  })
})
