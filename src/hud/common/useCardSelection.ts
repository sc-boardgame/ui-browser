/**
 * The one owner of `uiStore.selectedCardId`'s click-away contract (iteration 14, M8 — docs
 * .../iteration14/02-architecture.md §4, .../05-prominent-display-and-touch.md §3, hazard H4).
 *
 * Before this milestone only `CardHand` had a "prominent display": it wrote
 * `uiStore.selectedCardId` and rendered `<Card forceEnlarged>`, with a click-away `pointerdown`
 * listener scoped to its own container (`CardHand.tsx`'s own effect, now deleted from that file —
 * this hook is its extraction, not a rewrite of its behaviour). Iteration 14 item 5 gives the same
 * behaviour to two more surfaces (event cards in play, technologies in play). **Do not copy the
 * effect a second and third time** — a per-component `document` listener is exactly the bug H4
 * names, because with three containers each one's listener would only know about its own
 * container, and clicking a card in one cluster would fail to clear (or would wrongly clear)
 * another cluster's selection depending on which listener happened to run.
 *
 * The fix: a MODULE-scoped registry of container elements and exactly ONE `document`-level
 * `pointerdown` listener, shared by every component that calls this hook — reference-counted so it
 * is installed once no matter how many of the hand/event-cards/technologies clusters are mounted
 * together, and torn down only when the last of them unmounts. `uiStore.selectedCardId` itself is
 * unchanged: it was already a single global slot, which is correct — only one card is ever
 * prominently displayed at a time, and selecting a card in a different cluster should dismiss
 * whatever was selected before.
 *
 * A `pointerdown` clears the selection unless its target is inside ANY registered container, or
 * inside the portaled enlarged overlay itself (`.hud-card-enlarged` — the same `closest()` check
 * `CardHand`'s original effect used, kept verbatim).
 */
import { useCallback, useEffect } from 'react'
import type { RefObject } from 'react'
import type { CardId } from '../../engine/types'
import { useUiStore } from '../../state/uiStore'

/** Every currently-mounted cluster's own container element, registered by its own hook instance. A
 *  `pointerdown` inside any one of these is "inside the selection UI", not "outside" it. */
const containers = new Set<HTMLElement>()

/** How many hook instances are currently mounted — reference count for the single shared
 *  `document` listener below, so it installs once and tears down once regardless of how many of
 *  the hand/event-cards/technologies clusters are on screen at a time. */
let mountedCount = 0

function onDocumentPointerDown(e: PointerEvent) {
  // Nothing selected: nothing to dismiss. Cheap early-out so this listener costs ~nothing on the
  // overwhelming majority of pointerdowns, which is every one that isn't a click-away.
  if (useUiStore.getState().selectedCardId === null) return

  const target = e.target as Node | null
  if (!target) return

  for (const container of containers) {
    if (container.contains(target)) return
  }
  if (target instanceof Element && target.closest('.hud-card-enlarged')) return

  useUiStore.getState().setSelectedCardId(null)
}

/**
 * Registers `containerRef`'s element as one of the "inside" regions the shared click-away listener
 * must respect, and returns the selection accessors a cluster's card-click handler needs.
 *
 * `containerRef.current` is read on mount/update rather than passed as a plain element, matching
 * how every caller already has it (a `useRef` on the cluster's own wrapping `<div>`) — the ref may
 * not be attached yet on the render that calls this hook, so registration happens in an effect,
 * exactly as `CardHand`'s original inline effect did.
 */
export function useCardSelection(containerRef: RefObject<HTMLElement | null>): {
  selectedCardId: CardId | null
  toggle(id: CardId): void
  isSelected(id: CardId): boolean
} {
  const selectedCardId = useUiStore((s) => s.selectedCardId)
  const setSelectedCardId = useUiStore((s) => s.setSelectedCardId)

  useEffect(() => {
    if (mountedCount === 0) document.addEventListener('pointerdown', onDocumentPointerDown)
    mountedCount += 1
    return () => {
      mountedCount -= 1
      if (mountedCount === 0) document.removeEventListener('pointerdown', onDocumentPointerDown)
    }
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    containers.add(el)
    return () => {
      containers.delete(el)
    }
  }, [containerRef])

  const toggle = useCallback(
    (id: CardId) => {
      setSelectedCardId(selectedCardId === id ? null : id)
    },
    [selectedCardId, setSelectedCardId],
  )

  const isSelected = useCallback((id: CardId) => selectedCardId === id, [selectedCardId])

  return { selectedCardId, toggle, isSelected }
}
