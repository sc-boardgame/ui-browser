/**
 * Reusable DOM pointer-drag hook — the DOM sibling of the scene's `useDragToken`. On
 * `pointerdown` on a token it begins a drag; it tracks the LIVE pointer position in the DOM
 * directly (writing `floatRef.current.style.transform` in the pointermove handler) so the
 * continuous drag position NEVER goes through React state — the repo's "continuous values in
 * refs, not per-frame setState" rule.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { SnapRegistry } from './snapRegistry'
import { beginPointerSession } from './pointerSession'

export interface UseDomDragOptions {
  registry: SnapRegistry
  radius: number
  /** Fired on pointerup with the resolved snap-target id (or null when none is in range). */
  onDrop: (targetId: string | null) => void
  /** Optional: fired when the highlighted (under-pointer) target CHANGES during a drag —
   *  lets a parent highlight the target the way the scene DragLayer does. Discrete, not
   *  per-frame (only on a real change). Null while not dragging / no target in range. */
  onActiveTargetChange?: (targetId: string | null) => void
}

export interface UseDomDrag {
  /** Attach to the floating token element so the hook can move it to the pointer. */
  floatRef: RefObject<HTMLDivElement | null>
  /** True while a drag is in progress (render the floating token, dim the source, etc). */
  dragging: boolean
  /** Id of the snap target currently under the pointer (nearest-within-radius), or null. */
  activeTargetId: string | null
  /** Wire to the token's `onPointerDown` to start a drag. */
  startDrag: (e: ReactPointerEvent) => void
}

function moveFloatTo(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  // position:fixed at (0,0); translate to the pointer, then center the token on it. The
  // transform write is imperative (no React re-render) — this is the continuous value.
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
}

export function useDomDrag({
  registry,
  radius,
  onDrop,
  onActiveTargetChange,
}: UseDomDragOptions): UseDomDrag {
  const floatRef = useRef<HTMLDivElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null)
  // Mirror of activeTargetId readable inside the move handler without re-subscribing.
  const activeIdRef = useRef<string | null>(null)
  // Keep the latest callbacks without re-binding window listeners mid-drag.
  const onDropRef = useRef(onDrop)
  onDropRef.current = onDrop
  const onActiveRef = useRef(onActiveTargetChange)
  onActiveRef.current = onActiveTargetChange

  const setActive = useCallback((id: string | null) => {
    if (activeIdRef.current === id) return // only setState on a real change (discrete)
    activeIdRef.current = id
    setActiveTargetId(id)
    onActiveRef.current?.(id)
  }, [])

  const startDrag = useCallback(
    (e: ReactPointerEvent) => {
      e.preventDefault()
      setDragging(true)
      moveFloatTo(floatRef.current, e.clientX, e.clientY)
      setActive(registry.resolve({ x: e.clientX, y: e.clientY }, radius))

      const onMove = (ev: PointerEvent) => {
        moveFloatTo(floatRef.current, ev.clientX, ev.clientY)
        setActive(registry.resolve({ x: ev.clientX, y: ev.clientY }, radius))
      }
      const onUp = (ev: PointerEvent) => {
        const hit = registry.resolve({ x: ev.clientX, y: ev.clientY }, radius)
        setDragging(false)
        setActive(null)
        onDropRef.current(hit)
      }
      // The abort path.
      const onCancel = () => {
        setDragging(false)
        setActive(null)
      }
      beginPointerSession(e.currentTarget, e.pointerId, { onMove, onUp, onCancel })
    },
    [registry, radius, setActive],
  )

  return { floatRef, dragging, activeTargetId, startDrag }
}

/**
 * Registers a DOM element as a snap target for the lifetime of the component. Returns a ref to
 * attach to the target element; the registry reads its live `getBoundingClientRect` at resolve
 * time (so it stays correct as the layout moves).
 */
export interface VisibleBand {
  top: number
  bottom: number
}

export function useSnapTarget(
  registry: SnapRegistry,
  id: string,
  disabled = false,
  visibleBand?: () => VisibleBand | null,
): RefObject<HTMLDivElement | null> {
  const elRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (disabled) return
    return registry.register(id, () => {
      const rect = elRef.current?.getBoundingClientRect() ?? null
      const band = rect && visibleBand ? visibleBand() : null
      if (rect && band && band.bottom > band.top) {
        const centreY = rect.top + rect.height / 2
        if (centreY < band.top || centreY > band.bottom) return null
      }
      return rect
    })
  }, [registry, id, disabled, visibleBand])
  return elRef
}
