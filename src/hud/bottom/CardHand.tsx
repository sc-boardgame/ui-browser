/**
 * The local player's hand, MTG-Arena-style (docs
 * .../iteration2/03-cards-and-hand.md §3). Always revealed face-up (no more collapsed
 * card-back stack) as a fixed, horizontally-centered overlay that protrudes past the
 * bottom of the viewport at rest. Spacing/overlap is count-driven (not a fixed pixel
 * step) via `computeHandLayout` in `../common/handLayout.ts` — see that module for the
 * math and the reachability invariant it guarantees.
 *
 * Three discrete visual states, driven entirely by CSS transitions on transform/width
 * (no per-frame React):
 *  - Rest: cards sit at `translateYRest`, partly clipped by the viewport edge.
 *  - Hand-hovered (pointer anywhere in the hand region): every card lifts by
 *    `handHoverLift` so all are fully on-screen.
 *  - Card-focused (pointer/focus on one card): that card lifts further
 *    (`handHoverLift + focusedCardLift`) and widens by `focusedCardScale`, clearing
 *    above the still-reachable resting row (its neighbors stay hoverable — no dead
 *    zones sliding sideways).
 *
 * The focused card's own enlarge is rendered IN PLACE (via a wider `<Card width>`, not
 * Card's built-in portal-enlarge — `enlargeOnHover={false}` suppresses that so the card
 * is never double-enlarged; see Card.tsx's header comment).
 *
 * TODO(future): dragging a card from the hand onto the map is the DnD seam described in
 * docs .../04-main-viewport.md §5.4 — intentionally NOT built this iteration
 * (interaction here is hover-lift + hover-enlarge only).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { Card } from '../common/Card'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  focusedCardLift,
  focusedCardScale,
  handHoverLift,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { CARD_ASPECT } from '../common/cardGeometry'
import './CardHand.css'

const HAND_HOVER_CLOSE_DELAY_MS = 120

/** Fraction of the viewport width the fan may claim (≈ the play-area width the spec
 * asks for), clamped by `DEFAULT_HAND_CONFIG.maxFanWidth` as an upper bound. */
const VIEWPORT_FAN_FRACTION = 0.6

function useHandConfig(): HandLayoutConfig {
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth,
  )

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return useMemo(
    () => ({
      ...DEFAULT_HAND_CONFIG,
      maxFanWidth: Math.min(DEFAULT_HAND_CONFIG.maxFanWidth, viewportWidth * VIEWPORT_FAN_FRACTION),
    }),
    [viewportWidth],
  )
}

export function CardHand() {
  const hand = useGameStore((s) => s.localPlayer.hand)
  const cfg = useHandConfig()

  const [handHovered, setHandHovered] = useState(false)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const scheduleHandLeave = useCallback(() => {
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      setHandHovered(false)
      setHoveredIndex(null)
    }, HAND_HOVER_CLOSE_DELAY_MS)
  }, [])

  const enterHand = useCallback(() => {
    clearTimeout(closeTimer.current)
    setHandHovered(true)
  }, [])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const cardHeightPx = cfg.cardWidth * CARD_ASPECT
  const hoverLiftPx = handHoverLift(cfg)
  const focusLiftPx = focusedCardLift(cfg)
  const scale = focusedCardScale()

  // The hand region's own hit-area: sized to cover the resting fan plus the lifted
  // extent, so hovering anywhere in the visual "hand" (including gaps for sparse
  // hands) keeps `handHovered` true, not just the individual card pixels.
  const fanStep = hand.length > 0 ? computeHandLayout(hand.length, hand.length - 1, cfg).translateX * 2 : 0
  const hitAreaWidth = Math.max(cfg.cardWidth, fanStep + cfg.cardWidth)
  const hitAreaHeight = Math.round(cardHeightPx + hoverLiftPx + focusLiftPx + 24)

  return (
    <div
      className="hud-hand"
      role="group"
      aria-label={`Hand (${hand.length} cards)`}
      style={{ width: hitAreaWidth, height: hitAreaHeight }}
      onPointerEnter={enterHand}
      onPointerLeave={scheduleHandLeave}
    >
      {hand.map((id, i) => {
        const isFocused = hoveredIndex === i
        const layout = computeHandLayout(hand.length, i, cfg, hoveredIndex)

        const lift = isFocused ? hoverLiftPx + focusLiftPx : handHovered ? hoverLiftPx : 0
        const translateY = layout.translateYRest - lift
        const rotateDeg = isFocused ? 0 : layout.rotateDeg
        const width = isFocused ? Math.round(cfg.cardWidth * scale) : cfg.cardWidth

        return (
          <div
            key={id}
            className="hud-hand__card"
            style={{
              transform: `translateX(calc(-50% + ${layout.translateX}px)) translateY(${translateY}px) rotate(${rotateDeg}deg)`,
              zIndex: layout.zIndex,
            }}
            onPointerEnter={() => {
              enterHand()
              setHoveredIndex(i)
            }}
            onPointerLeave={() => {
              setHoveredIndex((current) => (current === i ? null : current))
            }}
            onFocus={() => {
              setHandHovered(true)
              setHoveredIndex(i)
            }}
            onBlur={() => {
              setHoveredIndex((current) => (current === i ? null : current))
            }}
          >
            <Card id={id} width={width} enlargeOnHover={false} className="hud-hand__card-inner" />
          </div>
        )
      })}
    </div>
  )
}
