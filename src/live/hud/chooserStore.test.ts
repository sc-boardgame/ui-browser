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

  // Doc .../iteration5/07 §B2: the RevealOrder chooser's honest heading is plumbed through as
  // plain optional fields — every other gesture's request simply omits them.
  it('open records an optional title/explanation when given', () => {
    const candidates = [cmd({ '@type': 'RevealOrder' }), cmd({ '@type': 'RevealOrder' })]
    useChooserStore.getState().open({
      candidates,
      screenX: 10,
      screenY: 20,
      title: 'reveal one of your face-down orders',
      explanation: 'the game hides which planet each face-down order sits on — this list is all of yours.',
    })
    const req = useChooserStore.getState().request
    expect(req?.title).toBe('reveal one of your face-down orders')
    expect(req?.explanation).toMatch(/this list is all of yours/)
  })

  it('open leaves title/explanation undefined when not given (every non-reveal gesture)', () => {
    useChooserStore.getState().open({ candidates: [cmd({ '@type': 'PlaceOrder' })], screenX: 0, screenY: 0 })
    const req = useChooserStore.getState().request
    expect(req?.title).toBeUndefined()
    expect(req?.explanation).toBeUndefined()
  })
})
