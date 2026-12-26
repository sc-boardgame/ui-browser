/** cardSrcSet — let the browser fetch a card at the size it is about to draw it. */
import {
  CARD_PRIMARY_WIDTH,
  CARD_WIDTHS,
  isCardAsset,
  variantFileName,
} from '../../assets/assetBudgets'

/** The public URL prefix every committed asset is served under. */
const ASSET_PREFIX = '/assets/'

/**
 * The path of `src` relative to `public/assets/`, or `null` when `src` is not an asset URL at all
 * (a data URI, an absolute external URL, a placeholder). Deliberately strict: a path this module
 * does not recognise gets no `srcset` rather than a guessed one.
 */
function assetRelPath(src: string): string | null {
  return src.startsWith(ASSET_PREFIX) ? src.slice(ASSET_PREFIX.length) : null
}

/**
 * The `srcset` for a card image, or `undefined` when `src` is not a card asset.
 *
 * The primary keeps its own filename (so a cached or hard-coded reference to it still resolves);
 * only the smaller candidates carry the `@<w>w` suffix.
 */
export function srcSetFor(src: string): string | undefined {
  const rel = assetRelPath(src)
  if (rel === null || !isCardAsset(rel)) return undefined

  const dir = src.slice(0, src.lastIndexOf('/') + 1)
  const file = src.slice(src.lastIndexOf('/') + 1)
  return CARD_WIDTHS.map((w) =>
    w === CARD_PRIMARY_WIDTH ? `${src} ${w}w` : `${dir}${variantFileName(file, w)} ${w}w`,
  ).join(', ')
}

/** The `sizes` for an image rendered at `widthPx` CSS pixels. */
export function sizesFor(widthPx: number): string | undefined {
  return Number.isFinite(widthPx) && widthPx > 0 ? `${Math.round(widthPx)}px` : undefined
}

/** Both attributes for one card `<img>`, ready to spread. Empty when `src` is not a card asset. */
export function cardImageSizing(src: string, widthPx: number): { srcSet?: string; sizes?: string } {
  const srcSet = srcSetFor(src)
  if (!srcSet) return {}
  const sizes = sizesFor(widthPx)
  return sizes ? { srcSet, sizes } : { srcSet }
}
