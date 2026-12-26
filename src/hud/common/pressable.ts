import type { KeyboardEvent } from 'react'

/** Presses on Enter or Space, for an element that only looks like a button. */
export function onEnter(onPress: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    onPress()
  }
}

/** Props that make a non-button element act as one: focusable, and pressed by Enter or Space. */
export function pressable(onPress: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: onEnter(onPress),
  } as const
}
