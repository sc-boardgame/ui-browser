/**
 * Public asset path resolver for the z-axis route marker's color art (`ZAxisMarkers.tsx`).
 * `scripts/prep-assets.mjs` copies the six real color jpgs from
 * `assets/main/shared/marker/planetary/z-axis/<color>.jpg` to
 * `public/assets/markers/planetary/z-axis/<color>.jpg`, fixing the source directory's own
 * `pueple.jpg` typo to the public `purple.jpg` name in the same step.
 */
export function zAxisColorArt(colorName: string): string {
  return `/assets/markers/planetary/z-axis/${colorName}.jpg`
}
