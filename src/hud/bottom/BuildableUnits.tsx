/**
 * [PLACEHOLDER] ~3x4 grid of buildable-unit tiles (docs .../05-component-specs.md §2.2).
 * Non-interactive this iteration.
 * TODO(future): drag a tile onto the map to issue a build command (see doc 04 §5.4's
 * DnD seam) — this iteration is display-only, no drag source wired up.
 */
import { useGameStore } from '../../state/gameStore'
import { raceColor } from '../../state/palette'
import './BuildableUnits.css'

export function BuildableUnits() {
  const buildableUnits = useGameStore((s) => s.localPlayer.buildableUnits)
  const unitsCatalog = useGameStore((s) => s.catalog.units)
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const local = players.find((p) => p.id === localPlayerId)
  const color = local ? raceColor(local.race) : raceColor('terran')

  return (
    <div className="hud-buildable-units" aria-label="Buildable units">
      {buildableUnits.map((unitDefId) => {
        const def = unitsCatalog[unitDefId]
        if (!def) return null
        return (
          <div key={unitDefId} className="hud-buildable-units__tile" title={def.name}>
            <span
              className="hud-buildable-units__swatch"
              style={{ background: color }}
              aria-hidden="true"
            />
            <span className="hud-buildable-units__label">{def.name}</span>
          </div>
        )
      })}
    </div>
  )
}
