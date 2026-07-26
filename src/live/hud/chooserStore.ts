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
  onPick: () => void
}

export interface ChooserRequest {
  /** The candidate commands to offer (each rendered via `labelCommand`). */
  candidates: Command[]
  /** Screen coordinates to anchor the popover near (clamped by the component). */
  screenX: number
  screenY: number
  /** Optional extra rows (non-command actions) rendered above the "open in console" row. */
  extraRows?: ChooserExtraRow[]
  /**
   * Optional heading + one-line explanation, rendered above the candidate rows. Plain
   * gesture-driven choosers (a multi-route transport, PlaceOrder's type list, …) leave both
   * `undefined` and render exactly as before. Introduced for `RevealOrder` (doc
   * .../iteration5/07 §B2): that chooser must not read as "pick which planet to reveal" — it
   * cannot express that at all, since the engine withholds the face-down type↔planet join from
   * every viewer, including the order's own owner (`PLAN-BG-060`) — so it says so instead of
   * presenting a plain, misleadingly planet-scoped-looking list.
   */
  title?: string
  explanation?: string
}

export interface ChooserStore {
  request: ChooserRequest | null
  /** Open the chooser with a set of candidates anchored at a screen position. */
  open: (request: ChooserRequest) => void
  /** Dismiss the chooser (pick / outside-click / Escape). */
  close: () => void
}

export const useChooserStore = create<ChooserStore>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}))
