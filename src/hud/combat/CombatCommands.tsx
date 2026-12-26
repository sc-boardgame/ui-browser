import type { ReactNode } from 'react'
import {
  actingBattleSide,
  actingSide,
  arrangementComplete,
  cardPlacementComplete,
  isSpectator,
  playerIdForSide,
  supportAssignmentComplete,
  viewerBattleSide,
} from '../../state/combatModel'
import { useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { combatAcceptsCard } from '../../live/combatBoard'
import {
  combatBattlePassCandidate,
  combatDecisions,
  combatStartOfBattleAbilities,
  submitCombatBattlePass,
  submitCombatConfirm,
  submitCombatDecision,
  submitCombatStartOfBattleAbility,
} from '../../live/liveGestures'
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { tidyConsoleLine } from '../../live/hud/eventLogText'
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { buildUnitNameMap, unitDisplayName } from '../../scene/map/tokens/unitDisplayName'
import { playerName } from './combatBoardModel'
import { useCombatDragStore } from './combatDragStore'
import { combatCardPlacementSide } from './combatDrop'
import { battleTask, battleWait } from './combatTask'
import type { Task } from './combatTask'
import type { CombatBattleSide, CombatBattleStep, CombatState } from './combatTypes'
import { namePlayers } from '../../state/playerNames'
import './CombatCommands.css'

const CONFIRMED_STEPS: ReadonlySet<CombatBattleStep> = new Set([
  'ESTABLISH_SKIRMISHES',
  'ASSIGN_SUPPORT',
  'PLACE_COMBAT_CARDS',
])

function stepComplete(state: CombatState, side: CombatBattleSide): boolean {
  switch (state.step) {
    case 'ESTABLISH_SKIRMISHES':
      return arrangementComplete(state)
    case 'ASSIGN_SUPPORT':
      return supportAssignmentComplete(state, side)
    case 'PLACE_COMBAT_CARDS':
      return cardPlacementComplete(state, side)
    default:
      return true
  }
}

function Button({
  primary = false,
  className = '',
  ...rest
}: { primary?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`combat-commands__button${primary ? ' combat-commands__button--primary' : ''} ${className}`}
      {...rest}
    />
  )
}

function Bar({
  title,
  sub,
  act = false,
  children,
}: Task & { act?: boolean; children?: ReactNode }) {
  return (
    <div className={`combat-commands__bar${act ? ' combat-commands__bar--act' : ''}`} role="status">
      <div className="combat-commands__text">
        <div className="combat-commands__title">{title}</div>
        {sub && <div className="combat-commands__sub">{sub}</div>}
      </div>
      {children && <div className="combat-commands__buttons">{children}</div>}
    </div>
  )
}

export interface CombatCommandsProps {
  /** The battle is over and the window shows its last position. */
  concluded?: boolean
}

/** The battle's action bar: what the viewer has to do, or who they wait for, and the buttons that
 *  are not on the skirmish board. */
export function CombatCommands({ concluded = false }: CombatCommandsProps) {
  const state = useCombatStore()
  const players = useGameStore((s) => s.players)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const live = useIsLiveMode()
  useLiveLegalSeq()
  const picked = useCombatDragStore((s) => s.picked)
  const clearPick = useCombatDragStore((s) => s.clearPick)
  const selectedKey = useStartOfBattleAbilityStore((s) => s.selectedKey)
  const clearSelection = useStartOfBattleAbilityStore((s) => s.clearSelection)
  const retreatDest = useStartOfBattleAbilityStore((s) => s.retreatDest)

  if (concluded) {
    return (
      <div className="combat-commands">
        <Bar act title="The battle is over" sub="This is how it ended.">
          <Button primary onClick={() => useCombatStore.getState().close()}>
            Back to the map
          </Button>
        </Bar>
      </div>
    )
  }

  const acting = actingBattleSide(state)
  if (!live && acting === null) return null

  const spectating = isSpectator(state)
  const decisions = live && !spectating ? combatDecisions() : []
  // Playing the deck's top card is a button on each skirmish's plate (CombatBoard).
  const choices = decisions.filter(
    (d) => !d.options.every((o) => o.command['@type'] === 'PlaceCombatCardFromDeck'),
  )

  const canPass =
    live &&
    state.step === 'START_OF_BATTLE_ABILITIES' &&
    !spectating &&
    combatBattlePassCandidate() !== null
  const ability = combatStartOfBattleAbilities().find((o) => o.key === selectedKey)
  const needsArea = ability?.retreat != null && retreatDest === null

  // The sample battle is played from both sides on one screen.
  const mine = acting !== null && !spectating && (!live || viewerBattleSide(state) === acting)
  const actorSide = actingSide(state)
  const actor =
    actorSide === null
      ? null
      : actorSide === 'viewer' && !spectating
        ? 'you'
        : playerName(state, actorSide, players)

  function pickedTask(): Task | null {
    if (!picked) return null
    if (picked.kind === 'combatCard') {
      const { cardId } = picked
      const fits =
        !live ||
        state.skirmishes.some(
          (_, row) =>
            combatAcceptsCard(row, cardId, 'standard') ||
            combatAcceptsCard(row, cardId, 'reinforcement'),
        )
      if (!fits) {
        return {
          title: 'This card can’t go anywhere yet',
          sub: 'A reinforcement needs a standard card in its skirmish first.',
        }
      }
      return { title: 'Where does this card go?', sub: 'Pick one of the skirmishes.' }
    }
    const name = unitDisplayName(picked.unitDefId, buildUnitNameMap(buildTracks), catalogUnits)
    const theirs = state.units[picked.unitId]?.owner === playerIdForSide(state, 'opponent')
    return {
      title: `Where does ${theirs ? 'their' : 'your'} ${name} go?`,
      sub: 'Pick one of the skirmishes.',
    }
  }

  let bar: ReactNode
  const placing = pickedTask()
  if (placing) {
    bar = (
      <Bar act {...placing}>
        <Button onClick={clearPick}>Cancel</Button>
      </Bar>
    )
  } else if (ability) {
    bar = (
      <Bar
        act
        title="Use this ability?"
        sub={needsArea ? 'Pick an area to retreat to first.' : undefined}
      >
        <Button onClick={clearSelection}>Cancel</Button>
        <Button primary disabled={needsArea} onClick={submitCombatStartOfBattleAbility}>
          Use it
        </Button>
      </Bar>
    )
  } else if (canPass) {
    bar = (
      <Bar act {...battleTask(state, acting ?? 'ATTACKER')}>
        <Button primary onClick={submitCombatBattlePass}>
          Go on without
        </Button>
      </Bar>
    )
  } else if (mine && acting) {
    bar = (
      <Bar act {...battleTask(state, acting)}>
        {CONFIRMED_STEPS.has(state.step) && (
          <Button
            primary
            disabled={!stepComplete(state, acting)}
            onClick={() => (live ? submitCombatConfirm(state.step) : state.confirmPhase())}
          >
            Confirm
          </Button>
        )}
      </Bar>
    )
  } else if (choices.length > 0 || combatCardPlacementSide(state) === 'viewer') {
    bar =
      choices.length > 0 ? null : (
        <Bar act title="Place a new combat card" sub="Pick a card, then its skirmish." />
      )
  } else {
    bar = <Bar {...battleWait(state, actor === 'you' ? null : actor)} />
  }

  return (
    <div className="combat-commands">
      {bar}
      {choices.length > 0 && (
        <div className="combat-commands__choices">
          {choices.map((d) => (
            <div
              key={d.title}
              className="combat-commands__choice"
              role="group"
              aria-label={d.title}
            >
              <div className="combat-commands__title">{d.title}</div>
              {d.options.map((o) => (
                <Button
                  key={o.key}
                  className="combat-commands__option"
                  onClick={() => void submitCombatDecision(o.command)}
                >
                  {namePlayers(tidyConsoleLine(o.label))}
                </Button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
