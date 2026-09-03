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
 * Two ways to read a card, by surface. The PREVIEW keeps `<Card>`'s ordinary hover/long-press
 * enlarge (nothing else to click there). A SELECTABLE card turns it off — the enlarged overlay
 * portals over the preview and would swallow the very click meant to select it (the
 * `EventCardTray`/`CardHand` precedent: a clickable card never hover-enlarges) — and offers a
 * *Read card* button in its caption instead, which the owner turns into `forceEnlarged` (`reading`)
 * so exactly one card is open at a time and a click anywhere else closes it.
 *
 * Accent: `--lead-card-accent`, set inline from the owning faction's colour — its own name rather
 * than `--faction-accent` (the LOCAL player's colour, `hud/useFactionTheme.ts`) for the same
 * shadowing reason the roster tile's `--faction-tile-accent` has its own.
 */
import type { CSSProperties, KeyboardEvent } from 'react'
import { Card } from '../common/Card'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { forcesLine } from './leadershipDeckModel'
import type { LeadershipCardState } from './leadershipChoiceModel'
import './LeadershipCard.css'

const STATE_BADGE: Partial<Record<LeadershipCardState, string>> = {
  committed: 'Committed',
  consoleOnly: 'Console only',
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
}: LeadershipCardProps) {
  const selectable = onSelect !== undefined && state === 'choosable'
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
    >
      <div className="lead-card__art">
        <Card
          id={model.cardId}
          width={width}
          enlargeOnHover={onSelect === undefined}
          forceEnlarged={reading === true}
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
      </div>
    </div>
  )
}
