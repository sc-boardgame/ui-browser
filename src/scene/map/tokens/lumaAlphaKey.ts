/**
 * Pure luminance-based alpha keying for the z-axis route marker's black background removal
 * (`useZAxisMarkerTexture.ts`).
 */

/** Rec. 709 relative luminance of an 8-bit RGB triple, normalized to 0..1. */
export function luminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** The alpha byte (0 or 255) a texel of the given luminance keys to. */
export function alphaForLuminance(l: number, threshold: number): number {
  return l < threshold ? 0 : 255
}

/**
 * Rewrite a flat RGBA byte buffer's alpha channel IN PLACE, keyed from each texel's OWN RGB
 * luminance (matches the shape of `CanvasRenderingContext2D.getImageData.data` /
 * `ImageData.data` — 4 bytes per pixel, R,G,B,A in order). RGB channels are left untouched; only
 * every 4th byte (alpha) is rewritten.
 */
export function applyLumaAlphaKey(rgba: Uint8ClampedArray, threshold: number): void {
  const pixelCount = Math.floor(rgba.length / 4)
  for (let p = 0; p < pixelCount; p++) {
    const i = p * 4
    const l = luminance(rgba[i], rgba[i + 1], rgba[i + 2])
    rgba[i + 3] = alphaForLuminance(l, threshold)
  }
}
