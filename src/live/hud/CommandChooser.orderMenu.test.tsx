// @vitest-environment jsdom
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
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
import { useLiveStore } from '../liveStore'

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
  useLiveStore.setState({ wireView: null })
})

function open(request: Partial<ChooserRequest>) {
  act(() =>
    useChooserStore.getState().open({ candidates: [], screenX: 100, screenY: 100, ...request }),
  )
}
type Counts = Record<string, number>
const entries = (counts: Counts) => Object.entries(counts).map(([key, value]) => ({ key, value }))
function unused(normal: Counts, special: Counts) {
  const view = { unusedOrders: entries(normal), unusedSpecialOrders: entries(special) }
  act(() => useLiveStore.setState({ wireView: view as unknown as WirePlayerView }))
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

  it('says how many orders of each type are left', () => {
    unused({ BUILD: 2, MOBILIZE: 1, RESEARCH: 0 }, { BUILD: 1, MOBILIZE: 0, RESEARCH: 1 })
    open({ candidates: [order('BUILD'), order('BUILD', true), order('MOBILIZE')] })
    expect(item('Build order, 2 left')!.textContent).toContain('2 left')
    expect(item('Mobilize order, 1 left')!.textContent).toContain('1 left')
    expect(item('Research order, none left')!.disabled).toBe(true)
    expect(item('Special Build order, 1 left')!.disabled).toBe(false)
  })

  it('shows the golden token on a special order only', () => {
    open({ candidates: [order('BUILD'), order('BUILD', true)] })
    const art = (label: string) =>
      item(label)!.querySelector<HTMLElement>('[style*="background-image"]')!.style.backgroundImage
    expect(art('Build order')).toContain('/build.jpg')
    expect(art('Special Build order')).toContain('/buildgold.jpg')
  })

  it('keeps a used-up special order, greyed out, but hides one that is not allowed yet', () => {
    unused({ BUILD: 2, MOBILIZE: 2, RESEARCH: 2 }, { BUILD: 1, MOBILIZE: 0, RESEARCH: 1 })
    open({ candidates: [order('BUILD'), order('MOBILIZE'), order('RESEARCH')] })
    const usedUp = item('Special Mobilize order, none left')!
    expect(usedUp.disabled).toBe(true)
    act(() => usedUp.click())
    expect(submitChosen).not.toHaveBeenCalled()
    expect(item('Special Build order, 1 left')).toBeNull()
  })

  it('shows no counts when the server does not send them', () => {
    open({ candidates: [order('BUILD'), order('BUILD', true)] })
    expect(item('Build order')!.textContent).toBe('Build')
    expect(item('Special Build order')!.textContent).toBe('Special')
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
    const star = item('Star order')!.querySelector<HTMLElement>('.order-menu__token')!
    expect(star.style.backgroundImage).toContain('/star.jpg')
  })

  it('says what each way of executing a Star order does', () => {
    const execute = (starEffectiveType?: string, starTreatAsSpecial = false) =>
      ({ '@type': 'ExecuteOrder', starEffectiveType, starTreatAsSpecial }) as unknown as Command
    const rows = () => [...host.querySelectorAll('[role="menuitem"]')].map((r) => r.textContent)
    open({ candidates: [execute('BUILD'), execute('MOBILIZE'), execute('RESEARCH', true)] })
    expect(rows()).toEqual([
      'Execute as Build',
      'Execute as Mobilize',
      'Execute as special Research',
    ])
    open({ candidates: [execute()] })
    expect(rows()).toEqual(['Execute'])
  })

  it('offers the Defend order beside the others', () => {
    const onPick = vi.fn()
    open({
      candidates: [order('BUILD')],
      extraRows: [{ label: 'place a Defend order on Char', onPick, order: 'defend' }],
    })
    act(() => item('Place a Defend order on Char, 1 left')!.click())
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
