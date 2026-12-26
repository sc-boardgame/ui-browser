/**
 * useTileContextSlot — a `StagingTile`'s claim on one of the app's bounded WebGL contexts.
 *
 * They answer different questions and both must say yes:
 * 1. `canvasBudget.ts`'s `useCanvasMountGate` — *"is this tile on screen?"*
 * 2. **this hook** — *"is there a context left to spend?"*
 *
 * A tile asks for a slot only while it is visible, and gives it back the moment it is not — so
 * an off-screen tile can never hold a context away from an on-screen one.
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
