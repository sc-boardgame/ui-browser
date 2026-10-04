import { describe, expect, it, beforeEach, vi } from 'vitest'
import type { Command } from 'sc-console/core'
import { useChooserStore } from './chooserStore'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

describe('chooserStore', () => {
  beforeEach(() => useChooserStore.getState().close())

  it('starts closed', () => {
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('open records the candidates + anchor; close clears', () => {
    const candidates = [cmd({ '@type': 'PlaceOrder' }), cmd({ '@type': 'PlaceOrder' })]
    useChooserStore.getState().open({ candidates, screenX: 120, screenY: 40 })
    const req = useChooserStore.getState().request
    expect(req?.candidates).toHaveLength(2)
    expect(req?.screenX).toBe(120)
    expect(req?.screenY).toBe(40)

    useChooserStore.getState().close()
    expect(useChooserStore.getState().request).toBeNull()
  })

  // ui-browser#136: a build gesture waits on the chooser, so it must hear when the request goes
  // away without a command row being picked.
  it("close fires the request's onDismiss; take clears it without firing", () => {
    const onDismiss = vi.fn()
    useChooserStore.getState().open({ candidates: [], screenX: 0, screenY: 0, onDismiss })
    expect(useChooserStore.getState().take()?.onDismiss).toBe(onDismiss)
    expect(useChooserStore.getState().request).toBeNull()
    expect(onDismiss).not.toHaveBeenCalled()

    useChooserStore.getState().open({ candidates: [], screenX: 0, screenY: 0, onDismiss })
    useChooserStore.getState().close()
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('a new request replacing an open one dismisses the old one', () => {
    const onDismiss = vi.fn()
    useChooserStore.getState().open({ candidates: [], screenX: 0, screenY: 0, onDismiss })
    useChooserStore.getState().open({ candidates: [], screenX: 1, screenY: 1 })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(useChooserStore.getState().request?.screenX).toBe(1)
  })
})
