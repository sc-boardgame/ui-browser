/**
 * tapActivation — the guard that stops ONE tap from both opening a popover and picking a row in
 * it.
 */
import { useCallback, useRef } from 'react'

/** Everything the decision reads. Passed in explicitly so the rule is testable as arithmetic. */
export interface ActivationInput {
  /** Whether this engine dispatches Pointer Events at all (`'PointerEvent' in window`). */
  pointerEventsSupported: boolean
  /** Whether this same element saw its own `pointerdown` since the last activation attempt. */
  sawOwnPointerDown: boolean
  /** The `click` event's `detail` (its click count). `0` for keyboard/programmatic activation. */
  detail: number
}

/** The whole rule, as a pure function — see this module's header for each clause's reason. */
export function activationIsTrusted(input: ActivationInput): boolean {
  if (!input.pointerEventsSupported) return true
  if (input.detail === 0) return true
  return input.sawOwnPointerDown
}

/** Live capability probe, read per event rather than cached, so a test can install/remove the
 *  constructor on `window` without this module having latched a value at import time. */
function pointerEventsSupported(): boolean {
  return typeof window !== 'undefined' && 'PointerEvent' in window
}

/** The two handlers to spread onto an activatable element, plus the click handler that enforces
 *  the rule. Both must be attached to the SAME element — arming is per element, which is what
 *  makes "its own pointerdown" mean anything. */
export interface TapSafeActivation {
  onPointerDown: () => void
  onClick: (e: { detail: number }) => void
}

/**
 * Wrap an activation callback so a compatibility click synthesised for a tap that landed elsewhere
 * cannot fire it. `onActivate` runs unchanged for a real tap, a real mouse click, and a keyboard
 * activation.
 */
export function useTapSafeActivation(onActivate: () => void): TapSafeActivation {
  const armed = useRef(false)

  const onPointerDown = useCallback(() => {
    armed.current = true
  }, [])

  const onClick = useCallback(
    (e: { detail: number }) => {
      const trusted = activationIsTrusted({
        pointerEventsSupported: pointerEventsSupported(),
        sawOwnPointerDown: armed.current,
        detail: e.detail,
      })
      // Disarmed either way: an element stays armed for exactly one activation, so a second,
      // pointer-less click can never ride on the first tap's arming.
      armed.current = false
      if (trusted) onActivate()
    },
    [onActivate],
  )

  return { onPointerDown, onClick }
}
