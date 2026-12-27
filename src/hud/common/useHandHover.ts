import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type { CardId } from '../../engine/types'
import { overflowTranslateYPx } from './bottomOverflow'
import type { OverflowSpec } from './bottomOverflow'
import { handCardHeight, handCardIndexAtPoint } from './handLayout'
import type { HandLayoutConfig } from './handLayout'

interface MouseLike {
  pointerType: string
  buttons: number
  clientX: number
  clientY: number
}

export interface HandHoverOptions {
  /** The hand's own box: its centre is the fan's centre, its bottom the line the cards stand on. */
  containerRef: RefObject<HTMLElement | null>
  hand: readonly CardId[]
  cfg: HandLayoutConfig
  overflow: OverflowSpec
  /** Step and sideways shift of the fan while it is hovered. */
  step: number
  shiftXPx: number
  /** False where the device can't hover. */
  enabled: boolean
  onHover: (id: CardId) => void
}

/** Reports the card under the mouse, also when the cards move under a mouse that stands still. */
export function useHandHover({
  containerRef,
  hand,
  cfg,
  overflow,
  step,
  shiftXPx,
  enabled,
  onHover,
}: HandHoverOptions) {
  const mouse = useRef<{ x: number; y: number } | null>(null)

  const update = () => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!enabled || mouse.current === null || rect === undefined) return
    const height = Math.round(handCardHeight(cfg))
    const raisedCentreY =
      rect.bottom - height / 2 + overflowTranslateYPx(height, overflow, 'cardHover')
    const index = handCardIndexAtPoint(
      hand.length,
      mouse.current.x - (rect.left + rect.width / 2) - shiftXPx,
      mouse.current.y - raisedCentreY,
      cfg,
      step,
    )
    const id = hand[index]
    if (id !== undefined) onHover(id)
  }

  const updateRef = useRef(update)
  updateRef.current = update
  useEffect(() => updateRef.current(), [hand, step, shiftXPx])

  return {
    onMouse(e: MouseLike) {
      // A pressed button is a click or a drag, which stays with the card it began on.
      if (e.pointerType !== 'mouse' || e.buttons !== 0) return
      mouse.current = { x: e.clientX, y: e.clientY }
      update()
    },
    onMouseGone() {
      mouse.current = null
    },
  }
}
