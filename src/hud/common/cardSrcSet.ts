/**
 * cardSrcSet — let the browser fetch a card at the size it is about to draw it.
 *
 * ## The problem this solves
 *
 * Every card in this game is one committed file used at every size the app has: a 40 px seat card,
 * a 68 px draw-pile sliver, a ~100 px hand card, a 480 px enlarged view. Before this, all of them
 * fetched the same image, so a phone showing a hand of eight downloaded megabytes to draw eight
 * thumbnails and decoded a full-size bitmap for each. `scripts/prep-derivatives.mjs` now writes
 * `@256w` and `@512w` variants beside every card's primary; this module is the half that tells the
 * browser they exist.
 *
 * ## Why `srcset`, and why nothing here picks
 *
 * The pair below is a `srcset` of `w` descriptors plus a `sizes` equal to the element's OWN rendered
 * width — which `<Card>` and `<CardBack>` know exactly, because it is a prop they already use to
 * size the box. Given both, the browser multiplies by its own device-pixel ratio and takes the
 * smallest candidate that still covers the result. So:
 *
 * | Surface | Rendered | 1× desktop | 2× desktop | 3× phone |
 * |---|---|---|---|---|
 * | Seat card / draw pile | 40–68 px | 256 | 256 | 256 |
 * | Hand card | ~100 px | 256 | 256 | 512 |
 * | Leadership preview | 110–230 px | 256–256 | 512 | 1024 |
 * | Enlarged card | up to 480 px | 512 | 1024 | 1024 |
 *
 * **Nothing in this app makes that choice**, and that is the point: no device branch, no DPR read,
 * no breakpoint. The numbers are true by construction and the browser applies them — including for
 * cases this table does not enumerate (a 1.5× Windows laptop, a browser that also weighs the
 * network). It also re-decides on zoom and on a move between monitors, which no static choice could.
 *
 * ## Why the largest candidate is always offered
 *
 * A `srcset` is a set of options, not a downgrade: the primary is always in the list, so any device
 * that can genuinely show more pixels asks for it. That is what keeps "no visible quality loss" true
 * for the enlarged view on a desktop while a phone's hand still costs kilobytes.
 *
 * ## Degrading
 *
 * `srcSetFor` returns `undefined` for anything that is not a card asset — a placeholder face, a
 * data URI, an art override pointing outside `/assets/cards`. The caller then renders a plain `src`
 * exactly as before, so an unknown or future art path can never end up with a `srcset` naming
 * variants that were never generated.
 */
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

/**
 * The `sizes` for an image rendered at `widthPx` CSS pixels.
 *
 * An exact px value rather than a media-query list: this app always knows its own rendered width,
 * so there is nothing to approximate. A non-finite or non-positive width yields `undefined` — the
 * caller then omits both attributes and the browser falls back to `src`, which is correct rather
 * than merely safe.
 */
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
