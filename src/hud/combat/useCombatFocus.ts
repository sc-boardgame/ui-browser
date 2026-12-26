import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { combatChoiceCandidates } from '../../live/liveGestures'
import { isCardPlaced, useCurrentBattleCardPlacements } from '../../live/combatCardPlacementLog'
import { useLiveLegalSeq } from '../../live/liveReact'
import { viewerBattleSide } from '../../state/combatModel'
import { useCombatStore } from '../../state/combatStore'
import { combatRowsDue, focusedCombatRow } from './combatFocus'
import { useCombatFocusStore } from './combatFocusStore'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type { CombatState } from './combatTypes'

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/** The skirmish on show, or null while all of them are. */
export function useFocusedCombatRow(): number | null {
  const rowCount = useCombatStore((s) => s.skirmishes.length)
  const wanted = useCombatFocusStore((s) => s.row)
  return useSyncExternalStore(subscribeResize, () => focusedCombatRow(rowCount, wanted))
}

/** The skirmishes with a unit the player has to choose. */
export function useCombatChoiceRows(): readonly number[] {
  const skirmishes = useCombatStore((s) => s.skirmishes)
  useLiveLegalSeq()
  const candidates = combatChoiceCandidates()
  if (candidates.size === 0) return []
  return skirmishes.flatMap((sk, row) =>
    [sk.attackerUnit, sk.defenderUnit, ...sk.supportingUnits].some(
      (id) => id !== null && candidates.has(id),
    )
      ? [row]
      : [],
  )
}

function useCardlessRows(state: CombatState): number[] {
  const placements = useCurrentBattleCardPlacements()
  const side = viewerBattleSide(state)
  if (side === null) return []
  return state.skirmishes.flatMap((sk, row) => {
    const mine = side === 'ATTACKER' ? sk.attackerCards : sk.defenderCards
    const placed =
      mine.standard !== null ||
      mine.standardFromDeck ||
      isCardPlaced(placements, row, side, 'STANDARD')
    return placed ? [] : [row]
  })
}

/**
 * Shows the skirmish the battle is about whenever that changes. In between the player looks at
 * whichever they like, and placing a card never takes them away from the skirmish it went to.
 */
export function useFollowBattle(): void {
  const state = useCombatStore()
  const drafts = useCombatPairDraftStore((s) => s.rows)
  const choices = useCombatChoiceRows()
  const cardless = useCardlessRows(state)
  const due = combatRowsDue(state, { choices, cardless, drafts })
  const moment = [
    state.open,
    state.planetId,
    state.areaIndex,
    state.step,
    state.awaiting,
    state.step === 'PLACE_COMBAT_CARDS' ? '' : due.join(),
  ].join('|')
  useEffect(() => {
    const { row, show } = useCombatFocusStore.getState()
    if (due.length > 0 && !due.includes(row)) show(due[0]!)
    else if (due.length === 0 && state.step === 'ASSIGN_SUPPORT') show(0)
    // Only when the moment changes, not whenever the player looks elsewhere.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [moment])
}

/** Keeps the store told how much of the window the field has. */
export function useCombatStage(ref: RefObject<HTMLElement | null>): void {
  const setStage = useCombatFocusStore((s) => s.setStage)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const { left, top, width, height } = el.getBoundingClientRect()
      const [x, y, w, h] = [left, top, width, height].map(Math.round)
      setStage(w! > 0 && h! > 0 ? { x: x!, y: y!, width: w!, height: h! } : null)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (el.parentElement) observer.observe(el.parentElement)
    return () => {
      observer.disconnect()
      setStage(null)
    }
  }, [ref, setStage])
}
