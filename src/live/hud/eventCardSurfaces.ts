/**
 * eventCardSurfaces — the one declarative answer to *"is this DOM node part of the event-card
 * selection's own UI?"*, consulted by `hud/event/EventCardTray.tsx`'s click-away listener.
 *
 * ── The defect this module exists to prevent (found in live play, iteration 11 follow-up) ────────
 * The tray's click-away effect is a verbatim copy of `hud/bottom/CardHand.tsx`'s (`:104-115`): a
 * `document`-level `pointerdown` listener that clears the selection for any target outside the tray
 * container and outside the portaled `.hud-card-enlarged` overlay. That was correct while a tray
 * selection drove nothing but an enlarged card. It stopped being correct the moment M3 made the
 * selection drive a SECOND surface — the options row in the Commands bar — because clearing the
 * selection **unmounts that row**, and a button removed from the DOM between `pointerdown` and
 * `pointerup` never receives a `click` at all. The user-visible symptom was exact and total:
 * *"clicking Execute Event card does nothing."*
 *
 * Every unit test stayed green through it, because they all drive the button with `HTMLElement
 * .click()`, which dispatches `click` alone and never the `pointerdown` that fires the listener.
 * The regression test that pins this (`eventCardExecute.test.tsx`) therefore dispatches a REAL
 * `pointerdown` first — the property under test is a gesture, not a handler.
 *
 * ── Why an opt-in attribute rather than a list of class names in the tray ────────────────────────
 * `EventCardStaging.tsx` had already hit this exact hazard and solved it locally, with an
 * `e.stopPropagation()` on its own tile press and a comment saying why. That works, but it puts the
 * knowledge in the surface that happens to have been written last and gives a NEW surface no way to
 * discover the rule — which is precisely how M3's options row shipped without it. So the rule is a
 * contract instead: a surface that exists BECAUSE a card is selected marks its own root with
 * {@link EVENT_CARD_SURFACE_ATTR}, and the tray asks this module rather than knowing any foreign
 * class name. Marking is one attribute in the surface's own file; the tray never changes again.
 *
 * Placed in `live/hud/` beside `eventCardPlayStore`/`eventCardTrayVisibility` — the same home the
 * tray's other two policy modules already have, reached from `hud/event/**` over the permitted
 * `hud/** → live/**` edge. It is deliberately NOT folded into `eventCardTrayVisibility.ts`: that
 * module is pure, DOM-free policy with a DOM-free test, and this one is about DOM nodes.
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
