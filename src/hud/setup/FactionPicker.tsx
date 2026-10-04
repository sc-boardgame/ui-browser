/**
 * FactionPicker — the picker: one full-screen surface that carries a game from "which faction am
 * I?" (`CHOOSE_FACTIONS`, `SET-BG-020`) through, under Brood War, every Leadership-card choice
 * (`LEAD-BW-020`) — Stage I at Setup (`SET-BW-075`) and Stage II/III at Regrouping's own
 * `CHOOSE_LEADERSHIP_CARDS` step (`REGR-BW-107`), rounds later. Mounted UNCONDITIONALLY by
 * `HudOverlay` (the `BuildOverlay` discipline: a component that must OBSERVE a step transition
 * cannot be mounted behind that step); renders `null` unless `useFactionPickerActive()` is true
 * (live mode AND a `SetupFrame` at or before the Stage I choice, or an open roster on whichever
 * frame carries one, or a legal offer — see that hook). Re-enables `pointer-events: auto` on
 * ITSELF (hookup guide §1.1), never on `.hud-overlay`. Not dismissible — no close affordance, by
 * design: it disappears on its own the moment the step advances past what it owns.
 *
 * **The name is historical.** It is the faction picker AND the Leadership picker; `pickerMode`
 * decides which of the two surfaces is on screen, and an open roster is what says "leadership" —
 * so the surface reaches the player during Regrouping just as it does during Setup.
 *
 * This component only COMPOSES: it reads the stores through narrow selectors and live hooks,
 * reconstructs the ui `PlayerView` shape `factionCardModels` wants, picks the surface with
 * `factionPickerFlow.ts`'s `pickerMode`, and hands each surface the two gestures that reach the
 * wire (`handleFactionCardClick`, `handleLeadershipCardCommit` — `live/liveGestures.ts`). Every
 * decision lives in the pure modules beside it: `factionPickerModel.ts`, `factionPickerFlow.ts`,
 * `leadershipDeckModel.ts`, `leadershipChoiceModel.ts`.
 */
import { useMemo } from 'react'
import { useGameStore } from '../../state/gameStore'
import type { PlayerView } from '../../engine/types'
import { playerId } from '../../engine/types'
import {
  useArcturusOptions,
  useLeadershipOfferedChoices,
  useBroodWarRuleset,
  useChoosableFactions,
  useChoosableLeadershipCards,
  useFactionPickerActive,
  useLeadershipChoice,
  useLocalFaction,
  useSetupFrame,
} from '../../live/liveReact'
import { handleFactionCardClick, handleLeadershipCardCommit } from '../../live/liveGestures'
import { factionCardModels } from './factionPickerModel'
import { leadershipSelectTitle, pickerMode } from './factionPickerFlow'
import { FactionSelect } from './FactionSelect'
import { LeadershipSelect } from './LeadershipSelect'
import './FactionPicker.css'

export function FactionPicker() {
  const active = useFactionPickerActive()
  const setupFrame = useSetupFrame()
  const leadership = useLeadershipChoice()
  const broodWar = useBroodWarRuleset()
  const localFaction = useLocalFaction()
  const choosableCards = useChoosableLeadershipCards()
  const arcturusOptions = useArcturusOptions()
  const offeredChoices = useLeadershipOfferedChoices()
  const catalog = useGameStore((s) => s.catalog)
  const players = useGameStore((s) => s.players)
  const planets = useGameStore((s) => s.planets)
  const connections = useGameStore((s) => s.connections)
  const localPlayer = useGameStore((s) => s.localPlayer)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const phase = useGameStore((s) => s.phase)
  const round = useGameStore((s) => s.round)
  const routeMarkers = useGameStore((s) => s.routeMarkers)
  const choosable = useChoosableFactions()

  // `factionCardModels` takes the whole ui `PlayerView` shape but reads only `players` —
  // reassembled here from gameStore's own narrow selectors (hookup guide §1.2's "read via narrow
  // selectors" rule) rather than widening the model function's signature for one field.
  // `localPlayerId` falls back to an empty `PlayerId` before the first live seed lands;
  // `factionCardModels` never reads it, so this placeholder never reaches a rendered fact.
  const view: PlayerView = useMemo(
    () => ({
      phase,
      round,
      localPlayerId: localPlayerId ?? playerId(''),
      players,
      planets,
      connections,
      localPlayer,
      routeMarkers,
    }),
    [phase, round, localPlayerId, players, planets, connections, localPlayer, routeMarkers],
  )

  const cards = useMemo(
    () => factionCardModels(catalog, view, choosable),
    [catalog, view, choosable],
  )

  if (!active) return null

  const mode = pickerMode(setupFrame?.step ?? null, leadership !== null)
  const me = localPlayerId ?? ''

  return (
    <div
      className={`faction-picker faction-picker--${mode}`}
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'faction' || leadership === null
          ? 'Choose your faction'
          : leadershipSelectTitle(leadership.stage)
      }
    >
      <div className="faction-picker__panel">
        {mode === 'faction' || leadership === null ? (
          <FactionSelect
            models={cards}
            catalog={catalog}
            broodWar={broodWar}
            localPlayerId={me}
            // Decision D1: "is it my turn at all" is answered by ANY legal ChooseFaction existing —
            // the same presence-only signal `choosable` itself is built from.
            myTurn={choosable.size > 0}
            onChoose={handleFactionCardClick}
          />
        ) : (
          <LeadershipSelect
            factions={cards}
            localFaction={localFaction}
            catalog={catalog}
            roster={leadership}
            choosableKeys={choosableCards}
            arcturusOptions={arcturusOptions}
            offeredChoices={offeredChoices}
            onCommit={handleLeadershipCardCommit}
          />
        )}
      </div>
    </div>
  )
}
