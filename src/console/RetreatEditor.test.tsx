// @vitest-environment jsdom
/**
 * The `unitList` editor also serves Warp Gate, Covert Operations and Conclave Fleet moves. It used
 * to list only units in an open battle's area, so outside a battle it showed "no eligible units to
 * retreat" for all three. It now offers the units the engine's canonical candidate carries.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView } from 'sc-console/core'
import { RetreatEditor } from './RetreatEditor'

const zealot = (index: number) => ({ owner: 'player1', type: 'zealot', index })
const warp = {
  '@type': 'UseWarpGateRelocation',
  player: 'player1',
  units: [zealot(1), zealot(2)],
  planet: 'halcyon',
  areaIndex: 0,
} as unknown as Command
const regroupingView = {
  player: 'player1',
  state: { flow: { stack: [] }, units: [] },
} as unknown as PlayerView

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('RetreatEditor on a Warp Gate relocation', () => {
  it('lists the warping units, all ticked, and sends the narrowed set', () => {
    const onConfirm = vi.fn()
    act(() =>
      root.render(
        <RetreatEditor
          command={warp}
          view={regroupingView}
          catalog={undefined}
          onConfirm={onConfirm}
          onCancel={() => {}}
        />,
      ),
    )
    const boxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    expect(boxes).toHaveLength(2)
    expect([...boxes].every((b) => b.checked)).toBe(true)
    expect(container.textContent).toContain('warping 2 unit(s)')
    expect(container.textContent).not.toContain('retreat')

    act(() => boxes[0]!.click())
    const confirm = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Confirm',
    )!
    act(() => confirm.click())
    expect(onConfirm).toHaveBeenCalledWith({ ...warp, units: [zealot(2)] })
  })
})
