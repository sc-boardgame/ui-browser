/**
 * CombatModulesStrip — band 4's "Active Modules" 2D strip, rendered once per side (doc 05 §5).
 *
 * Milestone **C.4**. Filled in from the Wave-0 skeleton (which rendered `null`).
 *
 * The ask: *"Above the player hands but below the skirmishes we may show 2d representations of
 * active modules and similar."* — a **may**, and the Figma shows one small module icon per side
 * under a tiny "Active Modules" label. This is a left-aligned label plus a horizontal row of small
 * `<img>`s — no 3D, no canvas, no drag (nothing in doc 05 §5 asks for either).
 *
 * ## Icons come from `hud/build/moduleMarkerIcons.ts` (H4) — never a hand-built path
 *
 * `ModuleRef` (`combatTypes.ts`) is deliberately the `(race, ModuleType)` pair
 * `moduleMarkerFile(race, moduleType)` already keys on, never a resolved file path — the on-disk
 * filenames do NOT match the wire's `ModuleType` members one-to-one (R&D's file is `goldmodule.*`).
 * `resolveModuleIcon` below goes through the exact same three functions the build overlay's
 * Buildings/Modules page already uses for its own module tiles
 * (`BuildingModal.tsx`'s `BuildingsModulesPage`, ~line 535):
 *
 *  1. `moduleMarkerFile(race, type)` — the filename. Returns `''` for `(zerg, SUPPLY)`
 *     (`MOD-BG-020`: Zerg print no Supply module, so no marker was ever made) — this strip falls
 *     back to a text label for that case, same as the build overlay, rather than an `<img>` with no
 *     `src`.
 *  2. `moduleBaseFrontCropRect(leaderSlug, file)` — whether a hand-verified FRONT-face crop exists
 *     for this exact `(leader, file)` pair.
 *  3. `moduleMarkerFrontArt`/`moduleMarkerArt` — the processed front-face `-front.png` crop when
 *     step 2 found one, degrading to the raw two-sided scan only for a hypothetical future file
 *     added without a fresh measurement pass (never true today — every shipped file is covered).
 *
 * `moduleMarkerFile`/`moduleMarkerFrontArt`/`moduleMarkerArt`/`moduleBaseFrontCropRect` need a
 * `LeaderSlug`, not a bare `Race` (module art is genuinely per-LEADER, not shared within a race like
 * the building markers — `moduleBaseFrontCrop.ts`'s own header measures this). `ModuleRef` carries
 * only `race`, so the leader is resolved from the side's actual PLAYER, the SAME
 * `gameStore.players` lookup + `leaderSlugFromHeroArt` path `CombatHands.tsx`/`CombatHeader.tsx`
 * already use for the opponent's card-back art / display name — real identity, not a guessed
 * race-default leader, via `combatModel.ts`'s `playerIdForSide(s, side)` (doc 06 §2's spectator
 * rule, consolidated post-playtest from what used to be a two-line function this file re-authored
 * locally under the same name, generalized to both sides).
 *
 * ## Which modules?
 *
 * Whatever `CombatState.modules[side]` lists — deliberately NOT derived from `gameStore` (doc 05
 * §5): the real answer needs battle-scoping the engine hasn't been asked for from a client's point
 * of view, and guessing it here would be a client-side rulebook (hookup guide §3.1, README D4).
 *
 * ## Honest absence
 *
 * A side with no modules renders the label and *nothing else* — not a placeholder tile, not
 * "None". Band 4's own container (`CombatViewport.css`'s `.hud-combat__band--modules`, `flex: 0 0
 * auto; flex-basis: var(--combat-modules-h)`) is sized by `combatLayout.ts`'s `COMBAT_MODULES_H`
 * alone, never by this component's content, so band 4 keeps its height either way — bands 3 and 5
 * never shift regardless of how many icons render inside.
 *
 * `"and similar"` in the ask is not built here. `.hud-combat-modules` is a plain flex column (label,
 * then an optional icon row) — a second row (technologies in play, `BattleFrame.battleWideBonus`)
 * appends later without a layout change; no speculative slot is reserved.
 */
import { useMemo } from 'react'
import type { Race } from '../../engine/types'
import { moduleMarkerArt, moduleMarkerFrontArt } from '../build/buildAssets'
import { moduleBaseFrontCropRect } from '../build/moduleBaseFrontCrop'
import { MODULE_DISPLAY_NAME, moduleMarkerFile } from '../build/moduleMarkerIcons'
import type { ModuleType } from '../build/moduleMarkerIcons'
import { playerIdForSide } from '../../state/combatModel'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { leaderSlugFromHeroArt } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import type { CombatSide } from './combatTypes'
import './CombatModulesStrip.css'

/**
 * `(leaderSlug, race, type)` -> `{ file, src }`. `file === ''` is the MOD-BG-020 case (or an
 * unrecognized `ModuleType`) — the caller falls back to a text label rather than an `<img>` with an
 * empty `src`. Mirrors `BuildingModal.tsx`'s own module-tile resolution (~line 545) exactly.
 */
function resolveModuleIcon(
  leaderSlug: LeaderSlug,
  race: Race,
  type: ModuleType,
): { file: string; src: string } {
  const file = moduleMarkerFile(race, type)
  if (!file) return { file, src: '' }
  const src = moduleBaseFrontCropRect(leaderSlug, file)
    ? moduleMarkerFrontArt(leaderSlug, file)
    : moduleMarkerArt(leaderSlug, file)
  return { file, src }
}

/** The module types that act during a battle: Air Support, and Brood War's Defensive module
 *  (`MOD-BW-120`, switching two units between skirmishes when defending). */
const BATTLE_MODULE_TYPES: ReadonlySet<ModuleType> = new Set<ModuleType>([
  'AIR_SUPPORT',
  'DEFENSIVE',
])

export interface CombatModulesStripProps {
  side: CombatSide
}

export function CombatModulesStrip({ side }: CombatModulesStripProps) {
  const modules = useCombatStore((s) => s.modules[side])
  const shown = useMemo(() => modules.filter((m) => BATTLE_MODULE_TYPES.has(m.type)), [modules])
  const playerId = useCombatStore((s) => playerIdForSide(s, side))
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === playerId)?.heroArt)
  const leaderSlug = leaderSlugFromHeroArt(heroArt)

  return (
    <div className={`hud-combat-modules hud-combat-modules--${side}`}>
      <span className="hud-combat-modules__label">Active Modules</span>
      {shown.length > 0 && (
        <div className="hud-combat-modules__row">
          {shown.map((mod, i) => {
            const label = MODULE_DISPLAY_NAME[mod.type]
            const { file, src } = resolveModuleIcon(leaderSlug, mod.race, mod.type)
            return (
              <span key={`${mod.race}-${mod.type}-${i}`} className="hud-combat-modules__icon" title={label}>
                {file ? (
                  <img className="hud-combat-modules__img" src={src} alt={label} draggable={false} />
                ) : (
                  <span className="hud-combat-modules__fallback">{label}</span>
                )}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}
