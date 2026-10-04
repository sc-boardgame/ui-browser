/**
 * A round cardboard token on the shared coin model (`coin8.obj`, via `useTransportModel`), textured
 * with any scan in the transport layout — two round faces side by side on a 672×280 field, whose
 * LEFT face the coin's up-facing cap shows (`TRANSPORT_COIN_FLIP_X`, `sceneConstants.ts`).
 *
 * Extracted verbatim from `RouteMarkerToken.tsx` (which is now this component with the owner's
 * `transport.jpg`) when the Brood War tokens printed in the same layout needed the same piece: the
 * special conquest-point token (`BoardTokenMarkers.tsx`, and its staging tile) and the Protoss
 * mind-control marker (`UnitGroupTokens.tsx`). Read `RouteMarkerToken.tsx`'s header for the texture
 * lifecycle and why the emissive lift is applied through a `<primitive>`.
 *
 * `scale` shrinks or grows the coin around its own centre — the model is normalised to
 * `TRANSPORT_COIN_DIAMETER`, and a mind-control marker beside a unit is much smaller than a transport.
 */
import { forwardRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Group } from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import { TRANSPORT_COIN_FLIP_X } from '../../sceneConstants'
import { useTransportModel } from './useTransportModel'

const COIN_MODEL_URL = '/assets/models/coin8.obj'

export interface CoinMarkerProps {
  /** The token's 672×280 two-face scan (public url). */
  artUrl: string
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
  /** Uniform scale about the coin's own centre; 1 = a transport coin. */
  scale?: number
}

export const CoinMarker = forwardRef<Group, CoinMarkerProps & { position?: [number, number, number] }>(
  function CoinMarker({ artUrl, emissive = '#000000', emissiveIntensity = 0, scale = 1, position }, ref) {
    const geometry = useTransportModel(COIN_MODEL_URL)

    // --- coin texture (owned per-token; loaded + disposed here, StrictMode-safe) — follows
    // Planet.tsx's top-face texture effect exactly. ---
    const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.15 }), [])
    useEffect(() => {
      let disposed = false
      let texture: THREE.Texture | null = null
      // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
      // costs `w * h * 4` bytes on the GPU whatever its file size. See
      // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
      // caused.
      loadCappedTexture(artUrl, (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 4
        texture = tex
        material.map = tex
        material.needsUpdate = true
      })
      return () => {
        disposed = true
        if (texture) {
          material.map = null
          texture.dispose()
        }
      }
    }, [artUrl, material])
    useEffect(() => () => material.dispose(), [material])

    return (
      <group ref={ref} position={position} scale={scale}>
        {/* Coin already lies flat in X/Z (thin along Y) — TRANSPORT_COIN_FLIP_X is the one knob
            that swaps which authored-UV cap (== which half of the scan) faces up. */}
        <mesh geometry={geometry} rotation={[TRANSPORT_COIN_FLIP_X, 0, 0]}>
          <primitive object={material} attach="material" emissive={emissive} emissiveIntensity={emissiveIntensity} />
        </mesh>
      </group>
    )
  },
)
