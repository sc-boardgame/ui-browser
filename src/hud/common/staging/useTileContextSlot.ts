/**
 * useTileContextSlot — a `StagingTile`'s claim on one of the app's bounded WebGL contexts.
 *
 * The second of the two gates a tile's `<Canvas>` passes. They answer different questions and both
 * must say yes:
 *
 *  1. `canvasBudget.ts`'s `useCanvasMountGate` — *"is this tile on screen?"* Bounds a long list as
 *     it scrolls. Bounds nothing when a dozen tiles are genuinely visible at once, which is exactly
 *     the build Inventory's Units page and the combat staging area.
 *  2. **this hook** — *"is there a context left to spend?"* An absolute cap, so the browser is
 *     never the one deciding, because the browser's decision is to kill the OLDEST context, and the
 *     oldest context in this app is always the map. See `state/webglContextBudget.ts` for the
 *     policy, the two capability signals behind it, and the defect it was written for.
 *
 * A tile asks for a slot only while it is visible, and gives it back the moment it is not — so an
 * off-screen tile can never hold a context away from an on-screen one. Unmounting releases too, via
 * the effect's own cleanup, which is what makes a closed overlay hand every one of its slots back
 * at once.
 *
 * The id is React's `useId()`: stable for the component instance's whole life, unique across the
 * tree, and never derived from the tile's data — two tiles showing the same unit are two distinct
 * claims, and a tile whose payload changes keeps the slot it already holds rather than releasing
 * and re-queueing behind everyone else.
 */
import { useEffect, useId } from 'react'
import { useTileContextBudget } from '../../../state/webglContextBudget'

/**
 * Ask for a context slot while `wanted`, and report whether one was granted.
 *
 * Returns `false` for a tile that wants a slot but is over budget — the tile still renders
 * everything except its `<Canvas>`, exactly as it does while off screen.
 */
export function useTileContextSlot(wanted: boolean): boolean {
  const id = useId()
  const request = useTileContextBudget((s) => s.request)
  const release = useTileContextBudget((s) => s.release)
  const granted = useTileContextBudget((s) => s.granted.includes(id))

  useEffect(() => {
    if (!wanted) {
      release(id)
      return
    }
    request(id)
    // The cleanup runs both on unmount and whenever `wanted` flips — either way the slot goes back
    // to the pool immediately, rather than at the next render of some other tile.
    return () => release(id)
  }, [wanted, id, request, release])

  return wanted && granted
}
