/**
 * combatCardPreviewLayout — where the prominent card display's rect goes (doc 09 / doc 10 §2.4,
 * item 4). Pure, DOM-free: `(side, viewportWidth, viewportHeight) => EnlargedRect`. Milestone
 * **G.5** — filled in from the Wave-0 skeleton. Owns this file and `combatCardPreviewLayout.test.ts`
 * beside it.
 *
 * Pinned **below the staging band and hard to that side's outer edge** — the ask's *"either left or
 * right below the staging areas"*. Derives the band's top from `combatLayout.ts`'s `COMBAT_HEADER_H`
 * + `COMBAT_STAGING_H` **by reading those exports**, never by re-declaring a number, exactly as
 * `cardEnlargeAnchor.ts` derives its own band from `buildLayout.mapDropBandPx`. It reads no band
 * height it would need to change (H7 — `combatLayout.ts`'s existing exports are read-only here).
 *
 * ⚠ Unlike `buildLayout.ts`'s `bottomBarHeightPx` (which hand-mirrors `index.css`'s `--bottom-h`
 * clamp as a literal, "keep the two in sync by hand"), this file resolves `COMBAT_HEADER_H` /
 * `COMBAT_STAGING_H`'s actual CSS-length STRINGS at runtime (`resolveLengthPx`), so a future retune
 * of either constant's value propagates here automatically with nothing to keep in sync by hand —
 * the stronger form of "reading those exports" the milestone brief asks for. Only the two units
 * those two exports ever use (`px`, `vh`) and one level of `clamp(...)` nesting are supported; any
 * other shape throws immediately rather than silently resolving to a wrong number.
 *
 * `EnlargedRect` is reused from `hud/common/cardEnlargeAnchor.ts` — the same shape
 * `CardEnlargedOverlay`'s additive `rect?` prop (G.5) consumes, so there is exactly one rect shape
 * in the codebase, not a second one invented for combat.
 */
import { COMBAT_HEADER_H, COMBAT_STAGING_H } from './combatLayout'
import { CARD_ASPECT } from '../common/cardGeometry'
import type { EnlargedRect } from '../common/cardEnlargeAnchor'
import type { CombatSide } from './combatTypes'

/** Clearance from the staging band's own bottom edge, and from the side's outer screen edge, px. */
const PREVIEW_MARGIN_PX = 12

/** Never shrink below this — under it the card stops being "prominent" at all. Same floor
 *  `cardEnlargeAnchor.ts`'s `stagingBelowEnlargedRect` uses for the same reason. */
const PREVIEW_MIN_WIDTH_PX = 200

/** Nor grow past this — the preview is a supplement to the battlefield, not a full-screen takeover. */
const PREVIEW_MAX_WIDTH_PX = 420

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Resolves one CSS length to px at a given viewport height. Supports exactly the shapes
 * `combatLayout.ts`'s band-height exports use: a bare `Npx`, a bare `Nvh`, or one level of
 * `clamp(min, preferred, max)` nesting those two units — e.g. `COMBAT_HEADER_H`'s
 * `'clamp(44px, 7vh, 64px)'`. Anything else throws, so a future band-height shape this file wasn't
 * updated for fails loudly instead of silently resolving to `0`.
 */
function resolveLengthPx(value: string, viewportHeightPx: number): number {
  const trimmed = value.trim()
  const clampMatch = /^clamp\((.+)\)$/.exec(trimmed)
  if (clampMatch) {
    const [min, preferred, max] = clampMatch[1].split(',').map((part) => resolveLengthPx(part, viewportHeightPx))
    return clamp(preferred, min, max)
  }
  if (trimmed.endsWith('px')) return Number.parseFloat(trimmed)
  if (trimmed.endsWith('vh')) return (Number.parseFloat(trimmed) / 100) * viewportHeightPx
  throw new Error(`combatCardPreviewLayout: unsupported CSS length "${value}"`)
}

/** The staging band's own resolved bottom edge (= band 3's top) at a given viewport height —
 *  `COMBAT_HEADER_H` + `COMBAT_STAGING_H`, resolved from the real exports. Exported so a test can
 *  assert "never overlaps the staging band" against the same live derivation, never a literal. */
export function combatPreviewBandBottomPx(viewportHeightPx: number): number {
  return resolveLengthPx(COMBAT_HEADER_H, viewportHeightPx) + resolveLengthPx(COMBAT_STAGING_H, viewportHeightPx)
}

/**
 * The prominent card display's rect for one side at a given viewport: pinned below the staging
 * band (`combatPreviewBandBottomPx` + margin) and hard against that side's own outer screen edge —
 * `viewer` (right) hugs the right edge, `opponent` (left) hugs the left edge, README D3's fixed
 * screen handedness. Width is derived from the space actually available (never crossing the screen
 * midline, so the two sides' rects can never overlap each other), clamped to a readable range;
 * height follows the card's own printed aspect ratio. Total: every branch clamps to a positive
 * floor, so this never returns a degenerate (zero/negative) rect even at a `0×0` viewport.
 */
export function combatCardPreviewRect(
  side: CombatSide,
  viewportWidth: number,
  viewportHeight: number,
): EnlargedRect {
  const top = combatPreviewBandBottomPx(viewportHeight) + PREVIEW_MARGIN_PX
  const availableHeight = Math.max(0, viewportHeight - top - PREVIEW_MARGIN_PX)
  const availableWidth = Math.max(0, viewportWidth / 2 - 2 * PREVIEW_MARGIN_PX)
  const widthFromHeight = availableHeight / CARD_ASPECT
  const width = clamp(Math.min(widthFromHeight, availableWidth), PREVIEW_MIN_WIDTH_PX, PREVIEW_MAX_WIDTH_PX)
  const height = width * CARD_ASPECT
  const left =
    side === 'viewer' ? Math.max(0, viewportWidth - PREVIEW_MARGIN_PX - width) : PREVIEW_MARGIN_PX

  return { left, top, width, height }
}
