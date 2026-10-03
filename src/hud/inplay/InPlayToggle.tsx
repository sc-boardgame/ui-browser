/**
 * The tab that expands an in-play panel. `direction` is where the panel opens, and it also picks
 * the tab's shape:
 *
 *  - `'right'` — a slim pull-tab hanging off the right edge of a player card: a small card-stack
 *    glyph, the count in a pill, and a chevron that turns to point back when open.
 *  - `'down'` — the common play area's drawer handle, hanging from the top edge of the screen: a
 *    wider strip with the glyph, an "In play" label, the count, and a chevron.
 *
 * Callers render it only when there is something behind it (maintainer: *"only show the expand
 * button when there is actually something in the expand area"*), so it never shows a zero.
 */
import type { CSSProperties } from 'react'

export function InPlayToggle({
  direction,
  open,
  count,
  label,
  onToggle,
  className,
  style,
}: {
  direction: 'down' | 'right'
  open: boolean
  count: number
  label: string
  onToggle: () => void
  className?: string
  /** Inline placement from the caller (a player tab's measured top and height). */
  style?: CSSProperties
}) {
  return (
    <button
      type="button"
      className={`inplay-toggle inplay-toggle--${direction}${open ? ' inplay-toggle--open' : ''}${
        className ? ` ${className}` : ''
      }`}
      style={style}
      aria-expanded={open}
      aria-label={`${label}: ${count} ${count === 1 ? 'card' : 'cards'}${open ? ', press to collapse' : ', press to expand'}`}
      title={label}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      <svg className="inplay-toggle__glyph" viewBox="0 0 16 18" aria-hidden="true">
        <rect x="5" y="1" width="10" height="13" rx="1.6" className="inplay-toggle__glyph-back" />
        <rect x="1" y="4" width="10" height="13" rx="1.6" className="inplay-toggle__glyph-front" />
      </svg>
      {direction === 'down' && <span className="inplay-toggle__label">In play</span>}
      <span className="inplay-toggle__count">{count}</span>
      <svg className="inplay-toggle__arrow" viewBox="0 0 10 10" aria-hidden="true">
        <path
          d="M3 1.5 L7 5 L3 8.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
