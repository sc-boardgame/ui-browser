import type { KeyboardEvent } from 'react'

/** Props that make a non-button element act as one: focusable, and pressed by Enter or Space. */
export function pressable(onPress: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      onPress()
    },
  } as const
}
