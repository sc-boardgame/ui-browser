/**
 * [Iteration 16] Art for `PlayerCard.tsx` — the asset paths the card draws, and the measured crop
 * rects `scripts/prep-assets.mjs` produces three of them from.
 *
 * ## Everything here is a whole, alpha-keyed PNG
 *
 * The card draws four kinds of marker art whose printed source is a flat scan on a BLACK field: the
 * conquest-point token, the crystal and gas discs, the face-down order token, and the worker blob.
 * The first cut rendered them by CSS-cropping the raw scans in place (`background-position`
 * sprites), which put four black rectangles on a translucent panel — reported by the maintainer
 * as *"the conquest point, order, mineral and gas assets have black backgrounds — remove those."*
 *
 * They are now OFFLINE-PROCESSED into their own alpha-keyed PNGs, the same recipe every other
 * marker family in this repo already uses (`processWorkerIcon` / `processTransportIcon` /
 * `processBuildingFrontIcon`): extract the measured rect, key the black field to alpha, resize to
 * fit, write PNG. That is strictly better than the sprite approach for reasons beyond the
 * background — the component gets a plain `<img>` instead of three coupled background properties,
 * the browser caches one small icon instead of decoding a 2048×2048 scan per card, and the card
 * stops carrying arithmetic that has to agree with a source image's dimensions.
 *
 * ## The crop rects
 *
 * `CROP` below is consumed by `prep-assets.mjs` ONLY — never at runtime. Same shape and same
 * discipline as `moduleBaseFrontCrop.ts` and `firstBuildingCrop.ts`: hand-measured against the real
 * decoded pixels, with each crop rendered and eyeballed before being written down, because this
 * repo has been burned three times by a generalized detector producing a silently wrong crop rather
 * than a loud failure.
 */
// Explicit `.ts` extensions (allowed via `allowImportingTsExtensions` in tsconfig) so this module
// resolves BOTH under Vite/vitest AND when `scripts/prep-assets.mjs` imports it directly via plain
// `node` — which needs a real, resolvable specifier, with no bundler in the loop. Same convention
// `buildAssets.ts`, `cardBackArt.ts` and `firstBuildingCrop.ts` already follow, and for the same
// reason: this module owns the crop table that script applies.
import { RESOURCE_COST_MARKERS_ART } from '../build/buildAssets.ts'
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

/** The event-deck card back, behind the "event cards held" count. A full-bleed printed card, not a
 *  marker on a field — so it is copied whole, with no keying to do. */
export const EVENT_CARD_BACK_ART = '/assets/cards/event/back.jpg'

/** The worker marker, behind the available/unavailable worker counts. Alpha-keyed. */
export const WORKER_ICON_ART = '/assets/markers/playercard/worker.png'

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
}

/**
 * The crystal and gas discs inside the shared `resourcemarkers.jpg` cost strip (672×280).
 *
 * Measured, not guessed: a luminance threshold (`sum(rgb) > 200`) over the decoded image gives two
 * disjoint column runs — 37–286 and 303–555 — against a single row run, and each run's width equals
 * its height to within a pixel, which is the check that says these really are the two round tokens
 * and not a mis-split.
 */
export const RESOURCE_DISC_CROP: Readonly<Record<ResourceType, SpriteRect>> = {
  crystal: {
    sourceArt: RESOURCE_COST_MARKERS_ART,
    sourceWidth: 672,
    sourceHeight: 280,
    x: 37,
    y: 18,
    width: 250,
    height: 250,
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
 * The worker marker's actual artwork inside the shared `markers/special/worker.png` scan.
 *
 * The file is a 6000×9000 canvas whose pictogram occupies only the middle of it — measured by the
 * alpha channel's own non-transparent bounding box: x ∈ [867, 5133], y ∈ [2513, 6633], i.e. 71% of
 * the canvas' width and 46% of its height. Drawn whole at this card's icon size, the visible worker
 * would shrink to roughly a third of the box and read as "no worker icon" — the live defect
 * `hud/bottom/ResourceSummary.css` was already fixed for, by hand-written CSS. Here it is a crop.
 */
export const WORKER_ICON_CROP: SpriteRect = {
  sourceArt: '/assets/markers/special/worker.png',
  sourceWidth: 6000,
  sourceHeight: 9000,
  x: 867,
  y: 2513,
  width: 4266,
  height: 4120,
}

/**
 * The face-down cap of a leader's order token, inside that leader's own packed
 * `orders/<leader>/build.jpg` (2048×2048): a top hexagon carrying the order-type ICON stacked over a
 * bottom hexagon carrying the generic, leader-COLOURED back. The card wants the back — it is
 * counting unplaced order tokens, and an order's type is secret (`PLAN-BG-030`), so showing a type
 * icon here would be a rule leak, not just a wrong picture.
 *
 * This is the same file and the same cap `scene/map/tokens/orderMarkerAssets.ts` already resolves
 * for a face-down marker on the map (`ORDER_MARKER_BACK_SOURCE_KIND` = `'build'`, plus a mesh
 * rotation); the 3D path gets the cap through `hexagon.obj`'s UVs, this 2D path through the rect
 * below, and `playerCardArt.test.ts` pins the two to the same source file so they cannot drift onto
 * different art.
 *
 * Measured over all six leaders' `build.jpg` (threshold `sum(rgb) > 90`, bottom half only): the back
 * hexagon's column run is 425–1553 for five of the six and 413–1574 for `tassadar`, and its row run
 * ends at 2037–2047. The SHARED rect below uses the common 425..1553 — on `tassadar` that clips ~12px
 * (≈1%) off each side of a hexagon whose own art is inset well inside that, verified by rendering
 * the crop. `y` starts at 1075 rather than at the geometric seam (~1030): the rows just under the
 * seam carry a sliver of the TOP hexagon's coloured border, which reads as a stray bar across the
 * icon's top edge at HUD size.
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
  return { ...ORDER_TOKEN_BACK_CROP, sourceArt: orderMarkerArt(leader, ORDER_MARKER_BACK_SOURCE_KIND) }
}

/** The conquest-point token's source. A whole file, keyed but not cropped — the printed token fills
 *  its own square canvas, so there is no sub-rectangle to measure. */
export const CONQUEST_POINT_SOURCE_ART = '/assets/markers/planetary/conquestpoint-empty.png'

/** Source file `scripts/prep-assets.mjs` copies for the blank conquest-point token (the raw scan
 *  `CONQUEST_POINT_SOURCE_ART` above is copied to, before keying). */
export const CONQUEST_POINT_SOURCE_FILE = 'main/shared/marker/planetary/conquestpoint-empty.png'

/** Source file `scripts/prep-assets.mjs` copies for the event-deck card back. The source ships
 *  three (`Events back 1|2|3.jpg`, one per event-deck STAGE); the card shows a stage-less count, so
 *  exactly one is copied. */
export const EVENT_CARD_BACK_SOURCE_FILE = 'main/shared/cards/event/Backs/Events back 1.jpg'

/** Every (sourceArt, publicPath) pair `prep-assets.mjs` produces for this card, in one list, so the
 *  script iterates data rather than repeating the recipe per family — and so
 *  `playerCardArt.test.ts` can assert every produced file exists without restating the set. */
export function playerCardIconJobs(): { crop: SpriteRect | null; sourceArt: string; publicPath: string }[] {
  return [
    { crop: null, sourceArt: CONQUEST_POINT_SOURCE_ART, publicPath: CONQUEST_POINT_ART },
    { crop: WORKER_ICON_CROP, sourceArt: WORKER_ICON_CROP.sourceArt, publicPath: WORKER_ICON_ART },
    {
      crop: RESOURCE_DISC_CROP.crystal,
      sourceArt: RESOURCE_DISC_CROP.crystal.sourceArt,
      publicPath: RESOURCE_ICON_ART.crystal,
    },
    { crop: RESOURCE_DISC_CROP.gas, sourceArt: RESOURCE_DISC_CROP.gas.sourceArt, publicPath: RESOURCE_ICON_ART.gas },
    ...ORDER_MARKER_LEADERS.map((leader) => {
      const crop = orderTokenBackCrop(leader)
      return { crop, sourceArt: crop.sourceArt, publicPath: orderTokenBackArt(leader) }
    }),
  ]
}
