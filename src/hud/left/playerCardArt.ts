/**
 * Art for `PlayerCard.tsx` — the asset paths the card draws, and the measured crop rects
 * `scripts/prep-assets.mjs` produces three of them from.
 */
// Explicit `.ts` extensions (allowed via `allowImportingTsExtensions` in tsconfig) so this
// module resolves BOTH under Vite/vitest AND when `scripts/prep-assets.mjs` imports it directly
// via plain `node` — which needs a real, resolvable specifier, with no bundler in the loop.
import { RESOURCE_COST_MARKERS_ART, factionWorkerIconArt } from '../build/buildAssets.ts'
import { leaderSlugFromHeroArt } from '../../state/factions.ts'
import {
  ORDER_MARKER_BACK_SOURCE_KIND,
  ORDER_MARKER_LEADERS,
  orderMarkerArt,
  orderMarkerLeaderSlug,
} from '../../scene/map/tokens/orderMarkerAssets.ts'
import type { OrderMarkerLeader } from '../../scene/map/tokens/orderMarkerAssets'
import type { ResourceType } from '../../engine/types'

// --- runtime paths ------------------------------------------------------------------------------

/** The blank conquest-point token the card prints its live conquest count over (top middle).
 *  Alpha-keyed; one shared file, no per-leader variant. */
export const CONQUEST_POINT_ART = '/assets/markers/playercard/conquestpoint.png'

/** The first player token. */
export const FIRST_PLAYER_ART = '/assets/markers/playercard/firstplayer.png'

/** The event-deck card back, behind the "event cards held" count. A full-bleed printed card, not a
 *  marker on a field — so it is copied whole, with no keying to do. */
export const EVENT_CARD_BACK_ART = '/assets/cards/event/back.jpg'

/** `PlayerSummary.heroArt` -> that leader's worker marker, behind the available/unavailable worker
 *  counts — the player's own race and colour, the same processed icon the build modal shows
 *  (`factionWorkerIconArt`). Never throws: an absent/unrecognized `heroArt` degrades to the
 *  default leader. */
export function workerIconArtFromHeroArt(heroArt: string | undefined): string {
  return factionWorkerIconArt(leaderSlugFromHeroArt(heroArt))
}

/** The crystal / gas discs, alpha-keyed out of the shared cost-marker strip. */
export const RESOURCE_ICON_ART: Readonly<Record<ResourceType, string>> = {
  crystal: '/assets/markers/playercard/crystal.png',
  gas: '/assets/markers/playercard/gas.png',
}

/** `leader` -> that leader's face-down order-token cap, alpha-keyed. */
export function orderTokenBackArt(leader: OrderMarkerLeader): string {
  return `/assets/markers/playercard/orders/${leader}.png`
}

/** `PlayerSummary.heroArt` -> that leader's face-down order-token art. Never throws:
 *  `orderMarkerLeaderSlug` already degrades an absent/unrecognized `heroArt` to the default
 *  leader, so this always resolves to a real file. */
export function orderTokenBackArtFromHeroArt(heroArt: string | undefined): string {
  return orderTokenBackArt(orderMarkerLeaderSlug(heroArt))
}

// --- crop rects (build-time only) ----------------------------------------------------------------

/** One sub-rectangle of a packed source image, in that image's own PIXELS, plus the source's full
 *  dimensions so the crop can be validated against the real file before it is applied. */
export interface SpriteRect {
  sourceArt: string
  sourceWidth: number
  sourceHeight: number
  x: number
  y: number
  width: number
  height: number
  /** The crop is printed upside down in its source and must be turned 180° to read upright. */
  rotate180?: boolean
}

/** The crystal and gas discs inside the shared `resourcemarkers.jpg` cost strip (672×280). */
export const RESOURCE_DISC_CROP: Readonly<Record<ResourceType, SpriteRect>> = {
  crystal: {
    sourceArt: RESOURCE_COST_MARKERS_ART,
    sourceWidth: 672,
    sourceHeight: 280,
    x: 37,
    y: 18,
    width: 250,
    height: 250,
    // The strip prints the crystal disc upside down (its crystal cluster hangs from the top edge).
    rotate180: true,
  },
  gas: {
    sourceArt: RESOURCE_COST_MARKERS_ART,
    sourceWidth: 672,
    sourceHeight: 280,
    x: 303,
    y: 15,
    width: 253,
    height: 253,
  },
}

/**
 * The face-down cap of a leader's order token, inside that leader's own packed
 * `orders/<leader>/build.jpg` (2048×2048): a top hexagon carrying the order-type ICON stacked
 * over a bottom hexagon carrying the generic, leader-COLOURED back.
 */
export const ORDER_TOKEN_BACK_CROP: Omit<SpriteRect, 'sourceArt'> = {
  sourceWidth: 2048,
  sourceHeight: 2048,
  x: 425,
  y: 1075,
  width: 1129,
  height: 963,
}

/** `leader` -> the `SpriteRect` `prep-assets.mjs` crops that leader's order-token back from. */
export function orderTokenBackCrop(leader: OrderMarkerLeader): SpriteRect {
  return {
    ...ORDER_TOKEN_BACK_CROP,
    sourceArt: orderMarkerArt(leader, ORDER_MARKER_BACK_SOURCE_KIND),
  }
}

/** The conquest-point token's source. A whole file, keyed but not cropped — the printed token fills
 *  its own square canvas, so there is no sub-rectangle to measure. */
export const CONQUEST_POINT_SOURCE_ART = '/assets/markers/planetary/conquestpoint-empty.png'

/** Source file `scripts/prep-assets.mjs` copies for the blank conquest-point token (the raw scan
 *  `CONQUEST_POINT_SOURCE_ART` above is copied to, before keying). */
export const CONQUEST_POINT_SOURCE_FILE = 'main/shared/marker/planetary/conquestpoint-empty.png'

/** The scan of the first player token, with both faces side by side, and where the left one is. */
export const FIRST_PLAYER_SOURCE_FILE = 'main/shared/marker/game/firstplayertoken.png'
export const FIRST_PLAYER_COIN = { centerX: 162, centerY: 143, radius: 124 } as const

/** Source file `scripts/prep-assets.mjs` copies for the event-deck card back. The source ships
 *  three (`Events back 1|2|3.jpg`, one per event-deck STAGE); the card shows a stage-less count, so
 *  exactly one is copied. */
export const EVENT_CARD_BACK_SOURCE_FILE = 'main/shared/cards/event/Backs/Events back 1.jpg'

/** Every (sourceArt, publicPath) pair `prep-assets.mjs` produces for this card, in one list, so the
 *  script iterates data rather than repeating the recipe per family — and so
 *  `playerCardArt.test.ts` can assert every produced file exists without restating the set. */
export function playerCardIconJobs(): {
  crop: SpriteRect | null
  sourceArt: string
  publicPath: string
}[] {
  return [
    { crop: null, sourceArt: CONQUEST_POINT_SOURCE_ART, publicPath: CONQUEST_POINT_ART },
    {
      crop: RESOURCE_DISC_CROP.crystal,
      sourceArt: RESOURCE_DISC_CROP.crystal.sourceArt,
      publicPath: RESOURCE_ICON_ART.crystal,
    },
    {
      crop: RESOURCE_DISC_CROP.gas,
      sourceArt: RESOURCE_DISC_CROP.gas.sourceArt,
      publicPath: RESOURCE_ICON_ART.gas,
    },
    ...ORDER_MARKER_LEADERS.map((leader) => {
      const crop = orderTokenBackCrop(leader)
      return { crop, sourceArt: crop.sourceArt, publicPath: orderTokenBackArt(leader) }
    }),
  ]
}
