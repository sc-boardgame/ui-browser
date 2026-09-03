/**
 * FactionPicker — the Setup picker: one full-screen surface that carries a game from "which faction
 * am I?" (`CHOOSE_FACTIONS`, `SET-BG-020`) through, under Brood War, "which Stage I Leadership card
 * do I start with?" (`CHOOSE_STAGE_I_LEADERSHIP_CARDS`, `SET-BW-075`). Mounted UNCONDITIONALLY by
 * `HudOverlay` (the `BuildOverlay` discipline: a component that must OBSERVE a step transition
 * cannot be mounted behind that step); renders `null` unless `useFactionPickerActive()` is true
 * (live mode AND a `SetupFrame` at or before the Stage I choice, or an open roster, or a legal
 * offer — see that hook). Re-enables `pointer-events: auto` on ITSELF (hookup guide §1.1), never on
 * `.hud-overlay`. Not dismissible — no close affordance, by design: it disappears on its own the
 * moment the step advances past what it owns.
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
import { pickerMode } from './factionPickerFlow'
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
        mode === 'faction' ? 'Choose your faction' : 'Choose your Stage I Leadership card'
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
            faction={cards.find((c) => c.faction === localFaction) ?? null}
            catalog={catalog}
            roster={leadership}
            choosableKeys={choosableCards}
            onCommit={handleLeadershipCardCommit}
          />
        )}
      </div>
    </div>
  )
}
