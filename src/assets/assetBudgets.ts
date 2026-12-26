/**
 * assetBudgets — how many pixels each family of committed art is allowed to SHIP with, and which
 * smaller variants are generated beside it.
 *
 * Imported by both halves so they can never disagree: `scripts/prep-derivatives.mjs` (which does
 * the resizing) and `hud/common/cardSrcSet.ts` (which writes the `srcset` a browser picks from).
 * The repo's standing convention is that scripts import from `src/`, never the reverse — the
 * same one `prep-assets.mjs` already follows for `planetManifest.ts` and
 * `moduleBaseFrontCrop.ts`.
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
 * The widest a card is shipped at. Covers the 960 device px a 2× desktop needs for the 480 CSS
 * px enlarge clamp, with headroom.
 */
export const CARD_PRIMARY_WIDTH = 1024

/** The smaller variants generated beside every card, in ascending order. */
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
   * visible world height at `CAMERA_MIN_DISTANCE`, i.e. ~340 CSS px on a 1080p screen, ~680
   * device px at 2×. 1024 covers that — and it is what the GPU already receives, because
   * `scene/lib/cappedTexture.ts` downscales anything above `TEXTURE_BUDGET.board` at load time.
   */
  'markers/orders': 1024,
}

/**
 * The budget for a family with no entry above: board scale. A planet's disc is wider than the
 * visible world height at maximum zoom (`PLANET_DISC_RADIUS` 3.4 world units against 2.91 units
 * visible through a 40° FOV at `CAMERA_MIN_DISTANCE` 4), so board art genuinely wants ~1024 and
 * this is a floor rather than a saving.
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
