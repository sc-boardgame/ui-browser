/**
 * The battle window's fixed measures. `CombatViewport` writes the heights onto its root as custom
 * properties. Everything here is DOM; the 3D slot geometry is in `combatSceneLayout.ts`.
 *
 * Top to bottom: header, the units still to be placed, the open field, the skirmish board, and the
 * hands with the action bar between them. The canvas spans the whole window behind all of them.
 */
import type { ModalPlacement } from '../common/Modal'

export const COMBAT_HEADER_PX = 56
/** Fixed, with its own horizontal scroll: a side with many units left must not push the field away. */
export const COMBAT_STAGING_VH = 21
/** At least this tall; the action bar between the hands may need more. */
export const COMBAT_HANDS_H = '15vh'

export const COMBAT_BACKDROP = '#c6bab0'
export const COMBAT_GROUND = '#a2786a'
export const COMBAT_SKY = '#6e6157'

/** Full screen. `dvh` so a phone browser's own bars are not counted. */
export const COMBAT_PLACEMENT: ModalPlacement = {
  top: '0',
  left: '0',
  right: '0',
  bottom: '0',
  width: '100vw',
  height: '100dvh',
}

export function combatBandVars(): Record<string, string> {
  return {
    '--combat-header-h': `calc(var(--safe-top) + ${COMBAT_HEADER_PX}px)`,
    '--combat-staging-h': `${COMBAT_STAGING_VH}vh`,
    '--combat-hands-h': COMBAT_HANDS_H,
    '--combat-backdrop': COMBAT_BACKDROP,
  }
}

/** "Tarsonis, area 1". Areas count from 1 for people and from 0 on the wire. */
export function combatTitle(planetName: string | null, areaIndex: number): string {
  const name = planetName?.trim()
  return name ? `${name}, area ${areaIndex + 1}` : `area ${areaIndex + 1}`
}
