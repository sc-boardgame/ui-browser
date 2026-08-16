/**
 * [Iteration 16, player cards] Pure art resolution for `PlayerCard.tsx` — the asset paths the card
 * draws, plus the three SPRITE RECTS it has to crop out of packed source scans.
 *
 * Two families live here, and the split matters:
 *
 *  - **Whole files** (`CONQUEST_POINT_ART`, `EVENT_CARD_BACK_ART`, and the per-leader card back /
 *    building / module / worker art re-resolved through the existing helpers): a plain `<img src>`.
 *    The two new constants are copied by `scripts/prep-assets.mjs` in the same commit that added
 *    them, and `playerCardArt.test.ts` asserts the source/public pair against the same constants
 *    that script imports, so the copy step and the runtime resolver can never drift.
 *
 *  - **Sprite rects** (`RESOURCE_MARKER_RECT`, `ORDER_TOKEN_BACK_RECT`): three of the card's icons
 *    do not exist as their own files at all. They are sub-rectangles of packed scans this repo
 *    already ships — the crystal and gas discs sit side by side in `resourcemarkers.jpg`, and the
 *    face-down order token is the BOTTOM cap of every per-leader `orders/<leader>/build.jpg`
 *    (`scene/map/tokens/orderMarkerAssets.ts`'s `ORDER_MARKER_BACK_SOURCE_KIND` — the same "the back
 *    is packed into every kind's file" fact the 3D order markers already rely on). Rather than add a
 *    fourth offline crop pass (`buildArtCrop.mjs`) for three small HUD icons, the card crops them in
 *    CSS via `spriteStyle` below.
 *
 * **The rects were MEASURED, not eyeballed** — the same discipline `moduleBaseFrontCrop.ts` and
 * `BUILDING_FRONT_OVERRIDE` follow, and for the same reason (this codebase has been burned three
 * times by a guessed generalized threshold producing a silently wrong crop rather than a loud
 * failure). Each rect's own doc comment records the measurement it came from.
 */
import { RESOURCE_COST_MARKERS_ART } from '../build/buildAssets'
import { orderMarkerArt, orderMarkerLeaderSlug, ORDER_MARKER_BACK_SOURCE_KIND } from '../../scene/map/tokens/orderMarkerAssets'
import type { ResourceType } from '../../engine/types'

// --- whole-file assets (copied by scripts/prep-assets.mjs) -----------------------------------

/** Source file `scripts/prep-assets.mjs` copies for the blank conquest-point token. */
export const CONQUEST_POINT_SOURCE_FILE = 'main/shared/marker/planetary/conquestpoint-empty.png'

/** The blank conquest-point token the card draws its live conquest count over (top middle). One
 *  shared file, no per-leader/per-race variant — so a constant, not a resolver, exactly like
 *  `RESOURCE_COST_MARKERS_ART`. */
export const CONQUEST_POINT_ART = '/assets/markers/planetary/conquestpoint-empty.png'

/** Source file `scripts/prep-assets.mjs` copies for the event-deck card back. The source ships
 *  three (`Events back 1|2|3.jpg`, one per event-deck STAGE); the card shows a stage-less per-round
 *  count, so exactly one is copied. */
export const EVENT_CARD_BACK_SOURCE_FILE = 'main/shared/cards/event/Backs/Events back 1.jpg'

/** The event-deck card back the card draws its "event cards drawn this round" count over. */
export const EVENT_CARD_BACK_ART = '/assets/cards/event/back.jpg'

// --- sprite rects ------------------------------------------------------------------------------

/** One sub-rectangle of a packed source image, in that image's own PIXELS. `imageWidth`/
 *  `imageHeight` are the FULL source dimensions — `spriteStyle` needs both the part and the whole
 *  to express the crop as a CSS `background-size`/`background-position` pair. */
export interface SpriteRect {
  imageUrl: string
  imageWidth: number
  imageHeight: number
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
 * and not a mis-split. Both crops were rendered and eyeballed after measuring.
 */
export const RESOURCE_MARKER_RECT: Readonly<Record<ResourceType, SpriteRect>> = {
  crystal: {
    imageUrl: RESOURCE_COST_MARKERS_ART,
    imageWidth: 672,
    imageHeight: 280,
    x: 37,
    y: 18,
    width: 250,
    height: 250,
  },
  gas: {
    imageUrl: RESOURCE_COST_MARKERS_ART,
    imageWidth: 672,
    imageHeight: 280,
    x: 303,
    y: 15,
    width: 253,
    height: 253,
  },
}

/**
 * The worker marker's actual artwork inside the shared `markers/special/worker.png` scan.
 *
 * The file is a 6000×9000 canvas whose pictogram occupies only the middle of it — measured here by
 * the alpha channel's own non-transparent bounding box: x ∈ [867, 5133], y ∈ [2513, 6633], i.e. 71%
 * of the canvas' width and 46% of its height. Drawn whole (an `<img>` with `object-fit: contain`)
 * at this card's icon size, the visible worker would shrink to roughly a third of the box and read
 * as "no worker icon" — the exact live defect `hud/bottom/ResourceSummary.css`'s
 * `.resource-summary__workers-icon` was already fixed for, by the same background-crop technique.
 * This rect is that same measurement, expressed once as data instead of twice as hand-written CSS.
 */
export const WORKER_ICON_RECT: SpriteRect = {
  imageUrl: '/assets/markers/special/worker.png',
  imageWidth: 6000,
  imageHeight: 9000,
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
 * rotation); the 3D path gets the cap through `hexagon.obj`'s UVs, this 2D path gets it through the
 * rect below, and `playerCardArt.test.ts` pins the two to the same source file so they cannot drift
 * onto different art.
 *
 * Measured over all six leaders' `build.jpg` (threshold `sum(rgb) > 90`, bottom half only): the back
 * hexagon's column run is 425–1553 for five of the six and 413–1574 for `tassadar`, and its row run
 * ends at 2037–2047. The SHARED rect below uses the common 425..1553 — on `tassadar` that clips ~12px
 * (≈1%) off each side of a hexagon whose own art is inset well inside that, verified by rendering
 * the crop. `y` starts at 1075 rather than at the geometric seam (~1030): the rows just under the
 * seam carry a sliver of the TOP hexagon's coloured border, which reads as a stray bar across the
 * icon's top edge at HUD size.
 */
export const ORDER_TOKEN_BACK_RECT: Omit<SpriteRect, 'imageUrl'> = {
  imageWidth: 2048,
  imageHeight: 2048,
  x: 425,
  y: 1075,
  width: 1129,
  height: 963,
}

/** `PlayerSummary.heroArt` -> the `SpriteRect` for that leader's face-down order-token cap. Never
 *  throws: `orderMarkerLeaderSlug` already degrades an absent/unrecognized `heroArt` to the default
 *  leader, so this always resolves to a real file. */
export function orderTokenBackRect(heroArt: string | undefined): SpriteRect {
  const leader = orderMarkerLeaderSlug(heroArt)
  return { ...ORDER_TOKEN_BACK_RECT, imageUrl: orderMarkerArt(leader, ORDER_MARKER_BACK_SOURCE_KIND) }
}

/** A `SpriteRect`'s own width/height ratio — what a consumer sets as the crop box's
 *  `aspect-ratio`, so the rect is shown undistorted whatever size the box ends up. */
export function spriteAspect(rect: Pick<SpriteRect, 'width' | 'height'>): number {
  return rect.width / rect.height
}

/** The three CSS declarations that show exactly `rect` inside the element this is spread onto,
 *  scaled to fill it.
 *
 *  The `background-position` percentages are the standard (and famously unobvious) CSS sprite
 *  formula: a percentage position aligns the SAME percentage point of the image with that point of
 *  the box, so the offset denominator is `imageWidth - width`, not `imageWidth`. A rect that spans
 *  the whole axis (`imageWidth === width`) makes that denominator 0 — guarded to `0%`, which is the
 *  correct answer there (there is nothing to slide). */
export function spriteStyle(rect: SpriteRect): {
  backgroundImage: string
  backgroundSize: string
  backgroundPosition: string
  backgroundRepeat: string
} {
  const slackX = rect.imageWidth - rect.width
  const slackY = rect.imageHeight - rect.height
  return {
    backgroundImage: `url(${rect.imageUrl})`,
    backgroundSize: `${pct(rect.imageWidth / rect.width)} ${pct(rect.imageHeight / rect.height)}`,
    backgroundPosition: `${pct(slackX === 0 ? 0 : rect.x / slackX)} ${pct(slackY === 0 ? 0 : rect.y / slackY)}`,
    backgroundRepeat: 'no-repeat',
  }
}

/** A ratio as a CSS percentage, rounded to 4 decimals — far finer than a device pixel at any size
 *  this card renders at, and it keeps binary-float noise (`280/250*100` = `112.00000000000001`) out
 *  of the DOM and out of this module's own test expectations. */
function pct(ratio: number): string {
  return `${Math.round(ratio * 1_000_000) / 10_000}%`
}
