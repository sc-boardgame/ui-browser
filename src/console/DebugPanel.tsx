/**
 * DebugPanel — the Console panel's Debug tab (currently one tool: "Place units on an area").
 * A pure client-side visual debug helper: it NEVER sends a command, NEVER touches
 * `sc-console`/the live/command bridge, and NEVER writes into `gameStore` (server-owned, wiped
 * on every live view re-seed — see `src/live/liveWiring.ts`). Placed units live in
 * `debugStore` (`src/state/debugStore.ts`), a dedicated client-only store nothing else reads or
 * seeds, and are rendered as an additional scene overlay by `DebugUnitTokens`
 * (`src/scene/map/tokens/DebugUnitTokens.tsx`), mounted alongside the real `UnitGroupTokens` in
 * `Planet.tsx` so a debug unit renders with the exact same model/scale as a real one.
 *
 * Placement UX: dropdown-to-place (race -> unit -> faction/color -> planet -> area -> Place),
 * not click-to-place-on-the-map — fully deterministic, keyboard/test friendly, and needs no new
 * scene pointer-event wiring. See the module's own follow-up note in the task write-up for why
 * this was preferred over a "next click on an area" arming mode.
 */
import { useMemo, useState } from 'react'
import type { Race } from '../engine/types'
import { useGameStore } from '../state/gameStore'
import { useDebugStore } from '../state/debugStore'
import { UNIT_MODEL_DEFS } from '../scene/map/tokens/unitModels'
import { LEADER_SLUGS, FACTION_COLOR_BY_SLUG, RACE_BY_SLUG, type LeaderSlug } from '../state/factions'
import './DebugPanel.css'

const RACES: Race[] = ['terran', 'protoss', 'zerg']

/** Unit def ids grouped by race, derived from `UNIT_MODEL_DEFS` (the single source of truth
 *  for "which unit defs exist and which race each belongs to") — never hand-maintained, so it
 *  can never drift from the real roster. */
function unitDefIdsForRace(race: Race): string[] {
  return Object.entries(UNIT_MODEL_DEFS)
    .filter(([, r]) => r === race)
    .map(([id]) => id)
    .sort()
}

/** Leader slugs belonging to a given race, derived from `RACE_BY_SLUG` — drives the faction/
 *  color picker so only factions of the currently-selected race are offered. */
function leaderSlugsForRace(race: Race): LeaderSlug[] {
  return LEADER_SLUGS.filter((slug) => RACE_BY_SLUG[slug] === race)
}

export function DebugPanel() {
  const planets = useGameStore((s) => s.planets)
  const units = useDebugStore((s) => s.units)
  const addDebugUnit = useDebugStore((s) => s.addDebugUnit)
  const removeDebugUnit = useDebugStore((s) => s.removeDebugUnit)
  const clearDebugUnits = useDebugStore((s) => s.clearDebugUnits)

  const [race, setRace] = useState<Race>('terran')
  const unitOptions = useMemo(() => unitDefIdsForRace(race), [race])
  const [unitDefId, setUnitDefId] = useState<string>(unitOptions[0] ?? '')

  const leaderOptions = useMemo(() => leaderSlugsForRace(race), [race])
  const [leaderSlug, setLeaderSlug] = useState<LeaderSlug>(leaderOptions[0])

  const [planetId, setPlanetId] = useState<string>(planets[0]?.id ?? '')
  const selectedPlanet = planets.find((p) => p.id === planetId) ?? planets[0]
  const [areaIndex, setAreaIndex] = useState<number>(0)

  function onRaceChange(next: Race) {
    setRace(next)
    const nextUnits = unitDefIdsForRace(next)
    setUnitDefId(nextUnits[0] ?? '')
    const nextLeaders = leaderSlugsForRace(next)
    setLeaderSlug(nextLeaders[0])
  }

  function onPlanetChange(next: string) {
    setPlanetId(next)
    setAreaIndex(0)
  }

  function place() {
    if (!unitDefId || !selectedPlanet) return
    addDebugUnit({
      planetId: selectedPlanet.id,
      areaIndex,
      unitDefId,
      race,
      color: FACTION_COLOR_BY_SLUG[leaderSlug],
    })
  }

  return (
    <div className="debug-panel">
      <div className="debug-panel__section">
        <div className="debug-panel__title">Place units on an area</div>
        <div className="debug-panel__hint">
          UI-only visual debug helper — never sent to the server, never affects real game state.
        </div>

        <label className="debug-panel__row">
          <span>Race</span>
          <select value={race} onChange={(e) => onRaceChange(e.target.value as Race)}>
            {RACES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label className="debug-panel__row">
          <span>Unit</span>
          <select value={unitDefId} onChange={(e) => setUnitDefId(e.target.value)}>
            {unitOptions.length === 0 ? (
              <option value="">(none)</option>
            ) : (
              unitOptions.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="debug-panel__row">
          <span>Faction (color)</span>
          <select value={leaderSlug} onChange={(e) => setLeaderSlug(e.target.value as LeaderSlug)}>
            {leaderOptions.map((slug) => (
              <option key={slug} value={slug}>
                {slug}
              </option>
            ))}
          </select>
        </label>

        <label className="debug-panel__row">
          <span>Planet</span>
          <select value={planetId} onChange={(e) => onPlanetChange(e.target.value)}>
            {planets.length === 0 ? (
              <option value="">(no planets)</option>
            ) : (
              planets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="debug-panel__row">
          <span>Area</span>
          <select value={areaIndex} onChange={(e) => setAreaIndex(Number(e.target.value))}>
            {(selectedPlanet?.areas ?? []).map((area) => (
              <option key={area.id} value={area.index}>
                area {area.index}
              </option>
            ))}
          </select>
        </label>

        <div className="debug-panel__actions">
          <button
            type="button"
            className="debug-panel__btn debug-panel__btn--primary"
            onClick={place}
            disabled={!unitDefId || !selectedPlanet}
          >
            Place
          </button>
          <button
            type="button"
            className="debug-panel__btn"
            onClick={clearDebugUnits}
            disabled={units.length === 0}
          >
            Clear all
          </button>
        </div>
      </div>

      <div className="debug-panel__section">
        <div className="debug-panel__title">
          Placed debug units ({units.length})
        </div>
        {units.length === 0 ? (
          <div className="debug-panel__hint">(none placed yet)</div>
        ) : (
          <ul className="debug-panel__list">
            {units.map((u) => (
              <li key={u.id} className="debug-panel__list-item">
                <span>
                  {u.unitDefId} · {u.race} · {u.planetId}#area{u.areaIndex}
                </span>
                <button
                  type="button"
                  className="debug-panel__remove"
                  aria-label={`Remove debug unit ${u.id}`}
                  onClick={() => removeDebugUnit(u.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
