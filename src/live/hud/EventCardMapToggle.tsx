import { useEventCardPlayStore } from './eventCardPlayStore'

/** Moves the event cards out of the way of the map and back. It sits by the action bar, because the
 *  spot above the cards belongs to the panels that pieces are dragged out of. */
export function EventCardMapToggle() {
  const hidden = useEventCardPlayStore((s) => s.trayHidden)
  const setHidden = useEventCardPlayStore((s) => s.setHidden)
  return (
    <button
      type="button"
      className="live-commands__row live-commands__map-toggle"
      aria-expanded={!hidden}
      onClick={() => setHidden(!hidden)}
    >
      {hidden ? 'Show cards' : 'Look at the map'}
    </button>
  )
}
