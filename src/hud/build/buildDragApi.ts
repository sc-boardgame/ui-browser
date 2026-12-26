/**
 * The build modals' free-placement drag context — the shared API and React context, split out from
 * the provider component (`BuildDragContext.tsx`) so that file exports only a component (keeps
 * fast-refresh happy) and so drag SOURCES can import `useBuildDrag` without pulling in the
 * provider. See `BuildDragContext.tsx` for the full rationale of the shared-controller design.
 */
import { createContext, useContext } from 'react'
import type { Race } from '../../engine/types'
import type { PlacedItemKind } from './buildComposition'
import type { ModuleType } from './moduleMarkerIcons'

/** What a drag carries: the kind to place, an optional per-kind id (`unitDefId` for `kind:
 *  'unit'`, `buildingDefId` for `kind: 'building'`, `moduleDefId` for `kind: 'module'` — `kind:
 *  'base'`/`'worker'`/`'transport'` carry none, matching `PlacedItem`'s own per-kind optional
 *  fields), plus purely presentational hints for the floating ghost (a text label and the faction
 *  color swatch). */
export interface BuildDragPayload {
  kind: PlacedItemKind
  unitDefId?: string
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
  /** `kind: 'technology'` only (Iteration 6, doc 10 §4) — the `techName` the offering `legal`
   *  `PurchaseTechnology` named, carried through the drag so the release can compose the right cart
   *  item (`buildStore.addItem`'s trailing param). */
  technologyId?: string
  /** `kind: 'technology'` only (post-iteration-6) — the EXACT `CardId` of the copy dragged, when
   *  the source knows one. The Inventory's Technology page always does (it reads real `CardId`s off
   *  `LocalPlayerState.technologyDeck`); the offer-driven `TechnologyPage` never does (`legal`
   *  hands it a bare `techName`). Carried so the cart can price a staged technology by its own
   *  printed cost when no offer is open to price it — see `buildCost.ts`'s `technologyCost`. */
  technologyCardId?: number
  label: string
  color: string
  /**
   * [Iteration 4, item 5 — doc .../iteration4/04 §4.3, "Decided"] Which of the two gestures this
   * controller is running. One provider, one set of window listeners, two release rules:
   *  - `'toStaging'` — a building-modal tile dragged into the staging (the original
   *    gesture): renders the floating DOM ghost, hit-tests the parking rect on release.
   *  - `'toMap'` — a parked unit dragged onto the board (Iteration 4): renders NO DOM ghost —
   *    the real 3D model in `scene/map/BuildPlacementLayer.tsx` IS the ghost — tracks the ground
   *    position on every move, and hit-tests the SCENE on release.
   * A fourth drag controller was considered and rejected: this provider exists precisely so every
   * heterogeneous source (DOM tile or R3F mesh) shares one ghost and one listener set.
   */
  target: 'toStaging' | 'toMap'
}

export interface BuildDragApi {
  /** Begin a free-placement drag from a pointer-down at the given client coordinates. */
  startDrag: (payload: BuildDragPayload, clientX: number, clientY: number) => void
  /** Puts the item into the staging without a drag, for a tap or the keyboard. */
  addToStaging?: (payload: BuildDragPayload) => void
}

export const BuildDragContext = createContext<BuildDragApi | null>(null)

/** Access the drag controller. Returns a no-op-safe API when used outside a provider (defensive —
 *  in practice every source is rendered under `<BuildDragProvider>` inside `BuildOverlay`). */
export function useBuildDrag(): BuildDragApi {
  return useContext(BuildDragContext) ?? { startDrag: () => {} }
}
