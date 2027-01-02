import { useMemo } from 'react'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
import {
  actingSide,
  canAct,
  canDropUnitOn,
  isSpectator,
  playerIdForSide,
} from '../../state/combatModel'
import { useCombatStore } from '../../state/combatStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { useNamePlayers } from '../../state/playerNames'
import { combatAcceptsCard } from '../../live/combatBoard'
import { useCurrentBattleCardPlacements } from '../../live/combatCardPlacementLog'
import {
  combatAcceptsResolveSkirmish,
  combatAcceptsUnitDrag,
  combatAcceptsUnitDrop,
  submitCombatResolveSkirmish,
} from '../../live/liveGestures'
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { useLiveStore } from '../../live/liveStore'
import {
  useCurrentBattleLosses,
  useCurrentBattleSkirmishReveals,
  useCurrentBattleTrappedCloaks,
} from '../../live/skirmishRevealLog'
import { unitLoss } from '../../live/unitLoss'
import { battleStepIndex, boardRows } from './combatBoardModel'
import type { UnitDefId } from '../../engine/types'
import type { BoardRow } from './combatBoardModel'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import {
  combatCardPlacementSide,
  combatCardUnplaceLegal,
  combatCardUnplaceOpen,
} from './combatDrop'
import type { CombatRelease } from './combatDrop'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type { CombatSide, CombatSlot } from './combatTypes'

const slotFor = (row: number, side: CombatSide, kind: 'frontline' | 'support'): CombatSlot => ({
  id: `board-${row}-${side}-${kind}`,
  row,
  side,
  kind,
  index: 0,
  position: [0, 0, 0],
  half: [0, 0],
})

export interface BoardTarget {
  label: string
  side: CombatSide
  release: CombatRelease
}

/** What the board and the list of skirmishes both show and offer. Null while there is nothing yet. */
export function useCombatBoard(concluded: boolean) {
  const state = useCombatStore()
  const live = useIsLiveMode()
  useLiveLegalSeq()
  const legal = useLiveStore((s) => s.legal)
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const drafts = useCombatPairDraftStore((s) => s.rows)
  const picked = useCombatDragStore((s) => s.picked)
  const reveals = useCurrentBattleSkirmishReveals()
  const placements = useCurrentBattleCardPlacements()
  const trappedCloaks = useCurrentBattleTrappedCloaks()
  const losses = useCurrentBattleLosses()
  const named = useNamePlayers()
  const { release } = useCombatDrag()

  const rows = useMemo(() => {
    const names = buildUnitNameMap(buildTracks)
    return boardRows({
      state,
      drafts,
      reveals,
      placements,
      trappedCloaks,
      concluded,
      unitName: (id) => unitDisplayName(id, names, catalogUnits),
      lossOf: (unit) => {
        const loss = unitLoss(unit, losses, state.viewer)
        return { ...loss, reason: loss.reason && named(loss.reason) }
      },
      unitDef: (id) => catalogUnits[id as UnitDefId],
    })
  }, [
    state,
    drafts,
    reveals,
    placements,
    trappedCloaks,
    losses,
    named,
    concluded,
    buildTracks,
    catalogUnits,
  ])

  // Before the pairing step there is nothing on it yet, and the ability cards need the room.
  if (rows.length === 0 || battleStepIndex(state.step) < 0) return null

  const mayAct = !isSpectator(state)
  const acting = actingSide(state)
  const mockActs = !live && acting !== null && canAct(state, acting)
  const { step } = state

  const accepts = (unitId: string, slot: CombatSlot) =>
    live ? combatAcceptsUnitDrop(unitId, slot) : canDropUnitOn(state, unitId, slot)
  const colorOf = (side: CombatSide) =>
    factionColorFromHeroArt(players.find((p) => p.id === playerIdForSide(state, side))?.heroArt)

  function targetsFor({ row, opponent, viewer }: BoardRow): BoardTarget[] {
    if (!picked) return []
    if (picked.kind === 'combatCard') {
      const { cardId } = picked
      if (cardId === null || combatCardPlacementSide(state) !== 'viewer') return []
      const slots = [
        { slot: 'standard', label: 'Standard', taken: viewer.standardPlaced },
        { slot: 'reinforcement', label: 'Reinforcement', taken: viewer.reinforcementPlaced },
      ] as const
      return slots
        .filter(({ slot, taken }) => (live ? combatAcceptsCard(row, cardId, slot) : !taken))
        .map(({ slot, label }) => ({
          label,
          side: 'viewer',
          release: { kind: 'placeCard', cardId, row, slot },
        }))
    }
    const { unitId } = picked
    const owner = state.units[unitId]?.owner
    const side: CombatSide = owner === playerIdForSide(state, 'viewer') ? 'viewer' : 'opponent'
    if (step === 'ESTABLISH_SKIRMISHES') {
      const half = side === 'viewer' ? viewer : opponent
      if (half.front || !accepts(unitId, slotFor(row, side, 'frontline'))) return []
      return [{ label: 'Place here', side, release: { kind: 'pair', unitId, row } }]
    }
    const alreadyHere = viewer.support.some((u) => u.id === unitId)
    if (alreadyHere || !accepts(unitId, slotFor(row, side, 'support'))) return []
    return [{ label: 'Support here', side, release: { kind: 'assign', unitId, row } }]
  }

  const canTakeBackUnit = (unitId: string) =>
    mayAct && (live ? combatAcceptsUnitDrag(unitId) : mockActs)
  const canTakeBackCard = (row: number, slot: 'standard' | 'reinforcement') =>
    live ? combatCardUnplaceLegal(legal, row, slot) : combatCardUnplaceOpen(state)
  const canReveal = (row: number) =>
    live
      ? mayAct && combatAcceptsResolveSkirmish(row)
      : step === 'RESOLVE_SKIRMISHES' && mockActs && !state.resolvedRows.includes(row)

  function reveal(row: number) {
    if (live) submitCombatResolveSkirmish(row)
    else state.resolveSkirmish(row)
  }

  return {
    state,
    live,
    legal,
    rows,
    mayAct,
    mockActs,
    release,
    colorOf,
    targetsFor: (row: BoardRow) => (mayAct ? targetsFor(row) : []),
    canTakeBackUnit,
    canTakeBackCard,
    canReveal,
    reveal,
  }
}
