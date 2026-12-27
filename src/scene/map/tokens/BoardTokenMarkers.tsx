/**
 * The Brood War board tokens that sit in an area beside its base — a `<Planet>` child:
 * - **Special conquest-point tokens** (Tactical Mastery, BW10.12): one coin per
 *   `PlanetState.conquestPointTokens` entry, the shared red "1" token (`boardTokenAssets.ts`) —
 *   owner-neutral once placed, so it carries no faction colour at all.
 * - **Guard tokens** (the Defend order, BW6): one hexagonal token per `PlanetState.guardTokens`
 *   entry (`GuardTokenMarker.tsx`).
 *
 * Inert, like `InstallationMarker`: nothing in the rules is done by touching either token on the
 * map, and a handler-less mesh never intercepts the area ring under it.
 */
import { Suspense } from 'react'
import type { PlanetBoardToken } from '../../../engine/types'
import { TOKEN_Y } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { TokenMotion } from '../../fx/TokenMotion'
import { CoinMarker } from './CoinMarker'
import { GuardTokenMarker } from './GuardTokenMarker'
import { CONQUEST_POINT_TOKEN_ART } from './boardTokenAssets'
import {
  CONQUEST_POINT_TOKEN_SCALE,
  conquestPointTokenPosition,
  guardTokenPosition,
} from './boardTokenGeometry'

export function BoardTokenMarkers({
  conquestPointTokens = [],
  guardTokens = [],
  areas,
}: {
  conquestPointTokens?: readonly PlanetBoardToken[]
  guardTokens?: readonly PlanetBoardToken[]
  areas: readonly AreaSnap[]
}) {
  if ((conquestPointTokens.length === 0 && guardTokens.length === 0) || areas.length === 0)
    return null
  const areaOf = (i: number) => areas[Math.min(Math.max(i, 0), areas.length - 1)]!.local
  const guardsSeen = new Map<number, number>()
  return (
    <group>
      {conquestPointTokens.map((t) => (
        <Suspense key={t.id} fallback={null}>
          <TokenMotion
            id={t.id}
            position={conquestPointTokenPosition(areaOf(t.areaIndex), TOKEN_Y)}
          >
            <CoinMarker artUrl={CONQUEST_POINT_TOKEN_ART.url} scale={CONQUEST_POINT_TOKEN_SCALE} />
          </TokenMotion>
        </Suspense>
      ))}
      {guardTokens.map((t) => {
        const nth = guardsSeen.get(t.areaIndex) ?? 0
        guardsSeen.set(t.areaIndex, nth + 1)
        return (
          <TokenMotion
            key={t.id}
            id={t.id}
            position={guardTokenPosition(areaOf(t.areaIndex), TOKEN_Y, nth)}
          >
            <GuardTokenMarker position={[0, 0, 0]} />
          </TokenMotion>
        )
      })}
    </group>
  )
}
