import { describe, expect, it, beforeEach } from 'vitest'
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
})
