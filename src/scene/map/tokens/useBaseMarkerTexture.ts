/**
 * Load a per-leader base-marker jpg (`baseMarkerAssets.ts`'s `baseMarkerArt`) and alpha-key its
 * background to fully transparent, so the marker reads as its own painted base-token shape rather
 * than a solid colored square — see `BaseMarker.tsx`'s header for why this is the chosen default
 * over a plain opaque `TextureLoader` load. Mirrors `useZAxisMarkerTexture.ts` exactly (same
 * canvas pass, same module-level cache-by-url, same never-throws contract); kept as a SIBLING
 * rather than a reuse of that hook because `useZAxisMarkerTexture` isn't parameterized and this
 * task's file ownership excludes editing it.
 *
 * The jpg has no alpha channel, so this is a load-time CPU transform: draw the decoded image into
 * an offscreen canvas, read its `ImageData`, rewrite the alpha channel from each texel's own
 * luminance (`lumaAlphaKey.ts`'s exported `applyLumaAlphaKey`, reused verbatim — pure/tested,
 * not z-axis-specific), write it back, and wrap the canvas in a `THREE.CanvasTexture`.
 * Module-cached by url so the (one-time, per leader) canvas pass is never repeated for two base
 * markers sharing an owner, and the resulting texture is a long-lived shared resource (never
 * disposed) rather than owned per-marker-instance.
 *
 * Manual `THREE.ImageLoader` + `useState`/`useEffect` (not `useLoader`/Suspense) — same rationale
 * as `useZAxisMarkerTexture.ts`: keeps a failed/slow load from ever throwing into render.
 */
import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { BLACK_KEY_LUMINANCE_THRESHOLD } from '../../constants'
import { applyLumaAlphaKey } from './lumaAlphaKey'

const textureCache = new Map<string, THREE.CanvasTexture>()
const inFlight = new Map<string, Promise<THREE.CanvasTexture>>()

function buildAlphaKeyedTexture(url: string): Promise<THREE.CanvasTexture> {
  return new Promise((resolve, reject) => {
    new THREE.ImageLoader().load(
      url,
      (image) => {
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error(`useBaseMarkerTexture: no 2D canvas context for ${url}`))
          return
        }
        ctx.drawImage(image, 0, 0)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        applyLumaAlphaKey(imageData.data, BLACK_KEY_LUMINANCE_THRESHOLD)
        ctx.putImageData(imageData, 0, 0)

        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.needsUpdate = true
        resolve(texture)
      },
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    )
  })
}

function getOrCreateTexture(url: string): Promise<THREE.CanvasTexture> {
  const cached = textureCache.get(url)
  if (cached) return Promise.resolve(cached)
  let promise = inFlight.get(url)
  if (!promise) {
    promise = buildAlphaKeyedTexture(url).then((tex) => {
      textureCache.set(url, tex)
      inFlight.delete(url)
      return tex
    })
    inFlight.set(url, promise)
  }
  return promise
}

/** The alpha-keyed (transparent-background) texture for `url`, or `null` until it has finished
 *  loading + the canvas pass completes. Never throws — a failed load just leaves the marker mesh
 *  untextured rather than crashing the render tree. */
export function useBaseMarkerTexture(url: string): THREE.CanvasTexture | null {
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(
    () => textureCache.get(url) ?? null,
  )

  useEffect(() => {
    let cancelled = false
    const cached = textureCache.get(url)
    if (cached) {
      setTexture(cached)
      return
    }
    setTexture(null)
    getOrCreateTexture(url)
      .then((tex) => {
        if (!cancelled) setTexture(tex)
      })
      .catch(() => {
        // Leave texture null on failure — never throw into the render tree.
      })
    return () => {
      cancelled = true
    }
  }, [url])

  return texture
}
