// @vitest-environment jsdom
/** Render test for the shared Inventory-tile annotations. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CostReadout, InPlayCount } from './InventoryReadout'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function render(ui: React.ReactElement) {
  act(() => {
    root = createRoot(container)
    root.render(ui)
  })
}

describe('<InPlayCount>', () => {
  it('renders NOTHING — no element at all — when count is undefined (absent total)', () => {
    render(<InPlayCount count={undefined} />)
    expect(container.innerHTML).toBe('')
  })

  it('renders "<inPlay>/<total>" when count is present', () => {
    render(<InPlayCount count={{ inPlay: 3, total: 6 }} />)
    expect(container.querySelector('.inventory-readout__inplay')!.textContent).toBe('3/6')
  })

  it('renders a genuine zero as "0/N", not as absent', () => {
    render(<InPlayCount count={{ inPlay: 0, total: 5 }} />)
    expect(container.querySelector('.inventory-readout__inplay')!.textContent).toBe('0/5')
  })
})

describe('<CostReadout>', () => {
  it('renders both resource values with the icon-based markup, one <img> per type', () => {
    render(<CostReadout cost={{ crystal: 2, gas: 1 }} />)
    const crystal = container.querySelector('.inventory-readout__cost-item--crystal')!
    const gas = container.querySelector('.inventory-readout__cost-item--gas')!
    expect(crystal.textContent).toBe('2')
    expect(gas.textContent).toBe('1')
    expect(crystal.querySelector('img')).not.toBeNull()
    expect(gas.querySelector('img')).not.toBeNull()
  })

  it("labels each value with RESOURCE_LABEL's wording ('Minerals', never 'Crystal')", () => {
    render(<CostReadout cost={{ crystal: 2, gas: 1 }} />)
    const crystal = container.querySelector('.inventory-readout__cost-item--crystal')!
    expect(crystal.getAttribute('title')).toBe('Minerals 2')
  })
})
