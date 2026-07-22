/**
 * Public asset path resolver for the z-axis route marker's color art (`ZAxisMarkers.tsx`).
 * `scripts/prep-assets.mjs` copies the six real color jpgs from
 * `assets/main/shared/marker/planetary/z-axis/<color>.jpg` to
 * `public/assets/markers/planetary/z-axis/<color>.jpg`, fixing the source directory's own
 * `pueple.jpg` typo to the public `purple.jpg` name in the same step.
 *
 * Deliberately takes any `colorName` string (not just `ZAxisColorName` from
 * `src/live/projection/zAxisColors.ts`) — `src/scene/**` may not import `src/live/**`, and the
 * mock fixture (`src/engine/fixtures/playerView.ts`) seeds a plain string too.
 */
export function zAxisColorArt(colorName: string): string {
  return `/assets/markers/planetary/z-axis/${colorName}.jpg`
}
