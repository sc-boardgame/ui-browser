/**
 * Art for the Brood War board tokens that are neither bases nor installations: Tactical Mastery's
 * special conquest-point token, the Defend order's guard token, and the Protoss mind-control
 * marker. Drawn by `BoardTokenMarkers.tsx` (the first two, on their areas) and `UnitGroupTokens.tsx`
 * (the mind-control marker, beside each controlled unit); the conquest-point token is also the
 * staging tile's piece (`hud/staging/OwedTokenStaging.tsx`).
 *
 * Same shape as `installationMarkerAssets.ts`: a source table `scripts/prep-assets.mjs` copies from
 * (untouched), plus pure resolvers the renderers call.
 *
 * Which scan is which, verified by eye:
 *  - **Special conquest-point token** — `main/shared/marker/planetary/conquestpoint.jpg`: a red
 *    coin printed "1" on both faces, the same 672×280 two-coin layout as `transport.jpg`. That is
 *    the physical token Tactical Mastery places ("its area provides 1 extra conquest point"), and it
 *    is owner-neutral once placed, so ONE shared scan is right. The per-leader
 *    `marker/special/conquest.jpg` scans are NOT this token: each is that faction's conquest-TRACK
 *    marker (faction emblem on one face, "+15" on the other — the lap marker for the score track),
 *    so they are deliberately not used here.
 *  - **Guard token** — `main/shared/marker/special/guardtoken.jpg`: one hexagonal face on a black
 *    1024² field (not a packed two-face scan), shared by every faction. `GuardTokenMarker` cuts the
 *    face out with `GUARD_TOKEN_OUTLINE`, measured off this file.
 *  - **Mind-control marker** — `main/protoss/<aldaris|tassadar>/marker/special/mindcontrol.jpg`:
 *    the two Protoss leaders each print one (the same design in their own frame), two identical
 *    coin faces in the transport layout. Chosen by the CONTROLLING player's leader; a controller who
 *    is not one of those two (not a real case — Mind Control is a Protoss Dark Archon keyword) gets
 *    Tassadar's.
 *  - **Defend order token** — `main/<race>/<leader>/marker/orders/defend.jpg`: every leader prints
 *    one (a shield on one face, the faction emblem on the other), two coins side by side in the
 *    same 672×280 transport layout — so `CoinMarker` draws it. It is the Defend coin on the Defend
 *    order's staging tile (`hud/staging/DefendOrderStaging.tsx`) and its drag ghost; the order
 *    never stays on the board (`DEF-BW-020`), the guard token it places does.
 */
import { LEADER_SLUGS, RACE_BY_SLUG } from '../../../state/factions.ts'
import type { LeaderSlug } from '../../../state/factions.ts'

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

/** The mind-control marker printed by `controllerLeader` (Aldaris or Tassadar; anyone else gets
 *  Tassadar's — see this file's header). */
export function mindControlArt(controllerLeader: LeaderSlug | undefined): string {
  return MIND_CONTROL_ART[controllerLeader === 'aldaris' ? 'aldaris' : 'tassadar'].url
}

/**
 * The guard token's printed hexagon, as a polygon in the scan's own UV space (`u` left→right,
 * `v` bottom→top, both 0..1) — measured off `guardtoken.jpg` by thresholding its black field: flat
 * top and bottom edges, short vertical flanks, four bevels (the photo is slightly keystoned, so the
 * bottom bevels are steeper than the top ones). `GuardTokenMarker` builds its face from this
 * outline, so the shape's own UVs ARE these coordinates and the face shows exactly the printed
 * token, never the black corners.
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

/** The Defend order token printed for `leader` (see this file's header). */
export function defendOrderArt(leader: LeaderSlug): string {
  return defendOrderArtJob(leader).url
}

/** Every file `scripts/prep-assets.mjs` copies for this family, in a stable order. */
export function boardTokenArtJobs(): BoardTokenArtJob[] {
  return [
    CONQUEST_POINT_TOKEN_ART,
    GUARD_TOKEN_ART,
    ...Object.values(MIND_CONTROL_ART),
    ...LEADER_SLUGS.map(defendOrderArtJob),
  ]
}
