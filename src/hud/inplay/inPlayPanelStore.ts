/**
 * Which in-play panels are expanded: the global one (common play area, under the phase strip) and
 * at most ONE player's panel at a time. One player panel, not several, because each one opens
 * sideways over the map beside its card — two open at once would stack over each other and over
 * the board, which is exactly the clutter the collapsible panels exist to remove.
 */
import { create } from 'zustand'
import type { PlayerId } from '../../engine/types'

interface InPlayPanelState {
  globalOpen: boolean
  openPlayerId: PlayerId | null
  toggleGlobal(): void
  togglePlayer(id: PlayerId): void
  openPlayer(id: PlayerId): void
  closePlayer(): void
}

export const useInPlayPanelStore = create<InPlayPanelState>((set) => ({
  globalOpen: false,
  openPlayerId: null,
  toggleGlobal: () => set((s) => ({ globalOpen: !s.globalOpen })),
  togglePlayer: (id) => set((s) => ({ openPlayerId: s.openPlayerId === id ? null : id })),
  openPlayer: (id) => set({ openPlayerId: id }),
  closePlayer: () => set({ openPlayerId: null }),
}))
