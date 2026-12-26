import { create } from 'zustand'

/** The place in the phase strip for requests that fit on one line, so that they cover no part of
 *  the board. `hud/top/TopBar.tsx` offers it; null while the strip is hidden. */
export const useActionSlotStore = create<{ slot: HTMLElement | null }>()(() => ({ slot: null }))
