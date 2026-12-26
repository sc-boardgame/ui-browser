/**
 * chooserStore — the request state for the shared `CommandChooser` popover (hookup Phase 3,
 * Stream C, doc 03 §3.7). A map gesture that resolves to MORE THAN ONE legal command (or a
 * click that offers several, e.g. PlaceOrder types, or PlaceBase + Decline) sets a
 * `ChooserRequest` here; `CommandChooser` renders it as an anchored popover and clears it on
 * pick / outside-click / Escape.
 *
 * Screen-anchored: the request carries the clamped screen `(x, y)` of the triggering pointer
 * gesture (doc 03 §3.7 "a simple clamped x/y from the triggering event is fine"). Kept as its own
 * tiny zustand slice (not folded into `liveStore`, whose shape is frozen for the bridge) so the
 * pure open/close logic is trivially testable and the DOM overlay subscribes narrowly.
 */
import { create } from 'zustand'
import type { Command } from 'sc-console/core'

/** A non-command chooser row (e.g. the PlaceOrder chooser's "Focus planet" row that preserves the
 *  old camera-focus behavior). Carries its own action callback. */
export interface ChooserExtraRow {
  label: string
  /** Picks the token the order menu draws for this row. */
  order?: 'defend'
  onPick: () => void
}

export interface ChooserRequest {
  /** The candidate commands to offer (each rendered via `labelCommand`). */
  candidates: Command[]
  /** Screen coordinates to anchor the popover near (clamped by the component). */
  screenX: number
  screenY: number
  /** Optional extra rows (non-command actions) rendered below the command rows. */
  extraRows?: ChooserExtraRow[]
  /** Optional non-interactive explanation rendered above the rows (e.g. why an option the
   *  player expected is missing from the engine's offer). */
  note?: string
  /** Optional owner of a picked command row. When set, `submitChosen` hands the picked command
   *  here instead of submitting it verbatim — for a gesture that must compose the command itself
   *  and learn its outcome (a build picked out of several, ui-browser#136). */
  onPick?: (cmd: Command) => void
  /** Called when the request goes away WITHOUT a command row being picked: outside-click, Escape,
   *  an extra row, or another request replacing it. Lets an `onPick` owner settle its gesture. */
  onDismiss?: () => void
}

export interface ChooserStore {
  request: ChooserRequest | null
  /** Open the chooser with a set of candidates anchored at a screen position. */
  open: (request: ChooserRequest) => void
  /** Dismiss the chooser (outside-click / Escape / an extra row) — fires the request's `onDismiss`. */
  close: () => void
  /** Take the open request for a picked command row: clears it WITHOUT firing `onDismiss`. */
  take: () => ChooserRequest | null
}

export const useChooserStore = create<ChooserStore>((set, get) => ({
  request: null,
  open: (request) => {
    const previous = get().request
    set({ request })
    previous?.onDismiss?.()
  },
  close: () => {
    const previous = get().request
    set({ request: null })
    previous?.onDismiss?.()
  },
  take: () => {
    const previous = get().request
    set({ request: null })
    return previous
  },
}))
