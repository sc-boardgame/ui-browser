/**
 * The press on an owed-token staging tile — the one drag gesture `InstallationStaging` and
 * `ConquestPointTokenStaging` share (extracted from `InstallationStaging.tsx`,
 * sc-boardgame/ui-browser#100, when the second arrived).
 *
 * Its own module so the component files export components only (fast refresh).
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  cancelPlacementDrag,
  releasePlacementDrag,
  trackPlacementGround,
} from '../build/placementDrag'
import { beginPointerSession } from '../common/dnd/pointerSession'
import { usePlacementStore } from '../../state/placementStore'
import type { PlacementDrag } from '../../state/placementStore'
import { liveModeActive } from '../../live/liveGestures'

type OwedTokenDrag = Extract<
  PlacementDrag,
  { kind: 'installation' | 'conquestPointToken' | 'defendOrder' }
>
/** The drag minus its `origin`, which the press supplies. */
export type OwedTokenDragSpec = OwedTokenDrag extends infer D
  ? D extends unknown
    ? Omit<D, 'origin'>
    : never
  : never

export function beginOwedTokenDrag(
  spec: OwedTokenDragSpec,
  e: ReactPointerEvent<HTMLDivElement>,
): void {
  if (e.button !== 0 || !liveModeActive()) return
  // Keep the press from reaching any document-level click-away listener — the same guard every
  // staging tile's press carries.
  e.stopPropagation()
  usePlacementStore
    .getState()
    .startDrag({ ...spec, origin: { x: e.clientX, y: e.clientY } } as PlacementDrag)
  trackPlacementGround(e.clientX, e.clientY)
  beginPointerSession(e.currentTarget, e.pointerId, {
    onMove: (ev: PointerEvent) => trackPlacementGround(ev.clientX, ev.clientY),
    onUp: (ev: PointerEvent) => {
      void releasePlacementDrag(ev.clientX, ev.clientY)
    },
    // The shared preamble only — no drop resolved, nothing submitted; the tile needs no restore.
    onCancel: () => cancelPlacementDrag(),
  })
}
