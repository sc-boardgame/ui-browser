/**
 * The local player's hand, MTG-Arena-style (docs .../05-component-specs.md §2.6).
 *
 * Two states:
 *  - Collapsed (default): a tight overlapping stack of card backs peeking up from the
 *    bottom edge, rendered inline in the bottom bar's normal flex flow.
 *  - Open (on hover, and pinned by click): fans ALL hand cards into the shared
 *    z-hud-pop layer (via PopLayer's portal) in a readable arc, positioned above the
 *    collapsed stack WITHOUT reflowing the bottom bar (the collapsed stack keeps its
 *    layout slot; the fan is an absolutely/fixed-positioned overlay). Per-card hover
 *    inside the open fan enlarges that card to full quality via <Card> (unchanged
 *    behavior — Card.tsx owns that itself).
 *
 * Open/close is driven through uiStore.handOpen per the frozen contract. "Pinned" (a
 * click keeps it open past pointerleave) is local component UI state — uiStore has no
 * dedicated field for it, and it doesn't need one: it only affects whether this
 * component's own pointerleave handler schedules a close, not anything another
 * component reads.
 *
 * TODO(future): dragging a card from the open hand onto the map is the DnD seam
 * described in docs .../04-main-viewport.md §5.4 — intentionally NOT built this
 * iteration (interaction here is hover/click-open + per-card hover-enlarge only).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { usePopLayer } from '../common/popLayerContext'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import { DEFAULT_FAN_CONFIG, computeHandFanLayout } from '../common/handLayout'
import './CardHand.css'

const OPEN_DELAY_MS = 0
const CLOSE_DELAY_MS = 180
const COLLAPSED_CARD_WIDTH = 44
const OPEN_CARD_WIDTH = 92
const SLIVER_OVERLAP_PX = 30
const FAN_BASE_LIFT_PX = 150

interface AnchorRect {
  left: number
  top: number
  width: number
}

export function CardHand() {
  const hand = useGameStore((s) => s.localPlayer.hand)
  const handOpen = useUiStore((s) => s.handOpen)
  const setHandOpen = useUiStore((s) => s.setHandOpen)
  const popLayer = usePopLayer()

  const [pinned, setPinned] = useState(false)
  const [anchorRect, setAnchorRect] = useState<AnchorRect | null>(null)
  const collapsedRef = useRef<HTMLDivElement | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const measureAnchor = useCallback(() => {
    const el = collapsedRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setAnchorRect({ left: r.left, top: r.top, width: r.width })
  }, [])

  const openNow = useCallback(() => {
    clearTimeout(closeTimer.current)
    clearTimeout(openTimer.current)
    measureAnchor()
    openTimer.current = setTimeout(() => setHandOpen(true), OPEN_DELAY_MS)
  }, [measureAnchor, setHandOpen])

  const scheduleClose = useCallback(() => {
    clearTimeout(openTimer.current)
    if (pinned) return
    closeTimer.current = setTimeout(() => setHandOpen(false), CLOSE_DELAY_MS)
  }, [pinned, setHandOpen])

  const handleToggleClick = useCallback(() => {
    setPinned((prevPinned) => {
      const next = !prevPinned
      clearTimeout(closeTimer.current)
      if (next) {
        measureAnchor()
        setHandOpen(true)
      } else {
        setHandOpen(false)
      }
      return next
    })
  }, [measureAnchor, setHandOpen])

  useEffect(
    () => () => {
      clearTimeout(closeTimer.current)
      clearTimeout(openTimer.current)
    },
    [],
  )

  return (
    <div className="hud-hand" onPointerEnter={openNow} onPointerLeave={scheduleClose}>
      <div
        ref={collapsedRef}
        className={`hud-hand__collapsed${handOpen ? ' hud-hand__collapsed--faded' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`Hand (${hand.length} cards). ${pinned ? 'Click to close.' : 'Click to open.'}`}
        aria-expanded={handOpen}
        onClick={handleToggleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleToggleClick()
          }
        }}
      >
        {hand.map((id, i) => (
          <div
            key={id}
            className="hud-hand__sliver"
            style={{ zIndex: i, marginLeft: i === 0 ? 0 : -SLIVER_OVERLAP_PX }}
          >
            <CardBack width={COLLAPSED_CARD_WIDTH} />
          </div>
        ))}
      </div>

      {handOpen &&
        popLayer &&
        anchorRect &&
        createPortal(
          <div
            className="hud-hand__fan"
            style={{ left: anchorRect.left + anchorRect.width / 2, top: anchorRect.top }}
            onPointerEnter={openNow}
            onPointerLeave={scheduleClose}
          >
            {hand.map((id, i) => {
              const layout = computeHandFanLayout(hand.length, i, DEFAULT_FAN_CONFIG)
              const lift = FAN_BASE_LIFT_PX - layout.translateY
              return (
                <div
                  key={id}
                  className="hud-hand__fan-card"
                  style={{
                    transform: `translateX(calc(-50% + ${layout.translateX}px)) translateY(${-lift}px) rotate(${layout.rotateDeg}deg)`,
                    zIndex: layout.zIndex,
                  }}
                >
                  <Card id={id} width={OPEN_CARD_WIDTH} />
                </div>
              )
            })}
          </div>,
          popLayer,
        )}
    </div>
  )
}
