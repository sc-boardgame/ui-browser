import type { KeyboardEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { pressable } from './pressable'

function press(key: string) {
  const onPress = vi.fn()
  const preventDefault = vi.fn()
  pressable(onPress).onKeyDown({ key, preventDefault } as unknown as KeyboardEvent)
  return { onPress, preventDefault }
}

describe('pressable', () => {
  it.each(['Enter', ' '])('%j presses, without scrolling the page', (key) => {
    const { onPress, preventDefault } = press(key)
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(preventDefault).toHaveBeenCalledTimes(1)
  })

  it('leaves other keys alone', () => {
    const { onPress, preventDefault } = press('Tab')
    expect(onPress).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
  })
})
