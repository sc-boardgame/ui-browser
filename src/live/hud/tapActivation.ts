/**
 * tapActivation — the guard that stops ONE tap from both opening a popover and picking a row in it.
 *
 * ## The defect this exists for
 *
 * Reported from a real Android handset: *"when clicking on a planet to place a command, the command
 * selection dropdown immediately pops up and the same touch input for clicking a planet immediately
 * also selects a command from the dropdown."* iOS was unaffected.
 *
 * The map opens the chooser from a POINTERUP (`scene/map/Planet.tsx`'s click-vs-pan discrimination
 * needs the release before it can tell a tap from a drag), and `chooserStore` anchors the popover
 * at the release coordinates — so `CommandChooser`'s first row lands directly under the finger that
 * just lifted. A tap then continues past `pointerup` with the compatibility mouse events
 * (`mousedown`, `mouseup`, `click`), and the two engines pick that `click`'s target differently:
 *
 *  - **Blink (Android Chrome)** recognises the tap gesture *after* `pointerup` has been delivered,
 *    and runs a FRESH hit test at the tap point to choose the compatibility events' target. The
 *    pointerup handler has already mutated the DOM by then, so the hit test finds the row that was
 *    not there when the finger went down, and clicks it.
 *  - **WebKit (iOS)** derives the click from the element the touch STARTED on, which is still the
 *    canvas. The popover is never clicked — hence "this only happens on Android".
 *
 * Nothing about this is specific to planets: any surface this app opens under the pointer, from a
 * pointerup, is exposed to it. The guard is written as a reusable hook rather than a patch inside
 * `CommandChooser` for exactly that reason.
 *
 * ## The rule, and why it is not a timer
 *
 * The usual industry answer is a "ghost click" time window (ignore clicks for ~300–500 ms after the
 * gesture). That is rejected here: it is a guess about human speed that swallows a genuinely fast
 * tap, and it goes wrong in the other direction on a slow frame. This guard uses the structural
 * difference instead, which needs no clock and cannot be raced:
 *
 *     a real activation of a row is preceded by that row's OWN `pointerdown`; a compatibility
 *     click synthesised for a tap that landed elsewhere is not.
 *
 * Compatibility mouse events never generate pointer events (Pointer Events §"Compatibility mapping
 * with mouse events" — the mapping is one-directional, or it would be circular), so the ghost click
 * arrives with `mousedown`/`mouseup` and no `pointerdown` at all. A real tap on the row, however
 * fast, always fires `pointerdown` on it first.
 *
 * Two escapes keep the rule from over-blocking, both load-bearing:
 *
 *  - **`detail === 0` always activates.** Keyboard activation of a `<button>` (Enter/Space) and any
 *    programmatic `.click()` dispatch a `click` with a zero click-count and no pointer events
 *    whatsoever. Without this the guard would make the chooser keyboard-inoperable — an
 *    accessibility regression traded for a touch fix, which is not a trade worth making.
 *  - **No Pointer Events support ⇒ no guard.** In an engine that only ever fires mouse events there
 *    is no `pointerdown` to wait for, so arming could never happen and every click would be
 *    rejected. Never pretend a capability, and never gate behaviour on one that is absent — the
 *    same rule `platform/mobilePwa.ts` and `platform/orientationLock.ts` already follow.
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
