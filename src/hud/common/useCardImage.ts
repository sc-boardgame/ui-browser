/**
 * On-demand card image loading (docs .../06-assets-and-data.md §1.2 /
 * .../05-component-specs.md §4.1): never eagerly load every card. A card's full-res
 * asset is only fetched once its preview element scrolls into view (IntersectionObserver
 * gate, generous rootMargin so it's ready just before it's visible) OR the caller
 * explicitly calls `prefetch()` (Card.tsx does this on `pointerenter`, so hover-enlarge
 * feels instant). Loads are funneled through a shared, module-level concurrency-capped
 * queue (loadQueue.ts) so many simultaneously-visible cards don't all decode at once.
 *
 * This hook is the DOM-touching half of the loading strategy; the pure scheduling
 * logic it delegates to (`createConcurrencyQueue`) is unit-tested directly in
 * loadQueue.test.ts without needing jsdom.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createConcurrencyQueue } from './loadQueue'

// Shared across every <Card>/<CardBack> instance in the app — caps how many
// full-quality images decode concurrently regardless of how many are visible at once.
const sharedQueue = createConcurrencyQueue(4)

// Track in-flight/completed loads per URL so multiple components referencing the same
// card (e.g. hand sliver + open-fan copy) share one fetch instead of double-loading.
const inFlight = new Map<string, Promise<void>>()

function loadImage(src: string): Promise<void> {
  const existing = inFlight.get(src)
  if (existing) return existing

  const promise = sharedQueue.schedule(
    () =>
      new Promise<void>((resolve, reject) => {
        const img = new Image()
        img.decoding = 'async'
        img.onload = () => resolve()
        img.onerror = () => reject(new Error(`failed to load ${src}`))
        img.src = src
      }),
  )
  inFlight.set(src, promise)
  return promise
}

export interface UseCardImageResult {
  /** Ref callback to attach to the preview element so visibility can be observed. */
  setRef: (el: Element | null) => void
  /** True once the full-res asset has finished loading and decoding. */
  loaded: boolean
  /** True once the preview has become visible (or prefetch triggered loading directly). */
  requested: boolean
  /** Force-start loading now, e.g. on `pointerenter`/`focus` so enlarge feels instant. */
  prefetch: () => void
}

export function useCardImage(src: string | undefined): UseCardImageResult {
  const [loaded, setLoaded] = useState(false)
  const [requested, setRequested] = useState(false)
  const elRef = useRef<Element | null>(null)
  const observerRef = useRef<IntersectionObserver | null>(null)

  const start = useCallback(() => {
    if (!src) return
    setRequested(true)
    loadImage(src).then(
      () => setLoaded(true),
      () => {
        /* leave `loaded` false; the <img> element's own onerror can show a broken state */
      },
    )
  }, [src])

  const setRef = useCallback(
    (el: Element | null) => {
      elRef.current = el
      observerRef.current?.disconnect()
      observerRef.current = null
      if (!el) return

      if (typeof IntersectionObserver === 'undefined') {
        // Environments without IO (very old browsers, some test runners): fall back
        // to loading immediately rather than never loading at all.
        start()
        return
      }
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            start()
            io.disconnect()
          }
        },
        { rootMargin: '200px' },
      )
      io.observe(el)
      observerRef.current = io
    },
    [start],
  )

  useEffect(() => () => observerRef.current?.disconnect(), [])

  // Reset load state if the id/src this instance points at changes.
  useEffect(() => {
    setLoaded(false)
    setRequested(false)
  }, [src])

  return { setRef, loaded, requested, prefetch: start }
}
