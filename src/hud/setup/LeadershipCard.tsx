/**
 * LeadershipCard — one Brood War Leadership card on the Setup picker: the REAL scanned card
 * face, rendered through the shared `<Card>`, so it gets the app's one preview →
 * hover/long-press enlarge path and on-demand image loading for free. Under the face, a one-line
 * caption (the printed name, and on the choice surface the printed starting roster) plus the
 * choice state — so a row of small cards is scannable without enlarging each one; the card
 * itself is where the rules text is read.
 */
import { useRef } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { Card } from '../common/Card'
import { useCardSelection } from '../common/useCardSelection'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { forcesLine } from './leadershipDeckModel'
import type { LeadershipCardState } from './leadershipChoiceModel'
import './LeadershipCard.css'

export interface LeadershipCardProps {
  model: LeadershipCardModel
  accent: string
  /** The face's rendered width in px (`leadershipCardSizes.ts`); height follows the card aspect. */
  width: number
  /** `'name'` — the printed name only (the preview row); `'full'` — plus the printed starting
   *  roster (the choice, where that line is what the player weighs). */
  caption: 'name' | 'full'
  /** Choice-surface state; omitted for the read-only preview. */
  state?: LeadershipCardState
  /** Why an `unavailable` card can't be chosen. */
  unavailableReason?: string | undefined
  selected?: boolean
  /** Present ⇒ the card is a selectable radio (the choice surface). */
  onSelect?: () => void
  /** The choice surface's enlarged view: whether THIS card is open, and the switch for it. */
  reading?: boolean
  onRead?: (open: boolean) => void
}

export function LeadershipCard({
  model,
  accent,
  width,
  caption,
  state,
  unavailableReason,
  selected,
  onSelect,
  reading = false,
  onRead,
}: LeadershipCardProps) {
  const selectable = onSelect !== undefined && state === 'choosable'
  /** The read-only PREVIEW surface (`FactionDetail`'s row). */
  const previewSurface = onSelect === undefined
  const { select, isSelected } = useCardSelection(null)
  const held = previewSurface && isSelected(model.cardId)

  /** Some browsers still send a click when a hold ends; it must not close the card again. */
  const openedByHold = useRef(false)
  const holdToRead = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: () => {
      if (previewSurface) {
        select(model.cardId)
        return
      }
      openedByHold.current = true
      onRead?.(true)
    },
    // ⚠ Deliberate no-op — the whole point of the live report is that the prominent display must
    // survive the `pointerup` this hook retracts on. The shared document listener closes it. See
    // `CardHand`/`EventCardsInPlay`'s copies of this comment; do not "fix" the hook.
    onHoverEnd: () => {},
  })
  const activate = () => {
    if (openedByHold.current) {
      openedByHold.current = false
      return
    }
    if (selectable && !selected) onSelect()
    else onRead?.(!reading)
  }

  const classes = [
    'lead-card',
    `lead-card--${caption}`,
    state && `lead-card--${state}`,
    selected && 'lead-card--selected',
    selectable && 'lead-card--selectable',
  ]
    .filter(Boolean)
    .join(' ')
  const style = { '--lead-card-accent': accent, '--lead-card-w': `${width}px` } as CSSProperties
  const badge =
    state === 'committed' ? 'Chosen' : state === 'unavailable' ? unavailableReason : undefined
  const forces = caption === 'full' ? forcesLine(model) : undefined

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    openedByHold.current = false
    activate()
  }

  return (
    <div
      className={classes}
      style={style}
      role={onSelect ? 'radio' : undefined}
      aria-checked={onSelect ? selected === true : undefined}
      aria-disabled={onSelect ? !selectable : undefined}
      aria-label={model.name}
      data-card-key={model.key}
      onClick={previewSurface ? undefined : activate}
      onKeyDown={previewSurface ? undefined : onKeyDown}
      onPointerDown={(e) => {
        openedByHold.current = false
        holdToRead.onPointerDown(e)
      }}
      onPointerMove={holdToRead.onPointerMove}
      onPointerUp={holdToRead.onPointerUp}
      onPointerCancel={holdToRead.onPointerCancel}
      onPointerLeave={holdToRead.onPointerLeave}
    >
      <div className="lead-card__art">
        <Card
          id={model.cardId}
          width={width}
          enlargeOnHover={previewSurface}
          forceEnlarged={reading || held}
          enlargeAnchor="prompt"
        />
      </div>
      <div className="lead-card__caption">
        <span className="lead-card__name">{model.name}</span>
        {forces && <span className="lead-card__forces">{forces}</span>}
        {badge && <span className="lead-card__badge">{badge}</span>}
      </div>
    </div>
  )
}
