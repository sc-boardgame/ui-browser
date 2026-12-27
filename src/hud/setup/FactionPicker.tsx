/**
 * FactionPicker — the picker: one full-screen surface that carries a game from "which faction am
 * I?" Mounted UNCONDITIONALLY by `HudOverlay` (the `BuildOverlay` discipline: a component that
 * must OBSERVE a step transition cannot be mounted behind that step); renders `null` unless
 * `useFactionPickerActive` is true (live mode AND a `SetupFrame` at or before the Stage I
 * choice, or an open roster on whichever frame carries one, or a legal offer — see that hook).
 * Re-enables `pointer-events: auto` on ITSELF, never on `.hud-overlay`.
 */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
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
  useScenarioEventCardChoice,
  useSetupFrame,
} from '../../live/liveReact'
import {
  handleFactionCardClick,
  handleLeadershipCardCommit,
  handleScenarioEventCardCommit,
} from '../../live/liveGestures'
import { useActionSlotStore } from '../../live/hud/actionSlotStore'
import { Button, StripAsk } from '../../live/hud/CommandsArea'
import { factionCardModels } from './factionPickerModel'
import { leadershipSelectTitle, leadershipWaitingLine, pickerMode } from './factionPickerFlow'
import { seatsStillChoosing } from './leadershipChoiceModel'
import { FactionSelect } from './FactionSelect'
import { LeadershipSelect } from './LeadershipSelect'
import { ScenarioEventCardSelect } from './ScenarioEventCardSelect'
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
  const scenario = useGameStore((s) => s.scenario)
  const eventCards = useScenarioEventCardChoice()
  const stripSlot = useActionSlotStore((s) => s.slot)
  const [mapWanted, setMapWanted] = useState(false)
  // The next choice starts at its cards again.
  if (mapWanted && leadership === null) setMapWanted(false)

  // `factionCardModels` takes the whole ui `PlayerView` shape but reads only `players` —
  // reassembled here from gameStore's own narrow selectors rather than widening the model
  // function's signature for one field.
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
    () => factionCardModels(catalog, view, choosable, scenario),
    [catalog, view, choosable, scenario],
  )

  if (!active) return null

  if (eventCards) {
    return (
      <div className="faction-picker" role="dialog" aria-modal="true" aria-label="Event cards">
        <div className="faction-picker__panel">
          <ScenarioEventCardSelect
            choice={eventCards}
            catalog={catalog}
            onCommit={handleScenarioEventCardCommit}
          />
        </div>
      </div>
    )
  }

  const mode = pickerMode(setupFrame?.step ?? null, leadership !== null)
  const me = localPlayerId ?? ''
  // The way back to the cards is in the phase strip, so without the strip the cards stay.
  const onMap = mapWanted && stripSlot !== null

  const picker = (
    <div
      className={`faction-picker faction-picker--${mode}`}
      // Hidden, not unmounted: the card picked so far is still picked on the way back.
      hidden={onMap}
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
            scenario={scenario}
            localPlayerId={me}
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
            // No planets are drawn yet at the Stage I choice.
            onShowMap={planets.length > 0 ? () => setMapWanted(true) : undefined}
          />
        )}
      </div>
    </div>
  )

  return (
    <>
      {picker}
      {onMap &&
        leadership !== null &&
        createPortal(
          <StripAsk
            ask={{
              title: leadership.awaitingMe
                ? 'Choose a Leadership card'
                : leadershipWaitingLine(seatsStillChoosing(leadership)),
              buttons: (
                <Button primary={leadership.awaitingMe} onClick={() => setMapWanted(false)}>
                  Cards
                </Button>
              ),
            }}
          />,
          stripSlot,
        )}
    </>
  )
}
