/**
 * `beginPointerSession` — the one piece of pointer listener bookkeeping every drag system in the
 * app routes through.
 */

/** Pass as `pointerId` when the gesture has no pointer event to take an id from. The session
 *  latches onto the first event it receives and filters every subsequent event by that id. Negative
 *  by construction: a real `PointerEvent.pointerId` is never negative, so this can never collide
 *  with one. */
export const ADOPT_FIRST_POINTER_ID = -1

export interface PointerSessionHandlers {
  onMove: (e: PointerEvent) => void
  /** Committing release. */
  onUp: (e: PointerEvent) => void
  /** Aborting release — browser cancel, interruption, lost capture. MUST leave no state behind. */
  onCancel: (e: PointerEvent) => void
}

/**
 * The `pointerId` to open a session with, for a press event that may or may not carry one. A
 * real `PointerEvent` (DOM, React synthetic, or R3F `ThreeEvent`) always does; the structural
 * press-event shapes this repo passes around (`placementDrag.ts`'s `PressEventLike`) may not,
 * and neither do the hand-rolled fakes its tests build.
 */
export function pointerIdOf(e: { pointerId?: number }): number {
  return typeof e.pointerId === 'number' && Number.isFinite(e.pointerId)
    ? e.pointerId
    : ADOPT_FIRST_POINTER_ID
}

export interface PointerSessionOptions {
  /**
   * Whether to take pointer capture. Defaults to `true` — every drag system in this repo wants
   * it, for the reasons the header gives (D3a).
   *
   * **Pass `false` when the element under the pointer must keep receiving its OWN pointer
   * events**, and know what you are giving up.
   */
  capture?: boolean
}

/** Captures `pointerId` on `target` (unless `options.capture` is `false`), binds
 *  move/up/cancel/lostpointercapture, and returns a disposer that is idempotent and safe to call
 *  from any of them. */
export function beginPointerSession(
  target: Element,
  pointerId: number,
  handlers: PointerSessionHandlers,
  options: PointerSessionOptions = {},
): () => void {
  let disposed = false
  // Mutable because of ADOPT_FIRST_POINTER_ID (see the header): a session that opened without an id
  // adopts the first one it sees and is filtered on it from then on.
  let sessionId = pointerId
  let captured = false

  // Best-effort capture. A throw here is expected and non-fatal — see the header.
  if (options.capture !== false && sessionId !== ADOPT_FIRST_POINTER_ID) {
    try {
      const el = target as Element & { setPointerCapture?: (id: number) => void }
      if (typeof el.setPointerCapture === 'function') {
        el.setPointerCapture(sessionId)
        captured = true
      }
    } catch {
      captured = false
    }
  }

  // With capture, events for this pointer are retargeted to the captured element, so binding
  // there is both sufficient and stronger.
  const host: EventTarget = captured ? target : typeof window !== 'undefined' ? window : target

  /** Whether this event belongs to this session — and, for an as-yet-unlatched session, the moment
   *  it stops being unlatched. */
  const owns = (e: PointerEvent): boolean => {
    if (sessionId === ADOPT_FIRST_POINTER_ID) {
      sessionId = typeof e.pointerId === 'number' && Number.isFinite(e.pointerId) ? e.pointerId : 0
      return true
    }
    return e.pointerId === sessionId
  }

  const onMove = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    handlers.onMove(ev)
  }

  const onUp = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    dispose() // before the handler: a commit path may not run twice, and may re-enter dispose freely
    handlers.onUp(ev)
  }

  const onCancel = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    dispose()
    handlers.onCancel(ev)
  }

  // `lostpointercapture` routes to the same `onCancel` handler through its own listener, because
  // it needs one filter the other three do not: the event BUBBLES, so it must be `target`'s own
  // loss of capture and not some descendant's, or some unrelated element's arriving via
  // `window`.
  const onLostCapture = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || ev.target !== target || !owns(ev)) return
    dispose()
    handlers.onCancel(ev)
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    host.removeEventListener('pointermove', onMove)
    host.removeEventListener('pointerup', onUp)
    host.removeEventListener('pointercancel', onCancel)
    // Bound only in the capturing branch below — kept symmetric with it rather than removed
    // unconditionally, so a listener count on `window` reads the same before and after a session.
    if (captured) host.removeEventListener('lostpointercapture', onLostCapture)
    if (captured) {
      // Releasing fires `lostpointercapture` — harmless, because `disposed` is already true and the
      // listener is already off. Wrapped for the same reason the capture itself is.
      try {
        ;(
          target as Element & { releasePointerCapture?: (id: number) => void }
        ).releasePointerCapture?.(sessionId)
      } catch {}
    }
  }

  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerup', onUp)
  host.addEventListener('pointercancel', onCancel)
  // Capturing sessions only — the header's own section says why, and the `host === target` identity
  // in that branch is what makes `onLostCapture`'s `e.target` test meaningful.
  if (captured) host.addEventListener('lostpointercapture', onLostCapture)

  return dispose
}
