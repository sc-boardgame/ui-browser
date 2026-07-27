import { beforeEach, describe, expect, it } from 'vitest'
import { requestConfirm, useConfirmStore } from './confirmStore'

describe('confirmStore', () => {
  beforeEach(() => {
    useConfirmStore.setState({ pending: null })
  })

  it('requestConfirm resolves true when the store confirms', async () => {
    const p = requestConfirm({ title: 'Destroy this unit?' })
    expect(useConfirmStore.getState().pending?.request.title).toBe('Destroy this unit?')
    useConfirmStore.getState().confirm()
    await expect(p).resolves.toBe(true)
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('requestConfirm resolves false when the store denies', async () => {
    const p = requestConfirm({ title: 'Destroy this unit?' })
    useConfirmStore.getState().deny()
    await expect(p).resolves.toBe(false)
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('carries detail/confirmLabel/denyLabel through to the pending request unchanged', () => {
    void requestConfirm({
      title: 'Destroy this base?',
      detail: 'Base on Tarsonis',
      confirmLabel: 'Destroy',
      denyLabel: 'Cancel',
    })
    expect(useConfirmStore.getState().pending?.request).toEqual({
      title: 'Destroy this base?',
      detail: 'Base on Tarsonis',
      confirmLabel: 'Destroy',
      denyLabel: 'Cancel',
    })
  })

  it('Escape/dismiss (routed through deny by the component) resolves false', async () => {
    // ConfirmModal routes Escape, the `x` button, and click-away-if-ever-enabled all through the
    // same `deny()` action — this pins the store-level contract that action rests on.
    const p = requestConfirm({ title: 'Destroy this transport?' })
    useConfirmStore.getState().deny()
    await expect(p).resolves.toBe(false)
  })

  it('a second requestConfirm while one is open resolves the NEW one false immediately, and does not touch the first', async () => {
    const first = requestConfirm({ title: 'First' })
    const second = requestConfirm({ title: 'Second' })

    await expect(second).resolves.toBe(false)
    // The first request is untouched — still pending, with its own title.
    expect(useConfirmStore.getState().pending?.request.title).toBe('First')

    useConfirmStore.getState().confirm()
    await expect(first).resolves.toBe(true)
  })

  it('unmount/clear resolves any pending promise false and never leaks a hung promise', async () => {
    const p = requestConfirm({ title: 'Destroy this unit?' })
    useConfirmStore.getState().clear()
    await expect(p).resolves.toBe(false)
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('clear on an already-empty store is a no-op (does not throw)', () => {
    expect(() => useConfirmStore.getState().clear()).not.toThrow()
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('confirm is a no-op once already settled — the double-submit guard', async () => {
    const p = requestConfirm({ title: 'Destroy this unit?' })
    useConfirmStore.getState().confirm()
    // A second, rapid Confirm click (e.g. a double-click before the button unmounts) must not
    // re-resolve or throw — pending is already null.
    useConfirmStore.getState().confirm()
    await expect(p).resolves.toBe(true)
  })

  it('deny after confirm is a no-op — the promise stays resolved true, not overwritten', async () => {
    const p = requestConfirm({ title: 'Destroy this unit?' })
    useConfirmStore.getState().confirm()
    useConfirmStore.getState().deny()
    await expect(p).resolves.toBe(true)
  })

  it('confirm/deny with nothing pending is a no-op (does not throw)', () => {
    expect(() => useConfirmStore.getState().confirm()).not.toThrow()
    expect(() => useConfirmStore.getState().deny()).not.toThrow()
    expect(useConfirmStore.getState().pending).toBeNull()
  })

  it('after a request settles, a fresh requestConfirm can open a new one', async () => {
    const first = requestConfirm({ title: 'First' })
    useConfirmStore.getState().deny()
    await expect(first).resolves.toBe(false)

    const second = requestConfirm({ title: 'Second' })
    expect(useConfirmStore.getState().pending?.request.title).toBe('Second')
    useConfirmStore.getState().confirm()
    await expect(second).resolves.toBe(true)
  })
})
