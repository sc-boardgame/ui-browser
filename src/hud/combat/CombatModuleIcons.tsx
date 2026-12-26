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
import './CombatModuleIcons.css'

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

export interface CombatModuleIconsProps {
  side: CombatSide
}

export function CombatModuleIcons({ side }: CombatModuleIconsProps) {
  const modules = useCombatStore((s) => s.modules[side])
  const shown = useMemo(() => modules.filter((m) => BATTLE_MODULE_TYPES.has(m.type)), [modules])
  const playerId = useCombatStore((s) => playerIdForSide(s, side))
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === playerId)?.heroArt)
  const leaderSlug = leaderSlugFromHeroArt(heroArt)

  if (shown.length === 0) return null

  return (
    <div className="combat-modules">
      {shown.map((mod, i) => {
        const label = MODULE_DISPLAY_NAME[mod.type]
        const { file, src } = resolveModuleIcon(leaderSlug, mod.race, mod.type)
        return file ? (
          <img
            key={`${mod.race}-${mod.type}-${i}`}
            className="combat-modules__img"
            src={src}
            alt={label}
            title={label}
            draggable={false}
          />
        ) : (
          <span key={`${mod.race}-${mod.type}-${i}`} className="combat-modules__fallback">
            {label}
          </span>
        )
      })}
    </div>
  )
}
