/**
 * LeadershipCard — one Brood War Leadership card on the Setup picker: the REAL scanned card face,
 * rendered through the shared `<Card>` (hookup guide §1.5 — "reuse the `<Card>` model, don't build
 * a second one"), so it gets the app's one preview → hover/long-press enlarge path and on-demand
 * image loading for free. Under the face, a one-line caption (the printed name, and on the choice
 * surface the printed starting roster) plus the choice state — so a row of small cards is scannable
 * without enlarging each one; the card itself is where the rules text is read.
 *
 * PURE PRESENTATION: every fact arrives via `model` (`leadershipDeckModel.ts`) and, on the choice
 * surface, `state`/`hint` (`leadershipChoiceModel.ts`); nothing is decided here. Renders a
 * `role="radio"` wrapper when `onSelect` is given (the choice), a plain block otherwise (the
 * faction detail's read-only preview). The wrapper is not itself focusable — `<Card>`'s own
 * focusable preview is the tab stop, and Enter/Space on it bubbles up to select here.
 *
 * Two ways to read a card, by surface. The PREVIEW keeps `<Card>`'s ordinary hover enlarge (nothing
 * else to click there). A SELECTABLE card turns it off — the enlarged overlay portals over the
 * preview and would swallow the very click meant to select it (the `EventCardTray`/`CardHand`
 * precedent: a clickable card never hover-enlarges) — and offers a *Read card* button in its
 * caption instead, which the owner turns into `forceEnlarged` (`reading`) so exactly one card is
 * open at a time and a click anywhere else closes it.
 *
 * ## The preview surface's touch gesture: hold to open, tap anywhere to close
 *
 * A touchscreen has no hover, so `<Card>`'s built-in `useLongPressHover` substitutes a press for it
 * — and, being a *hover* substitute, it retracts on `pointerup`, which is a hold you must keep
 * holding. Reported live: *"you have to hold for the leadership card to stay in the prominent
 * preview — instead it should stay after hold and release but clicking anywhere again should close
 * it"*. That is not a hover at all; it is the app's PROMINENT DISPLAY, and this file drives it
 * exactly the way the hand and the in-play strips already do (`docs/.../05-card-display-model.md`
 * §4.2) rather than inventing a fourth mechanism: a `SELECT_PRESS_MS` press writes the one global
 * `uiStore.selectedCardId` slot through `useCardSelection`, `<Card forceEnlarged>` keeps the portal
 * open past the release, and the shared document-level `pointerdown` listener closes it. The one
 * thing that differs from those three surfaces is deliberate — this one registers NO container
 * (`useCardSelection(null)`), so a tap on a preview card dismisses too, which is what "clicking
 * anywhere" asks for. A mouse never reaches any of this: `useLongPressHover` is a no-op for
 * `pointerType === 'mouse'`, so desktop hover-enlarge is untouched.
 *
 * `<Card>`'s own hover-substitute press still runs underneath on the preview surface (that is what
 * `enlargeOnHover` buys the mouse, and it cannot be gated per pointer type from out here). It opens
 * the identical portal on the identical card, so the two agree while the finger is down, and it is
 * simply subsumed once the finger lifts: it retracts `enlargedCardId`, `forceEnlarged` holds the
 * overlay open, and the display stays until the next pointerdown.
 *
 * `enlargeAnchor="prompt"` for the same live report's other half — *"the hold for prominent preview
 * of a leadership card is not in a fixed place for ALL leadership cards"*. The default `'preview'`
 * anchor centres the enlarged box horizontally on the preview it grew from, so card 1 and card 3 of
 * a row land in different places; `'prompt'` is a fixed rect derived from the viewport alone
 * (`cardEnlargeAnchor.ts`'s `promptEnlargedRect`), which is the same anchor and the same reasoning
 * every other prominent display in the app already uses.
 *
 * Accent: `--lead-card-accent`, set inline from the owning faction's colour — its own name rather
 * than `--faction-accent` (the LOCAL player's colour, `hud/useFactionTheme.ts`) for the same
 * shadowing reason the roster tile's `--faction-tile-accent` has its own.
 */
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react'
import { Card } from '../common/Card'
import { useCardSelection } from '../common/useCardSelection'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { forcesLine } from './leadershipDeckModel'
import type { LeadershipCardState } from './leadershipChoiceModel'
import './LeadershipCard.css'

const STATE_BADGE: Partial<Record<LeadershipCardState, string>> = {
  committed: 'Committed',
  unavailable: 'Not offered',
}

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
  hint?: string
  selected?: boolean
  /** Present ⇒ the card is a selectable radio (the choice surface). */
  onSelect?: () => void
  /** The choice surface's on-demand enlarged view: whether THIS card is open, and the toggle. */
  reading?: boolean
  onToggleRead?: () => void
  /** The selected card's in-card resolution editor (`LeadershipResolutionEditor.tsx`), if any. */
  composer?: ReactNode
}

export function LeadershipCard({
  model,
  accent,
  width,
  caption,
  state,
  hint,
  selected,
  onSelect,
  reading,
  onToggleRead,
  composer,
}: LeadershipCardProps) {
  const selectable = onSelect !== undefined && state === 'choosable'
  /** The read-only PREVIEW surface (`FactionDetail`'s row) — the only one with a hold gesture; the
   *  choice surface reads a card through its own *Read card* button instead. */
  const previewSurface = onSelect === undefined
  const { select, isSelected } = useCardSelection(null)
  const held = previewSurface && isSelected(model.cardId)

  const holdToRead = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: () => select(model.cardId),
    // ⚠ Deliberate no-op — the whole point of the live report is that the prominent display must
    // survive the `pointerup` this hook retracts on. The shared document listener closes it. See
    // `CardHand`/`EventCardsInPlay`'s copies of this comment; do not "fix" the hook.
    onHoverEnd: () => {},
  })
  const holdHandlers = previewSurface
    ? {
        onPointerDown: holdToRead.onPointerDown,
        onPointerMove: holdToRead.onPointerMove,
        onPointerUp: holdToRead.onPointerUp,
        onPointerCancel: holdToRead.onPointerCancel,
        onPointerLeave: holdToRead.onPointerLeave,
      }
    : {}

  const classes = [
    'lead-card',
    state && `lead-card--${state}`,
    selected && 'lead-card--selected',
    selectable && 'lead-card--selectable',
  ]
    .filter(Boolean)
    .join(' ')
  const style = { '--lead-card-accent': accent, width } as CSSProperties
  const badge = state ? STATE_BADGE[state] : undefined
  const forces = caption === 'full' ? forcesLine(model) : undefined

  const onKeyDown = selectable
    ? (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }
    : undefined

  return (
    <div
      className={classes}
      style={style}
      role={onSelect ? 'radio' : undefined}
      aria-checked={onSelect ? selected === true : undefined}
      aria-disabled={onSelect ? !selectable : undefined}
      aria-label={model.name}
      data-card-key={model.key}
      onClick={selectable ? onSelect : undefined}
      onKeyDown={onKeyDown}
      {...holdHandlers}
    >
      <div className="lead-card__art">
        <Card
          id={model.cardId}
          width={width}
          enlargeOnHover={previewSurface}
          forceEnlarged={reading === true || held}
          enlargeAnchor="prompt"
        />
      </div>
      <div className="lead-card__caption">
        <span className="lead-card__name">{model.name}</span>
        {forces && <span className="lead-card__forces">{forces}</span>}
        {onToggleRead && (
          <button
            type="button"
            className="lead-card__read"
            aria-pressed={reading === true}
            onClick={(e) => {
              e.stopPropagation()
              onToggleRead()
            }}
          >
            {reading ? 'Close' : 'Read card'}
          </button>
        )}
        {badge && <span className="lead-card__badge">{badge}</span>}
        {hint && <span className="lead-card__hint">{hint}</span>}
        {composer}
      </div>
    </div>
  )
}
