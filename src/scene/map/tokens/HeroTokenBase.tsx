/**
 * The round hero token a hero figure stands on (sc-boardgame/ui-browser#101: *"A hero should
 * always have the hero token of the race underneath (on map and in battle)"*). On the physical
 * board a Brood War hero is an ordinary unit figure placed on its faction's hero token, which is
 * the only thing that tells it apart from a plain unit of the same type.
 */
import { useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { capTextureSize, TEXTURE_BUDGET } from '../../lib/cappedTexture'
import { HERO_TOKEN_THICKNESS } from './heroTokenGeometry'

const EDGE_COLOR = '#1b1f27'
const SEGMENTS = 48

export function HeroTokenBase({
  artUrl,
  radius,
  opacity = 1,
}: {
  artUrl: string
  /** In the unit's own frame — `heroTokenRadius` of the figure's geometry. */
  radius: number
  opacity?: number
}) {
  const loaded = useLoader(THREE.TextureLoader, artUrl)
  const texture = useMemo(() => {
    const t = capTextureSize(loaded, TEXTURE_BUDGET.marker)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }, [loaded])
  const transparent = opacity < 1

  return (
    <group>
      <mesh position={[0, HERO_TOKEN_THICKNESS / 2, 0]}>
        <cylinderGeometry args={[radius, radius, HERO_TOKEN_THICKNESS, SEGMENTS]} />
        <meshStandardMaterial
          color={EDGE_COLOR}
          roughness={0.6}
          metalness={0.2}
          transparent={transparent}
          opacity={opacity}
        />
      </mesh>
      <mesh position={[0, HERO_TOKEN_THICKNESS + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius, SEGMENTS]} />
        <meshStandardMaterial
          map={texture}
          roughness={0.7}
          metalness={0}
          // Always transparent: the scan's corners outside the coin are alpha 0. No `alphaTest` —
          // it would compare against alpha × `opacity` and cut a faded (provisional) token away.
          transparent
          opacity={opacity}
        />
      </mesh>
    </group>
  )
}
