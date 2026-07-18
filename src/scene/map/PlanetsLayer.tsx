/**
 * Renders one <Planet/> per planet in the game store, resolving name + face art from the
 * catalog's planetsMeta. Route stubs are part of each World*.obj, so there is no separate
 * route mesh (doc 04 §6.3).
 */
import { useGameStore } from '../../state/gameStore'
import { Planet } from './Planet'

export function PlanetsLayer() {
  const planets = useGameStore((s) => s.planets)
  const planetsMeta = useGameStore((s) => s.catalog.planetsMeta)

  return (
    <group>
      {planets.map((planet) => {
        const meta = planetsMeta[planet.id]
        return (
          <Planet
            key={planet.id}
            planet={planet}
            name={meta?.name ?? planet.id}
            faceArt={meta?.faceArt ?? ''}
          />
        )
      })}
    </group>
  )
}
