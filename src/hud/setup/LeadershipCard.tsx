/**
 * LeadershipCard — one printed Brood War Leadership card, rendered as a text card (there is no
 * card art for this component set — `[PLACEHOLDER]`-free by design: every line is real catalog
 * data off `LeadershipCardModel`, so a typographic card IS the honest rendering, not a stand-in).
 * PURE PRESENTATION: every fact arrives via `model`; the per-card `state`/`hint` (when shown as a
 * choice) come from `leadershipChoiceModel.ts`, never decided here.
 *
 * Two sizes, one structure: `compact` inside the faction detail's Stage I preview, `full` as the
 * choice itself. Renders a `<button role="radio">` when `onSelect` is given (the choice), a plain
 * `<article>` otherwise (the preview) — the same element tree, so the two read as the same card.
 *
 * Accent: `--lcard-accent`, set inline from the owning faction's `FactionCardModel.accent`. Its
 * own name rather than `--faction-accent` (the LOCAL player's colour, `hud/useFactionTheme.ts`)
 * or the roster tile's `--faction-tile-accent`, for the same shadowing reason those two are kept
 * apart.
 */
import type { CSSProperties } from 'react'
import type { LeadershipCardModel } from './leadershipDeckModel'
import { LEADERSHIP_TRAIT_LABEL } from './leadershipDeckModel'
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
  size: 'compact' | 'full'
  /** Choice-surface state; omitted for the read-only preview. */
  state?: LeadershipCardState
  hint?: string
  selected?: boolean
  /** Present ⇒ the card is a selectable radio (the choice surface). */
  onSelect?: () => void
}

function forcesLine(model: LeadershipCardModel): string {
  const workers = `${model.startingWorkers} worker${model.startingWorkers === 1 ? '' : 's'}`
  const transports = `${model.startingTransports} transport${model.startingTransports === 1 ? '' : 's'}`
  return `${workers} · ${transports}`
}

export function LeadershipCard({
  model,
  accent,
  size,
  state,
  hint,
  selected,
  onSelect,
}: LeadershipCardProps) {
  const selectable = onSelect !== undefined && state === 'choosable'
  const classes = [
    'lcard',
    `lcard--${size}`,
    state && `lcard--${state}`,
    selected && 'lcard--selected',
    selectable && 'lcard--selectable',
  ]
    .filter(Boolean)
    .join(' ')
  const style = { '--lcard-accent': accent } as CSSProperties
  const badge = state ? STATE_BADGE[state] : undefined

  const body = (
    <>
      <header className="lcard__head">
        <span className="lcard__stage">Stage {model.stage}</span>
        <span className="lcard__name">{model.name}</span>
      </header>
      {model.traits.length > 0 && (
        <ul className="lcard__traits" aria-label="Traits">
          {model.traits.map((trait) => (
            <li key={trait} className={`lcard__trait lcard__trait--${trait}`}>
              {LEADERSHIP_TRAIT_LABEL[trait]}
            </li>
          ))}
        </ul>
      )}
      {model.startingUnits.length > 0 && (
        <div className="lcard__forces">
          <span className="lcard__forces-label">Starts with</span>
          <ul className="lcard__units">
            {model.startingUnits.map((u) => (
              <li key={u.name}>
                <b>{u.count}×</b> {u.name}
              </li>
            ))}
          </ul>
          <span className="lcard__forces-meta">{forcesLine(model)}</span>
        </div>
      )}
      <p className="lcard__text">{model.text}</p>
      {(badge || hint) && (
        <footer className="lcard__foot">
          {badge && <span className="lcard__badge">{badge}</span>}
          {hint && <span className="lcard__hint">{hint}</span>}
        </footer>
      )}
    </>
  )

  if (onSelect === undefined) {
    return (
      <article className={classes} style={style}>
        {body}
      </article>
    )
  }
  return (
    <button
      type="button"
      className={classes}
      style={style}
      role="radio"
      aria-checked={selected === true}
      aria-disabled={!selectable}
      onClick={selectable ? onSelect : undefined}
    >
      {body}
    </button>
  )
}
