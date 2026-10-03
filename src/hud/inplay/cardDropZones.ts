/**
 * cardDropZones — the in-play panel's DOM drop zones for a build-cart unit released onto a
 * Leadership card (`BuildUnitOntoLeadershipCard`, Covert Operations / Conclave Fleet).
 *
 * The build cart's unit drag is a ground raycast on release (`hud/build/placementDrag.ts`), which
 * knows nothing about DOM panels. Each card that can hold units registers its element here while
 * it is mounted, and the release asks `cardDropZoneAt` first: a release over a registered card is
 * a build onto that card, anything else falls through to the map exactly as before.
 *
 * Hit-testing is a plain rect test, padded by `SNAP_PAD_PX` so a release just beside a small card
 * still lands on it — the card is small on a phone, and a near miss that silently builds nothing is
 * the worse failure.
 */
import { create } from 'zustand'

export const SNAP_PAD_PX = 16

type RectSource = () => DOMRect | null

const zones = new Map<string, RectSource>()

/** Register a card's live rect under its `leadershipCardKey`. Returns the unregister function. */
export function registerCardDropZone(cardKey: string, getRect: RectSource): () => void {
  zones.set(cardKey, getRect)
  return () => {
    if (zones.get(cardKey) === getRect) zones.delete(cardKey)
  }
}

/** The card under `(x, y)` (padded), restricted to `accepting` when given — nearest centre wins
 *  when padded rects overlap. `null` for a miss. */
export function cardDropZoneAt(x: number, y: number, accepting?: ReadonlySet<string>): string | null {
  let best: string | null = null
  let bestSq = Infinity
  for (const [key, getRect] of zones) {
    if (accepting && !accepting.has(key)) continue
    const r = getRect()
    if (!r) continue
    if (
      x < r.left - SNAP_PAD_PX ||
      x > r.right + SNAP_PAD_PX ||
      y < r.top - SNAP_PAD_PX ||
      y > r.bottom + SNAP_PAD_PX
    ) {
      continue
    }
    const dx = x - (r.left + r.width / 2)
    const dy = y - (r.top + r.height / 2)
    const sq = dx * dx + dy * dy
    if (sq < bestSq) {
      bestSq = sq
      best = key
    }
  }
  return best
}

/** Test seam: forget every registration. */
export function resetCardDropZones(): void {
  zones.clear()
}

/**
 * The card a build drag is currently hovering, for the snap highlight. Written by the drag's own
 * move handler only when it CHANGES (discrete, never per-pointermove), read by the card.
 */
interface CardDropHoverState {
  hoveredCardKey: string | null
  /** The cards that would accept the unit in flight — set at drag start, cleared at release. */
  acceptingCardKeys: ReadonlySet<string>
  setHovered(key: string | null): void
  setAccepting(keys: ReadonlySet<string>): void
}

const NONE: ReadonlySet<string> = new Set()

export const useCardDropHoverStore = create<CardDropHoverState>((set, get) => ({
  hoveredCardKey: null,
  acceptingCardKeys: NONE,
  setHovered: (key) => {
    if (get().hoveredCardKey !== key) set({ hoveredCardKey: key })
  },
  setAccepting: (keys) => set({ acceptingCardKeys: keys.size === 0 ? NONE : keys }),
}))
