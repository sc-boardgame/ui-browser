/** canvasBudget — the WebGL context budget gate for `StagingTile.tsx`. */
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/**
 * How far outside the actual visible viewport an element is still considered "on screen" for
 * mounting purposes — a small preload margin so a tile's canvas is already live by the time a
 * scroll brings it fully into view, rather than popping in a frame late.
 */
const CANVAS_MOUNT_ROOT_MARGIN = '200px'

/**
 * True when this runtime has no `IntersectionObserver` constructor at all. Exported so a test can
 * assert the degrade path directly, rather than only inferring it from jsdom happening to lack the
 * API today.
 */
export function hasNoIntersectionObserver(): boolean {
  return typeof IntersectionObserver === 'undefined'
}

/**
 * Attach `ref` to the element whose visibility should govern the gate (`StagingTile`'s own
 * canvas box). Returns that ref, plus the current "should the canvas be mounted right now"
 * verdict.
 */
export function useCanvasMountGate<T extends HTMLElement>(): {
  ref: RefObject<T | null>
  mounted: boolean
} {
  const ref = useRef<T | null>(null)
  const [mounted, setMounted] = useState<boolean>(() => hasNoIntersectionObserver())

  useEffect(() => {
    if (hasNoIntersectionObserver()) {
      // Degrade path: no observer to attach, so stay mounted unconditionally (matches the state
      // initializer above; re-asserted here for the environment-changes-between-renders case).
      setMounted(true)
      return
    }
    const el = ref.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        // One element observed ⇒ one entry per callback; take the latest if a browser ever batches.
        const entry = entries[entries.length - 1]
        if (entry) setMounted(entry.isIntersecting)
      },
      { rootMargin: CANVAS_MOUNT_ROOT_MARGIN, threshold: 0 },
    )
    observer.observe(el)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ref` is a stable object; re-observing
    // on every render would defeat the point (a fresh observer never reports "already visible" any
    // faster than the one it replaced).
  }, [])

  return { ref, mounted }
}
