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
 *
 * ## A `null` container is a real answer, not a missing one
 *
 * Registering a container buys one thing: pointerdowns landing back inside that cluster do not
 * dismiss, because the cluster still has gestures of its own to run (tap-to-lift, swipe-to-scrub).
 * A surface with no such second gesture wants the opposite, and the Setup picker's Leadership
 * preview row is one — the ask is literally *"clicking anywhere again should close it"*. Passing
 * `null` says that: this consumer registers no inside region, so every pointerdown outside the
 * enlarged overlay dismisses, including one on the very card that opened it. It is a declared
 * policy rather than the absence of one, which is why it is spelled `null` here instead of by
 * quietly handing the hook a ref nobody ever attaches.
 *
 * ## [Iteration 14, M9] One listener, TWO jobs
 *
 * Touch adds a second dismissal to the same gesture: a tap-lifted cluster (`useClusterLift`, 05
 * §4.1) must drop when a `pointerdown` lands outside it, exactly as a selection must clear when one
 * lands outside every cluster. §4.1's instruction is explicit — *"reuse `useCardSelection`'s
 * container registry rather than adding a second document listener — one listener, two jobs, and
 * they can never disagree about what 'outside' means"* — so `subscribeDismissPointerDown` below
 * hangs the lift dismissal off THIS listener rather than installing another one. H4 is not just
 * about the count of listeners; it is about two listeners drifting on the definition of "outside".
 *
 * The two jobs read the registry differently, deliberately, and this is the one place that
 * difference is written down:
 *
 *  - **Selection** clears when the target is outside *every* registered container. There is one
 *    global `selectedCardId` slot, so "still inside the selection UI" means inside any of it.
 *  - **Cluster lift** is per-cluster state, so each subscriber judges the target against its OWN
 *    container: tapping the event strip lifts the event strip AND drops the hand, which is the
 *    behaviour the ask describes ("tapping the general card hand area" is a place, not a mode).
 *
 * What they can never disagree about is the part that would actually be a bug: the
 * `.hud-card-enlarged` exemption, which is applied ONCE, here, before either job runs.
 *
 * ## [Live feedback] The hand's swipe-to-scrub adds a WRITER, not a listener
 *
 * *"Once held … I want to be able to swipe my thumb left and right on the card hand to immediately
 * swap between the card that is shown prominently."* That gesture lives entirely between one
 * `pointerdown` and its `pointerup`, so it needs nothing from the document listener above — the
 * moves are delivered to the pressed card by touch's implicit pointer capture and handled on
 * `CardHand`'s own `onPointerMove`. What it needed from THIS module is a second way to write the
 * slot: `select` (set) alongside `toggle` (set-or-clear). Both are here, for the reason the
 * click-away listener is: the set of things that may write `selectedCardId` and the rule that
 * clears it are one contract, and splitting them across files is how they start disagreeing.
 *
 * ## [Live feedback, iteration 14 — the combat hand's hold-during-placement] `clear` is the THIRD
 * ## writer, and it lands here for exactly the same reason
 *
 * *"make the prominent display disappear once we drag the card away from the hand"*
 * (`hud/combat/CombatHands.tsx`'s own header carries the full state machine). That is a **mid-press**
 * dismissal: no `pointerdown` lands outside anything — the finger never lifted — so the document
 * listener above cannot be the one to do it, and the gesture that must do it has no `CardId` to hand,
 * so `toggle` cannot express it either. (⭐ A follow-up live report moved WHICH gesture that is —
 * from "any travel past `CLICK_TRAVEL_THRESHOLD_PX` while a drag is already in flight" to "the thumb
 * rose out of the hand, which is what STARTS the drag"; see `combatHandDragEscapePx`. `clear`'s
 * contract is untouched by that, which is the point of it living here.) `clear()` is that write, and it lives beside the other two rather than as a
 * direct `useUiStore.setSelectedCardId(null)` in the component so that the answer to "what closes the
 * prominent display?" stays readable from ONE header (H4's real content — it is about two rules
 * drifting, not merely about two listeners).
 *
 * It is deliberately unconditional, matching what the document listener itself does when a
 * `pointerdown` lands outside every container: there is one global slot, so "close it" means close
 * whatever is in it. A caller that wants "close it only if it is still MY card" already has that —
 * `toggle(id)` is exactly that operation.
 */
import { useCallback, useEffect } from 'react'
import type { RefObject } from 'react'
import type { CardId } from '../../engine/types'
import { useUiStore } from '../../state/uiStore'

/** Every currently-mounted cluster's own container element, registered by its own hook instance. A
 *  `pointerdown` inside any one of these is "inside the selection UI", not "outside" it. */
const containers = new Set<HTMLElement>()

/** [Iteration 14, M9] The second job's subscribers — one per mounted `useClusterLift`, each of
 *  which decides for itself whether the pointerdown was outside ITS container (see the header).
 *  They are notified for every pointerdown the `.hud-card-enlarged` exemption lets through,
 *  including ones inside another cluster. */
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
 * [Iteration 14, M9] Registers `listener` to be called for every document `pointerdown` that is not
 * inside the enlarged overlay — the second job of the ONE shared listener above (05 §4.1, hazard
 * H4). Returns its unsubscribe.
 *
 * Used only by `useClusterLift`. It exists so that "a tap outside drops the lift" and "a pointerdown
 * outside clears the selection" are two consequences of a single event handler rather than two
 * handlers that could observe the DOM in different states.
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
 * Registers `containerRef`'s element as one of the "inside" regions the shared click-away listener
 * must respect, and returns the selection accessors a cluster's card-click handler needs.
 *
 * `containerRef.current` is read on mount/update rather than passed as a plain element, matching
 * how every caller already has it (a `useRef` on the cluster's own wrapping `<div>`) — the ref may
 * not be attached yet on the render that calls this hook, so registration happens in an effect,
 * exactly as `CardHand`'s original inline effect did.
 *
 * `null` registers nothing — see "A `null` container is a real answer" in this module's header.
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
   * [Live feedback — the hand's swipe-to-scrub, `CardHand.tsx`] Set the slot, unconditionally.
   *
   * Not a variant of `toggle` for a caller that could not be bothered to check: they are different
   * gestures with different contracts. `toggle` is a CLICK — press the same card twice and the
   * second one closes it, which is the dismissal a click needs because a click has no other end.
   * A scrub is one continuous press that happens to pass over many cards, and it ends on release;
   * routing it through `toggle` would blank the prominent display the moment the finger slid back
   * over the card it started on, which is precisely the movement the gesture is made of.
   *
   * It lives HERE rather than as a direct `useUiStore` write in the component for the reason this
   * whole module exists (H4): the click-away listener's registry and the slot's writers stay in
   * one file, so "who may set `selectedCardId`, and what dismisses it" is answerable by reading
   * one header.
   */
  const select = useCallback(
    (id: CardId) => {
      setSelectedCardId(id)
    },
    [setSelectedCardId],
  )

  /**
   * [Live feedback — the combat hand's hold-during-placement] Close the prominent display, whatever
   * is in it. See this module's header for why the mid-press dismissal cannot come off the document
   * listener and cannot be spelled as a `toggle`.
   */
  const clear = useCallback(() => {
    setSelectedCardId(null)
  }, [setSelectedCardId])

  const isSelected = useCallback((id: CardId) => selectedCardId === id, [selectedCardId])

  return { selectedCardId, toggle, select, clear, isSelected }
}
