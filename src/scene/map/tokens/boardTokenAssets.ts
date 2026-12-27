/**
 * Art for the Brood War board tokens that are neither bases nor installations: Tactical
 * Mastery's special conquest-point token, the Defend order's guard token, and the Protoss
 * mind-control marker. Drawn by `BoardTokenMarkers.tsx` (the first two, on their areas) and
 * `UnitGroupTokens.tsx` (the mind-control marker, beside each controlled unit); the
 * conquest-point token is also the staging tile's piece (`hud/staging/OwedTokenStaging.tsx`).
 */
import { LEADER_SLUGS, RACE_BY_SLUG } from '../../../state/factions.ts'
import type { LeaderSlug } from '../../../state/factions.ts'
import type { ScenarioItem } from '../../../engine/types.ts'

/** One file `scripts/prep-assets.mjs` copies: `src` under `../assets/`, `url` its public path. */
export interface BoardTokenArtJob {
  src: string
  url: string
}

export const CONQUEST_POINT_TOKEN_ART: BoardTokenArtJob = {
  src: 'main/shared/marker/planetary/conquestpoint.jpg',
  url: '/assets/markers/special/conquestpoint.jpg',
}

export const GUARD_TOKEN_ART: BoardTokenArtJob = {
  src: 'main/shared/marker/special/guardtoken.jpg',
  url: '/assets/markers/special/guardtoken.jpg',
}

export const SCENARIO_ITEM_ART: Readonly<Record<ScenarioItem, BoardTokenArtJob>> = {
  URAJ_CRYSTAL: {
    src: 'main/shared/marker/special/urajcrystal.jpg',
    url: '/assets/markers/special/urajcrystal.jpg',
  },
  KHALIS_CRYSTAL: {
    src: 'main/shared/marker/special/khaliscrystal.jpg',
    url: '/assets/markers/special/khaliscrystal.jpg',
  },
  PSI_EMITTER: {
    src: 'main/shared/marker/special/psiemitter.jpg',
    url: '/assets/markers/special/psiemitter.jpg',
  },
}

/** The printed octagon of every scenario item, in the scan's UV space. */
export const SCENARIO_ITEM_OUTLINE: readonly (readonly [number, number])[] = [
  [0.3, 1],
  [0.7, 1],
  [1, 0.7],
  [1, 0.3],
  [0.7, 0],
  [0.3, 0],
  [0, 0.3],
  [0, 0.7],
]

const MIND_CONTROL_ART: Readonly<Record<'aldaris' | 'tassadar', BoardTokenArtJob>> = {
  aldaris: {
    src: 'main/protoss/aldaris/marker/special/mindcontrol.jpg',
    url: '/assets/markers/special/mindcontrol/aldaris.jpg',
  },
  tassadar: {
    src: 'main/protoss/tassadar/marker/special/mindcontrol.jpg',
    url: '/assets/markers/special/mindcontrol/tassadar.jpg',
  },
}

/** The mind-control marker printed by `controllerLeader`. */
export function mindControlArt(controllerLeader: LeaderSlug | undefined): string {
  return MIND_CONTROL_ART[controllerLeader === 'aldaris' ? 'aldaris' : 'tassadar'].url
}

/**
 * The guard token's printed hexagon, as a polygon in the scan's own UV space (`u` left→right,
 * `v` bottom→top, both 0..1) — measured off `guardtoken.jpg` by thresholding its black field:
 * flat top and bottom edges, short vertical flanks, four bevels (the photo is slightly
 * keystoned, so the bottom bevels are steeper than the top ones).
 */
export const GUARD_TOKEN_OUTLINE: readonly (readonly [number, number])[] = [
  [0.167, 1],
  [0.831, 1],
  [1, 0.922],
  [1, 0.157],
  [0.75, 0],
  [0.254, 0],
  [0, 0.157],
  [0, 0.922],
]

function defendOrderArtJob(leader: LeaderSlug): BoardTokenArtJob {
  return {
    src: `main/${RACE_BY_SLUG[leader]}/${leader}/marker/orders/defend.jpg`,
    url: `/assets/markers/orders/${leader}/defend.jpg`,
  }
}

/** The Defend order token printed for `leader`. */
export function defendOrderArt(leader: LeaderSlug): string {
  return defendOrderArtJob(leader).url
}

/** Every file `scripts/prep-assets.mjs` copies for this family, in a stable order. */
export function boardTokenArtJobs(): BoardTokenArtJob[] {
  return [
    CONQUEST_POINT_TOKEN_ART,
    GUARD_TOKEN_ART,
    ...Object.values(SCENARIO_ITEM_ART),
    ...Object.values(MIND_CONTROL_ART),
    ...LEADER_SLUGS.map(defendOrderArtJob),
  ]
}
