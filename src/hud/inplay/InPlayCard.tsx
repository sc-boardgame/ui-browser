/**
 * One card in an in-play panel: the shared `<Card>` thumbnail, read through the app's PROMINENT
 * DISPLAY rather than enlarged in place.
 *
 *  - Mouse: hovering opens `<Card>`'s own enlarge, anchored to the fixed `'inPlay'` rect (right edge, on
 *    every screen size) so every card in every panel opens in the same place.
 *  - Touch / pen: a `SELECT_PRESS_MS` hold selects the card into the one global
 *    `uiStore.selectedCardId` slot (`useCardSelection`), and `forceEnlarged` keeps it open after
 *    the finger lifts until the next tap anywhere — the Leadership-card preview's exact gesture
 *    (`hud/setup/LeadershipCard.tsx`), reused rather than reinvented.
 *
 * `useLongPressHover` is a no-op for `pointerType === 'mouse'`, so the hold never fights the hover.
 */
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { useCardSelection } from '../common/useCardSelection'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'

export function InPlayCard({
  id,
  width,
  className,
  children,
}: {
  id: CardId
  width: number
  className?: string
  /** Overlaid on the card (a Leadership card's held units). */
  children?: ReactNode
}) {
  const { select, isSelected } = useCardSelection(null)
  const hold = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: () => select(id),
    // Deliberately empty: the display must survive the release; the shared document listener
    // closes it on the next pointerdown. Same note as `LeadershipCard`'s copy.
    onHoverEnd: () => {},
  })
  return (
    <div
      className={`inplay-card${className ? ` ${className}` : ''}`}
      style={{ width }}
      onPointerDown={hold.onPointerDown}
      onPointerMove={hold.onPointerMove}
      onPointerUp={hold.onPointerUp}
      onPointerCancel={hold.onPointerCancel}
      onPointerLeave={hold.onPointerLeave}
    >
      <Card id={id} width={width} forceEnlarged={isSelected(id)} enlargeAnchor="inPlay" />
      {children}
    </div>
  )
}
