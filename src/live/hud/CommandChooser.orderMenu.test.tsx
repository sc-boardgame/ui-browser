// @vitest-environment jsdom
import type { Command } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const submitChosen = vi.hoisted(() => vi.fn())
vi.mock('../liveGestures', () => ({
  submitChosen,
  liveLabelCtx: () => ({ catalog: { planetName: () => 'Char' } }),
}))

import { CommandChooser } from './CommandChooser'
import { useChooserStore } from './chooserStore'
import type { ChooserRequest } from './chooserStore'

const order = (type: string, special = false) =>
  ({ '@type': 'PlaceOrder', planet: 'char', type, special }) as unknown as Command

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  submitChosen.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<CommandChooser />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useChooserStore.setState({ request: null })
})

function open(request: Partial<ChooserRequest>) {
  act(() =>
    useChooserStore.getState().open({ candidates: [], screenX: 100, screenY: 100, ...request }),
  )
}
const item = (label: string) =>
  host.querySelector<HTMLButtonElement>(`[role="menuitem"][aria-label="${label}"]`)

describe('the order menu', () => {
  it('shows every order as a token, and marks the ones that are used up', () => {
    open({ candidates: [order('BUILD'), order('MOBILIZE')] })
    expect(host.querySelector('.live-chooser__title')?.textContent).toBe('Order on Char')
    expect(item('Build order')!.disabled).toBe(false)
    expect(item('Research order, none left')!.disabled).toBe(true)
    expect(item('Research order, none left')!.textContent).toContain('None left')
  })

  it('places the order that was pressed, normal or special', () => {
    const special = order('BUILD', true)
    open({ candidates: [order('BUILD'), special] })
    act(() => item('Special Build order')!.click())
    expect(submitChosen).toHaveBeenCalledExactlyOnceWith(special)
  })

  it('offers a Star order only when there is one', () => {
    open({ candidates: [order('BUILD')] })
    expect(host.textContent).not.toContain('Star')
    open({ candidates: [order('BUILD'), order('STAR')] })
    expect(item('Star order')).not.toBeNull()
  })

  it('offers the Defend order beside the others', () => {
    const onPick = vi.fn()
    open({
      candidates: [order('BUILD')],
      extraRows: [{ label: 'place a Defend order on Char', onPick, order: 'defend' }],
    })
    act(() => item('Place a Defend order on Char')!.click())
    expect(onPick).toHaveBeenCalledOnce()
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('closes with its button and with Escape', () => {
    open({ candidates: [order('BUILD')] })
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Cancel"]')!.click())
    expect(host.querySelector('.live-chooser')).toBeNull()
    open({ candidates: [order('BUILD')] })
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(host.querySelector('.live-chooser')).toBeNull()
    expect(submitChosen).not.toHaveBeenCalled()
  })
})
