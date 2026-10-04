/**
 * The Brood War board tokens that sit in an area beside its base — a `<Planet>` child:
 *
 *  - **Special conquest-point tokens** (Tactical Mastery, BW10.12): one coin per
 *    `PlanetState.conquestPointTokens` entry, the shared red "1" token (`boardTokenAssets.ts`) —
 *    owner-neutral once placed, so it carries no faction colour at all.
 *  - **Guard tokens** (the Defend order, BW6): one hexagonal token per `PlanetState.guardTokens`
 *    entry (`GuardTokenMarker.tsx`).
 *
 * Positioned off the SAME area centroid every per-area renderer uses, on the sides
 * `boardTokenGeometry.ts` keeps free of the base and the depletion marker. Inert, like
 * `InstallationMarker`: nothing in the rules is done by touching either token on the map, and a
 * handler-less mesh never intercepts the area ring under it. Renders nothing at all for a planet
 * with neither (every base-game planet).
 */
import { Suspense } from 'react'
import type { PlanetBoardToken } from '../../../engine/types'
import { TOKEN_Y } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { CoinMarker } from './CoinMarker'
import { GuardTokenMarker } from './GuardTokenMarker'
import { CONQUEST_POINT_TOKEN_ART } from './boardTokenAssets'
import { CONQUEST_POINT_TOKEN_SCALE, conquestPointTokenPosition, guardTokenPosition } from './boardTokenGeometry'

export function BoardTokenMarkers({
  conquestPointTokens = [],
  guardTokens = [],
  areas,
}: {
  conquestPointTokens?: readonly PlanetBoardToken[]
  guardTokens?: readonly PlanetBoardToken[]
  areas: readonly AreaSnap[]
}) {
  if ((conquestPointTokens.length === 0 && guardTokens.length === 0) || areas.length === 0) return null
  const areaOf = (i: number) => areas[Math.min(Math.max(i, 0), areas.length - 1)]!.local
  const guardsSeen = new Map<number, number>()
  return (
    <group>
      {conquestPointTokens.map((t) => (
        <Suspense key={t.id} fallback={null}>
          <CoinMarker
            artUrl={CONQUEST_POINT_TOKEN_ART.url}
            scale={CONQUEST_POINT_TOKEN_SCALE}
            position={conquestPointTokenPosition(areaOf(t.areaIndex), TOKEN_Y)}
          />
        </Suspense>
      ))}
      {guardTokens.map((t) => {
        const nth = guardsSeen.get(t.areaIndex) ?? 0
        guardsSeen.set(t.areaIndex, nth + 1)
        return <GuardTokenMarker key={t.id} position={guardTokenPosition(areaOf(t.areaIndex), TOKEN_Y, nth)} />
      })}
    </group>
  )
}
