/**
 * `unitModelFor(unitDefId, race)` — the one helper that resolves a WIRE-CONTRACT unit id (the
 * raw, race-prefixed catalog id in live mode, e.g. `terran_marine`; a mock fixture's bare id in
 * mock mode) to its model url + size multiplier, by stripping to the bare model-registry id
 * (`wireUnitTypeToDefId`) at the point of lookup before calling `unitModelUrl`/`unitModelScale`.
 *
 * THREE call sites resolve a model straight from a cart/placement WIRE id and must go through
 * this helper: `hud/build/buildModels.tsx`'s `ModelView` (build-cart tile + in-modal preview),
 * `scene/map/BuildPlacementLayer.tsx` (the in-flight parking→map drag ghost — see its own header
 * for the bug this fixed: the drag ghost always showed the race's default unit because the raw
 * wire id never matched `UNIT_MODEL_DEFS`), and `scene/map/tokens/PendingUnitTokens.tsx` (the
 * just-dropped provisional model — same bug, one step later in the same gesture). If you are
 * adding a FOURTH such call site, reach for `unitModelFor` rather than open-coding
 * `wireUnitTypeToDefId(...)` again.
 *
 * Every OTHER consumer of `unitModelUrl`/`unitModelScale` (`DragLayer.tsx`, `UnitGroupTokens.tsx`,
 * `DebugUnitTokens.tsx`) reads a `UnitGroup.unitDefId` (or a debug-picked id) that is ALREADY bare
 * by the time it reaches the scene layer — `projectView.ts` strips it once, at projection time,
 * for every on-board unit group. Those call sites correctly call `unitModelUrl`/`unitModelScale`
 * directly and should NOT be routed through this helper: doing so would be harmless today (the
 * strip is idempotent) but would blur the "already bare past this point" invariant the projection
 * layer establishes for on-board units.
 *
 * Deliberately its OWN file, not folded into `unitModels.ts` — that module's header explicitly
 * keeps it decoupled from any `live/projection` import (it stays importable from a pure-registry
 * context with no wire-id concerns at all). This thin wrapper is where the `scene → live` edge
 * (an allowed direction; see `unitTypeDefId.ts`'s header and `buildModels.tsx`'s pre-existing
 * import) actually lives, and it lives in `scene/map/tokens/` — where all three call sites above
 * already reach for `unitModelUrl`/`unitModelScale` — so none of them gains a new import edge.
 */
import type { Race } from '../../../engine/types'
import { wireUnitTypeToDefId } from '../../../live/projection/unitTypeDefId'
import { unitModelScale, unitModelUrl } from './unitModels'

export function unitModelFor(unitDefId: string | undefined, race: Race): { url: string; scale: number } {
  const defId = unitDefId ? wireUnitTypeToDefId(unitDefId) : undefined
  return { url: unitModelUrl(defId, race), scale: unitModelScale(defId) }
}
