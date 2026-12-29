import type { CSSProperties } from 'react'
import { leaderSlugFromHeroArt } from './factions'

export type OrderTokenKind = 'build' | 'mobilize' | 'research' | 'star' | 'defend'

/** Where the printed face sits in the token's texture, as fractions of it. */
const HEX_FACE = { left: 0.205, top: 0.025, width: 0.554, height: 0.48 }
const DISC_FACE = { left: 0.054, top: 0.062, width: 0.372, height: 0.893 }

/** The face of one of a leader's order tokens, golden for a special order, as a background cropped out of the map's texture. */
export function orderTokenFaceStyle(
  heroArt: string | undefined,
  kind: OrderTokenKind,
  special = false,
): CSSProperties {
  const f = kind === 'defend' ? DISC_FACE : HEX_FACE
  const at = (offset: number, size: number) => `${((offset / (1 - size)) * 100).toFixed(1)}%`
  return {
    backgroundImage: `url(/assets/markers/orders/${leaderSlugFromHeroArt(heroArt)}/${kind}${special ? 'gold' : ''}.jpg)`,
    backgroundSize: `${(100 / f.width).toFixed(1)}% ${(100 / f.height).toFixed(1)}%`,
    backgroundPosition: `${at(f.left, f.width)} ${at(f.top, f.height)}`,
    clipPath:
      kind === 'defend'
        ? 'circle(50%)'
        : 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)',
  }
}
