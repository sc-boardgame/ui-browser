/**
 * eventCardSurfaces — the one declarative answer to *"is this DOM node part of the event-card
 * selection's own UI?"*, consulted by `hud/event/EventCardTray.tsx`'s click-away listener.
 */

/** The opt-in marker. Put it on the ROOT of any surface that renders because a tray card is
 *  selected, e.g. `<div {...{[EVENT_CARD_SURFACE_ATTR]: ''}}>` or the literal attribute in JSX. */
export const EVENT_CARD_SURFACE_ATTR = 'data-event-card-surface'

/** The selector form, for `closest()`. */
export const EVENT_CARD_SURFACE_SELECTOR = `[${EVENT_CARD_SURFACE_ATTR}]`

/**
 * Whether `target` sits inside a marked selection surface — so a press on it must NOT clear the
 * selection. Non-`Element` targets (text nodes, `document`) answer `false`, the same fail-toward-
 * dismiss polarity the original click-away had.
 */
export function isEventCardSelectionSurface(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return target.closest(EVENT_CARD_SURFACE_SELECTOR) !== null
}
