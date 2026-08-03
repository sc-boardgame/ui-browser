/**
 * battlePresence — the smallest possible answer to "is a battle happening, and where," read
 * straight off the wire with none of `projectBattle`'s (iteration9 §A.1) redaction/skirmish work.
 * Mirrors `setupFrameFlow.ts`'s `setupFrameInfo` shape exactly: same `topFrame(view)` read, same
 * "narrow to one frame kind, return null otherwise" contract (`../setupFrameFlow.ts:34-41`).
 *
 * Deliberately decoupled from `A.1 projectBattle` (iteration9 doc 03 §1) — a battle marker on the
 * map needs exactly two fields off `BattleFrame` (`planet`, `areaIndex`), both public and
 * redaction-free (`../../../ui-console/src/core/model/view.ts:225-241`), so it doesn't need to wait
 * for the other 14 fields `projectBattle` maps.
 *
 * Two things this gets right that a naive version would miss:
 *  - `topFrame`, never `findFrame` — a `BattleFrame` that isn't the stack's HEAD is not the battle
 *    currently being resolved (doc 01 §A.1's `topFrame`-not-`findFrame` correction; `topFrame`
 *    returns `stack[0]`, per `view.ts:386-388`'s own doc comment).
 *  - The engine planet id is snake_case (`antiga_prime`) and must be mapped through the existing,
 *    tested `engineToUiPlanetId` (`./planetIdMap.ts:65-67`) to the ui/manifest spelling
 *    (`antigaprime`) that `scene/map/**`/`AreaMarkers`/`Planet.tsx` key everything on. A raw copy
 *    of `top.planet` compiles and passes a suite that only exercises identity-spelled planets, then
 *    silently fails to match anything for the five multi-word planets — the same trap documented
 *    for `projectBattle`'s `CombatState.planetId` (doc 01 §A.3).
 */
import { topFrame } from 'sc-console/core'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { engineToUiPlanetId } from './planetIdMap'

export interface BattlePresence {
  /** ui/manifest planet id (`engineToUiPlanetId(frame.planet)`), never the raw engine spelling. */
  uiPlanetId: string
  /** 0-based, as the wire has it — same convention `combatTypes.ts` uses. */
  areaIndex: number
}

/** `null` when there is no open frame at all, the top frame isn't a `BattleFrame`, or the
 *  `BattleFrame`'s engine planet id doesn't map to a known ui/manifest planet (degrade, don't
 *  crash — the same contract the rest of `live/projection/**` follows). */
export function battlePresence(wire: WirePlayerView): BattlePresence | null {
  const top = topFrame(wire)
  if (!top || top['@kind'] !== 'BattleFrame') return null
  const uiPlanetId = engineToUiPlanetId(top.planet)
  if (!uiPlanetId) return null
  return { uiPlanetId, areaIndex: top.areaIndex }
}
