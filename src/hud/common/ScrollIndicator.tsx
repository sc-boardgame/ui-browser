/** The scrollbar of a row swiped sideways by finger, shown only while it scrolls. */
import { useEffect, useRef, useState } from 'react'
import './ScrollIndicator.css'

/** How long the bar stays after the last scroll. */
export const SCROLL_INDICATOR_MS = 900

const MIN_THUMB = 0.12

/** Where the bar sits, as fractions of the row's width; null while there is nothing to scroll. */
export interface ScrollThumb {
  start: number
  size: number
}

export function scrollThumb(row: {
  scrollLeft: number
  scrollWidth: number
  clientWidth: number
}): ScrollThumb | null {
  const max = row.scrollWidth - row.clientWidth
  if (max <= 1) return null
  const size = Math.max(MIN_THUMB, row.clientWidth / row.scrollWidth)
  // Clamped, as iOS reports positions beyond both ends while it bounces.
  const at = Math.min(1, Math.max(0, row.scrollLeft / max))
  return { start: at * (1 - size), size }
}

/** Makes the browser wait for the page before it starts a scroll, which is what lets
 *  `useHoldToDragPress` stop one. A listener added during the touch comes too late for that. */
const askBeforeScrolling = () => {}

/** Whether a row is wider than its box. `contentKey` changes whenever its children do. */
export function useSidewaysScroll(contentKey: string) {
  const [row, setRow] = useState<HTMLDivElement | null>(null)
  const [scrolls, setScrolls] = useState(false)

  useEffect(() => {
    if (!row) return
    const measure = () => setScrolls(scrollThumb(row) !== null)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    for (const child of row.children) observer.observe(child)
    return () => observer.disconnect()
  }, [row, contentKey])

  useEffect(() => {
    if (!row) return
    row.addEventListener('touchmove', askBeforeScrolling, { passive: false })
    return () => row.removeEventListener('touchmove', askBeforeScrolling)
  }, [row])

  return { ref: setRow, row, scrolls }
}

/** Keeps its own state, so scrolling does not render the row's 3D tiles again. */
export function ScrollIndicator({ row }: { row: HTMLElement | null }) {
  const [thumb, setThumb] = useState<ScrollThumb>({ start: 0, size: 1 })
  const [shown, setShown] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (!row) return
    const onScroll = () => {
      const next = scrollThumb(row)
      if (!next) return
      setThumb(next)
      setShown(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setShown(false), SCROLL_INDICATOR_MS)
    }
    row.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      row.removeEventListener('scroll', onScroll)
      clearTimeout(timer.current)
    }
  }, [row])

  return (
    <div
      className={`scroll-indicator${shown ? ' scroll-indicator--shown' : ''}`}
      aria-hidden="true"
    >
      <div
        className="scroll-indicator__thumb"
        style={{ left: `${thumb.start * 100}%`, width: `${thumb.size * 100}%` }}
      />
    </div>
  )
}
