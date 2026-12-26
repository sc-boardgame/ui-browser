import { useCallback, useRef, useState } from 'react'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'

interface PressLike {
  pointerId: number
  pointerType: string
  clientX: number
  clientY: number
}

/** Moves a hand that is longer than its room: with a sideways swipe, or by a whole page. */
export function useHandScroll(max: number) {
  const [wanted, setWanted] = useState(0)
  const scroll = Math.min(wanted, max)
  const press = useRef<{ id: number; x: number; y: number; from: number; swiping: boolean } | null>(
    null,
  )

  const scrollBy = useCallback(
    (by: number) => setWanted((now) => Math.min(max, Math.max(0, Math.min(now, max) + by))),
    [max],
  )

  const swipe = {
    onPointerDown(e: PressLike) {
      if (max === 0 || e.pointerType === 'mouse') return
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: scroll, swiping: false }
    },
    /** True while the finger is moving the hand, so nothing else may answer to it. */
    onPointerMove(e: PressLike): boolean {
      const now = press.current
      if (max === 0 || now === null || now.id !== e.pointerId) return false
      const dx = e.clientX - now.x
      const dy = e.clientY - now.y
      if (!now.swiping && Math.abs(dx) > CLICK_TRAVEL_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
        now.swiping = true
      }
      if (now.swiping) setWanted(Math.min(max, Math.max(0, now.from - dx)))
      return now.swiping
    },
  }

  return { scroll, scrollBy, swipe }
}
