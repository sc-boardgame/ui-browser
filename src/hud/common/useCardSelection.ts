/**
 * The one owner of `uiStore.selectedCardId`'s click-away contract.
 *
 * The fix: a MODULE-scoped registry of container elements and exactly ONE `document`-level
 * `pointerdown` listener, shared by every component that calls this hook — reference-counted so
 * it is installed once no matter how many of the hand/event-cards/technologies clusters are
 * mounted together, and torn down only when the last of them unmounts.
 */
import { useCallback, useEffect } from 'react'
import type { RefObject } from 'react'
import type { CardId } from '../../engine/types'
import { useUiStore } from '../../state/uiStore'

/** Every currently-mounted cluster's own container element, registered by its own hook instance. A
 *  `pointerdown` inside any one of these is "inside the selection UI", not "outside" it. */
const containers = new Set<HTMLElement>()

/**
 * The second job's subscribers — one per mounted `useClusterLift`, each of which decides for
 * itself whether the pointerdown was outside ITS container. They are notified for every
 * pointerdown the `.hud-card-enlarged` exemption lets through, including ones inside another
 * cluster.
 */
const dismissListeners = new Set<(e: PointerEvent) => void>()

/** How many things currently need the shared `document` listener — hook instances plus lift
 *  subscribers. Reference count, so the listener installs once and tears down once regardless of
 *  how many of the hand/event-cards/technologies clusters are on screen at a time. */
let listenerUsers = 0

function retainDocumentListener(): void {
  if (listenerUsers === 0) document.addEventListener('pointerdown', onDocumentPointerDown)
  listenerUsers += 1
}

function releaseDocumentListener(): void {
  listenerUsers -= 1
  if (listenerUsers === 0) document.removeEventListener('pointerdown', onDocumentPointerDown)
}

function onDocumentPointerDown(e: PointerEvent) {
  const target = e.target as Node | null
  if (!target) return

  // The one check both jobs share, applied before either of them: a pointerdown inside the portaled
  // enlarged overlay is not a click-away at all. (The same `closest()` check `CardHand`'s original
  // effect used, kept verbatim — only its position moved, from inside the selection branch to in
  // front of both, which is behaviour-identical for selection.)
  if (target instanceof Element && target.closest('.hud-card-enlarged')) return

  // Job 1 — the selection. Nothing selected: nothing to dismiss. Cheap early-out so this costs
  // ~nothing on the overwhelming majority of pointerdowns, which is every one that isn't a
  // click-away.
  if (useUiStore.getState().selectedCardId !== null) {
    let insideSomeContainer = false
    for (const container of containers) {
      if (container.contains(target)) {
        insideSomeContainer = true
        break
      }
    }
    if (!insideSomeContainer) useUiStore.getState().setSelectedCardId(null)
  }

  // Job 2 — the tap-lifted clusters. Each subscriber applies its OWN container test; see the
  // header for why the two jobs read the registry differently.
  for (const listener of [...dismissListeners]) listener(e)
}

/**
 * Registers `listener` to be called for every document `pointerdown` that is not inside the
 * enlarged overlay — the second job of the ONE shared listener above. Returns its unsubscribe.
 *
 * Used only by `useClusterLift`.
 */
export function subscribeDismissPointerDown(listener: (e: PointerEvent) => void): () => void {
  dismissListeners.add(listener)
  retainDocumentListener()
  return () => {
    dismissListeners.delete(listener)
    releaseDocumentListener()
  }
}

/**
 * Registers `containerRef`'s element as one of the "inside" regions the shared click-away
 * listener must respect, and returns the selection accessors a cluster's card-click handler
 * needs.
 */
export function useCardSelection(containerRef: RefObject<HTMLElement | null> | null): {
  selectedCardId: CardId | null
  toggle(id: CardId): void
  select(id: CardId): void
  clear(): void
  isSelected(id: CardId): boolean
} {
  const selectedCardId = useUiStore((s) => s.selectedCardId)
  const setSelectedCardId = useUiStore((s) => s.setSelectedCardId)

  useEffect(() => {
    retainDocumentListener()
    return releaseDocumentListener
  }, [])

  useEffect(() => {
    const el = containerRef?.current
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

  /**
   * Set the slot, unconditionally.
   *
   * `toggle` is a CLICK — press the same card twice and the second one closes it, which is the
   * dismissal a click needs because a click has no other end.
   */
  const select = useCallback(
    (id: CardId) => {
      setSelectedCardId(id)
    },
    [setSelectedCardId],
  )

  /** Close the prominent display, whatever is in it. */
  const clear = useCallback(() => {
    setSelectedCardId(null)
  }, [setSelectedCardId])

  const isSelected = useCallback((id: CardId) => selectedCardId === id, [selectedCardId])

  return { selectedCardId, toggle, select, clear, isSelected }
}
