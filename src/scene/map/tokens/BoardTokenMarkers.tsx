/**
 * The Brood War board tokens that sit in an area beside its base — a `<Planet>` child:
 * - **Special conquest-point tokens** (Tactical Mastery, BW10.12): one coin per
 *   `PlanetState.conquestPointTokens` entry, the shared red "1" token (`boardTokenAssets.ts`) —
 *   owner-neutral once placed, so it carries no faction colour at all.
 * - **Guard tokens** (the Defend order, BW6): one hexagonal token per `PlanetState.guardTokens`
 *   entry.
 * - **Scenario items** (`SCEN-BW-080`) that no unit carries.
 *
 * Inert, like `InstallationMarker`: nothing in the rules is done by touching either token on the
 * map, and a handler-less mesh never intercepts the area ring under it.
 */
import { Suspense } from 'react'
import type { PlanetBoardToken, PlanetScenarioItem } from '../../../engine/types'
import { TOKEN_Y } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { TokenMotion } from '../../fx/TokenMotion'
import { CoinMarker } from './CoinMarker'
import { GuardTokenMarker, ScenarioItemMarker } from './FlatTokenMarker'
import { CONQUEST_POINT_TOKEN_ART } from './boardTokenAssets'
import {
  CONQUEST_POINT_TOKEN_SCALE,
  conquestPointTokenPosition,
  guardTokenPosition,
  scenarioItemPosition,
} from './boardTokenGeometry'

export function BoardTokenMarkers({
  conquestPointTokens = [],
  guardTokens = [],
  scenarioItems = [],
  areas,
}: {
  conquestPointTokens?: readonly PlanetBoardToken[]
  guardTokens?: readonly PlanetBoardToken[]
  scenarioItems?: readonly PlanetScenarioItem[]
  areas: readonly AreaSnap[]
}) {
  if (areas.length === 0) return null
  const areaOf = (i: number) => areas[Math.min(Math.max(i, 0), areas.length - 1)]!.local
  const guardsSeen = new Map<number, number>()
  const itemsSeen = new Map<number, number>()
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
            <GuardTokenMarker />
          </TokenMotion>
        )
      })}
      {scenarioItems.map((t) => {
        const nth = itemsSeen.get(t.areaIndex) ?? 0
        itemsSeen.set(t.areaIndex, nth + 1)
        return (
          <TokenMotion
            key={t.id}
            id={t.id}
            position={scenarioItemPosition(areaOf(t.areaIndex), TOKEN_Y, nth)}
          >
            <ScenarioItemMarker item={t.item} />
          </TokenMotion>
        )
      })}
    </group>
  )
}
