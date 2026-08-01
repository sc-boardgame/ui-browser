/**
 * FactionPicker — the six-card faction-choice row (iteration7 doc 02). Mounted UNCONDITIONALLY by
 * `HudOverlay` (mirrors `BuildOverlay`'s own unconditional-mount discipline — a component that
 * must OBSERVE a step transition cannot be mounted behind that step); renders `null` unless
 * `useFactionPickerActive()` is true (live mode AND the top frame is a `SetupFrame` at or before
 * `CHOOSE_FACTIONS` in step order — widened from "exactly `CHOOSE_FACTIONS`" per iteration7 live
 * feedback, see that hook's own doc comment in `live/liveReact.ts`, doc 02 §7). Re-enables
 * `pointer-events: auto` on ITSELF (hookup guide §1.1),
 * never on `.hud-overlay`. Not dismissible — there is no close affordance, by design (doc 02 §7):
 * it disappears on its own the moment the step advances.
 *
 * All the picker's DATA logic lives in the pure `factionPickerModel.ts` — this component only
 * composes inputs (catalog + a reconstructed `PlayerView` + the live `choosable` set) and owns the
 * one piece of behaviour that can't live in a pure module: the click → confirm → submit gesture
 * (doc 02 §6). `FactionCard` stays pure presentation.
 */
import { useMemo } from 'react'
import { useGameStore } from '../../state/gameStore'
import type { PlayerView } from '../../engine/types'
import { playerId } from '../../engine/types'
import { requestConfirm } from '../../state/confirmStore'
import { useChoosableFactions, useFactionPickerActive } from '../../live/liveReact'
import { handleFactionCardClick } from '../../live/liveGestures'
import { factionCardModels, type FactionCardModel } from './factionPickerModel'
import { FactionCard } from './FactionCard'
import './FactionPicker.css'

function raceLabel(race: string): string {
  return race.charAt(0).toUpperCase() + race.slice(1)
}

/**
 * Confirm, then submit — in that order (doc 02 §6). Choosing a faction is irreversible, so this
 * routes through the UI-only `requestConfirm()` (`state/confirmStore.ts` → `ConfirmModal`, hookup
 * guide §1.6) rather than submitting on the first click; only on confirm does the click reach the
 * wire via `handleFactionCardClick`. `ChooseFaction` has no `editable` aspect, so this is never the
 * console's confirm/editor mailbox. A no-op for a card that isn't currently choosable (taken, or
 * not this seat's turn) — `FactionCard` already gates its own click the same way, this is belt and
 * braces against a stale closure.
 */
function chooseFaction(card: FactionCardModel): void {
  if (!card.choosable) return
  void (async () => {
    const ok = await requestConfirm({ title: `Play as ${card.leaderName} (${raceLabel(card.race)})?` })
    if (!ok) return
    handleFactionCardClick(card.faction)
  })()
}

export function FactionPicker() {
  const active = useFactionPickerActive()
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

  // `factionCardModels` takes the whole ui `PlayerView` shape (doc 02 §4) but reads only
  // `players` — reassembled here from gameStore's own narrow selectors above (hookup guide §1.2's
  // "read via narrow selectors" rule) rather than widening the model function's signature for one
  // field. `localPlayerId` falls back to an empty `PlayerId` before the first live seed lands;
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

  const cards = useMemo(() => factionCardModels(catalog, view, choosable), [catalog, view, choosable])

  if (!active) return null

  // Decision D1: "is it my turn at all" is answered by ANY legal ChooseFaction existing — the
  // same presence-only signal `choosable` itself is built from (doc 02 §4).
  const myTurn = choosable.size > 0

  return (
    <div className="faction-picker">
      <div className={myTurn ? 'faction-picker__row' : 'faction-picker__row faction-picker__row--waiting'}>
        {cards.map((card) => (
          <FactionCard key={card.faction} model={card} onChoose={() => chooseFaction(card)} />
        ))}
      </div>
      {!myTurn && <p className="faction-picker__caption">Waiting for another player to choose…</p>}
    </div>
  )
}
