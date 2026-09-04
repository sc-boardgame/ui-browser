/**
 * assetBudgets — how many pixels each family of committed art is allowed to SHIP with, and which
 * smaller variants are generated beside it.
 *
 * Imported by both halves so they can never disagree: `scripts/prep-derivatives.mjs` (which does the
 * resizing) and `hud/common/cardSrcSet.ts` (which writes the `srcset` a browser picks from). The
 * repo's standing convention is that scripts import from `src/`, never the reverse — the same one
 * `prep-assets.mjs` already follows for `planetManifest.ts` and `moduleBaseFrontCrop.ts`.
 *
 * ## The measured problem
 *
 * `public/assets` is **893 MB across 795 files**, and 722 MB of that is card scans: every card in
 * the game is committed at print resolution, ~1350 × 2100. That one file is then used at every size
 * the app has — a 68 px draw-pile sliver, a 100 px hand card, a 480 px enlarged view — so a phone
 * showing a hand of eight downloads ~14 MB and decodes ~90 MB of bitmap to draw eight thumbnails.
 *
 * ## The rule: never ship more pixels than the surface can show
 *
 * Every budget below is `max CSS px the family is ever DRAWN at × the device-pixel-ratio ceiling`.
 * That makes "no visible quality loss" an arithmetic property rather than a judgement: the image
 * still supplies at least one source pixel per physical screen pixel, everywhere it appears.
 *
 * **The maximum for a card is 480 CSS px wide**, and it is a hard clamp rather than an estimate —
 * `hud/common/cardEnlargeAnchor.ts`'s `MAX_WIDTH_PX` (480) is the largest of the five enlarge paths
 * (the others clamp at 460, 440, 420, 420). What each device can then show at that size:
 *
 * | Device | Largest card, CSS px | × DPR | Device px needed |
 * |---|---|---|---|
 * | Desktop, 2× (Retina) | 480 (the clamp) | 2 | **960** |
 * | Tablet, 2× | ~428 (height-bound at 1024×768) | 2 | 856 |
 * | Phone, 3× | ~212 (height-bound at 852×393, landscape-locked) | 3 | 636 |
 *
 * So {@link CARD_PRIMARY_WIDTH} = 1024 covers the worst case with headroom, and is a 1.74× pixel
 * reduction on the committed scans. That alone is ~300 MB — but it does nothing for the phone,
 * which still fetches a 1024-wide file to draw a 100 px thumbnail. Hence the variants.
 *
 * ## Variants: the browser picks, per surface and per device
 *
 * Each card also gets {@link CARD_VARIANT_WIDTHS} written beside it, and `<Card>` emits a `srcset`
 * plus a `sizes` equal to its OWN rendered width — which it knows exactly, because it is a prop.
 * The browser then fetches the smallest variant that still covers `width × devicePixelRatio`. A
 * 100 px hand card on a 3× phone takes the 512 (needs 300); on a 1× desktop it takes the 256. The
 * enlarged view asks for 480 px and takes the 1024. Nothing is chosen by this app, and nothing is
 * chosen by device class — the browser does it from numbers that are true by construction.
 *
 * ## Where the originals stay
 *
 * `public/assets` is never modified: it stays the pristine, print-resolution archive, and remains
 * what `scripts/prep-assets.mjs` writes and what `scripts/assetDimensions.test.ts` measures. The
 * derivatives are generated into a gitignored tree that Vite serves in their place, so nothing here
 * churns git history and the full-quality source is always one re-run away.
 */

/** Path prefixes, relative to `public/assets/`, whose contents are card scans. */
export const CARD_FAMILIES: readonly string[] = [
  'cards/combat',
  'cards/technology',
  'cards/leadership',
  'cards/event',
  'cards/back',
  'resources/cards',
]

/**
 * The widest a card is shipped at. Covers the 960 device px a 2× desktop needs for the 480 CSS px
 * enlarge clamp, with headroom; see the table in this module's header.
 */
export const CARD_PRIMARY_WIDTH = 1024

/**
 * The smaller variants generated beside every card, in ascending order.
 *
 * Two of them, chosen to bracket the app's real card surfaces rather than to be a generic ladder:
 * 256 covers everything up to ~85 CSS px at 3× (the 40 px seat card, the 68 px draw pile, the 72 px
 * in-play card), and 512 covers up to ~170 CSS px at 3× (the ~100 px hand card, the 110–230 px
 * Leadership preview). Above that the 1024 primary serves.
 */
export const CARD_VARIANT_WIDTHS: readonly number[] = [256, 512]

/** Every width a card is available at, ascending — the variants plus the primary. */
export const CARD_WIDTHS: readonly number[] = [...CARD_VARIANT_WIDTHS, CARD_PRIMARY_WIDTH]

/**
 * Non-card families whose budget differs from the default, longest edge in pixels.
 *
 * Keyed by path prefix relative to `public/assets/`, longest prefix wins. Only families with a
 * derivation worth writing down are listed; everything else takes {@link DEFAULT_ASSET_BUDGET}.
 */
export const ASSET_BUDGETS: Readonly<Record<string, number>> = {
  /**
   * The combat backdrop fills the combat viewport, so its on-screen size is the viewport's. The
   * committed backdrops are 1774 px wide — already smaller than that surface can show — so this
   * budget exists to make the resize a NO-OP for them, not to shrink them. Matches
   * `scene/lib/cappedTexture.ts`'s `TEXTURE_BUDGET.fullscreen`.
   */
  'combat/backdrops': 2048,

  /**
   * The worker pictogram: a DOM icon at `--worker-icon-size-detail` (60 px) at the largest, and a
   * flat quad at unit-marker scale in 3D. 512 covers 170 CSS px at 3×, which is triple what either
   * surface asks for. This is the single worst offender in the repo — one 6000 × 9000 PNG, 17.8 MB
   * on the wire, ~216 MB as a texture — and it drops to roughly 100 KB.
   */
  'markers/special': 512,

  /**
   * Order markers are 2048² and are used as textures only. An order marker spans ~31% of the
   * visible world height at `CAMERA_MIN_DISTANCE`, i.e. ~340 CSS px on a 1080p screen, ~680 device
   * px at 2×. 1024 covers that — and it is what the GPU already receives, because
   * `scene/lib/cappedTexture.ts` downscales anything above `TEXTURE_BUDGET.board` at load time.
   * Shipping them at 2048 is therefore pure waste with **provably zero rendering difference**.
   */
  'markers/orders': 1024,
}

/**
 * The budget for a family with no entry above: board scale. A planet's disc is wider than the
 * visible world height at maximum zoom (`PLANET_DISC_RADIUS` 3.4 world units against 2.91 units
 * visible through a 40° FOV at `CAMERA_MIN_DISTANCE` 4), so board art genuinely wants ~1024 and
 * this is a floor rather than a saving. It is the default because an un-audited family should err
 * toward too many pixels rather than a soft texture — the same discipline `TEXTURE_BUDGET`'s own
 * default follows.
 */
export const DEFAULT_ASSET_BUDGET = 1024

/** True when `relPath` (relative to `public/assets/`) is a card scan. */
export function isCardAsset(relPath: string): boolean {
  return CARD_FAMILIES.some((f) => relPath.startsWith(`${f}/`))
}

/**
 * The longest-edge budget for one asset, by path. Longest matching prefix wins, so a nested family
 * can override a broader one without the order of {@link ASSET_BUDGETS} mattering.
 *
 * A card's budget is its WIDTH rather than its longest edge — cards are portrait, and it is the
 * width that every display-size clamp in this app is expressed in.
 */
export function assetBudget(relPath: string): number {
  if (isCardAsset(relPath)) return CARD_PRIMARY_WIDTH
  let best: number | undefined
  let bestLen = -1
  for (const [prefix, budget] of Object.entries(ASSET_BUDGETS)) {
    if (relPath.startsWith(`${prefix}/`) && prefix.length > bestLen) {
      best = budget
      bestLen = prefix.length
    }
  }
  return best ?? DEFAULT_ASSET_BUDGET
}

/** The `@<w>w` suffix a variant file carries, inserted before the extension. */
export function variantFileName(fileName: string, width: number): string {
  const dot = fileName.lastIndexOf('.')
  return dot === -1
    ? `${fileName}@${width}w`
    : `${fileName.slice(0, dot)}@${width}w${fileName.slice(dot)}`
}
