/**
 * The build modals' free-placement drag context — the shared API and React context, split out from
 * the provider component (`BuildDragContext.tsx`) so that file exports only a component (keeps
 * fast-refresh happy) and so drag SOURCES can import `useBuildDrag` without pulling in the
 * provider. See `BuildDragContext.tsx` for the full rationale of the shared-controller design.
 */
import { createContext, useContext } from 'react'
import type { PlacedItemKind } from './buildComposition'

/** What a drag carries: the kind to place, an optional unit id (for `kind: 'unit'`), plus purely
 *  presentational hints for the floating ghost (a text label and the faction color swatch). */
export interface BuildDragPayload {
  kind: PlacedItemKind
  unitDefId?: string
  label: string
  color: string
}

export interface BuildDragApi {
  /** Begin a free-placement drag from a pointer-down at the given client coordinates. */
  startDrag: (payload: BuildDragPayload, clientX: number, clientY: number) => void
}

export const BuildDragContext = createContext<BuildDragApi | null>(null)

/** Access the drag controller. Returns a no-op-safe API when used outside a provider (defensive —
 *  in practice every source is rendered under `<BuildDragProvider>` inside `BuildOverlay`). */
export function useBuildDrag(): BuildDragApi {
  return useContext(BuildDragContext) ?? { startDrag: () => {} }
}
