import type { CSSProperties } from 'react'
import { planetId } from '../../engine/types'
import { playerIdForSide, viewerBattleSide } from '../../state/combatModel'
import { useCombatStore } from '../../state/combatStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { BATTLE_STEPS, battleStepIndex, playerName } from './combatBoardModel'
import { combatTitle } from './combatLayout'
import { CombatEffects } from './CombatEffects'
import { CombatModuleIcons } from './CombatModuleIcons'
import type { CombatSide } from './combatTypes'
import './CombatHeader.css'

function PlayerChip({ side }: { side: CombatSide }) {
  const state = useCombatStore()
  const players = useGameStore((s) => s.players)
  const id = playerIdForSide(state, side)
  const player = players.find((p) => p.id === id)
  const name = playerName(state, side, players)
  const attacking = id === state.attacker
  const you = side === 'viewer' && viewerBattleSide(state) !== null
  const role = attacking ? 'attacking' : 'defending'
  const cards = state.hands.opponentCount
  return (
    <div
      className={`combat-header__side combat-header__side--${side}`}
      style={{ '--side-color': factionColorFromHeroArt(player?.heroArt) } as CSSProperties}
    >
      <div className={`combat-header__player combat-header__player--${side}`}>
        {player?.heroArt && (
          <img className="combat-header__badge" src={player.heroArt} alt="" draggable={false} />
        )}
        <div className="combat-header__ident">
          <div className="combat-header__name" title={name}>
            {name}
          </div>
          <div className="combat-header__role">
            {you ? `You, ${role}` : attacking ? 'Attacking' : 'Defending'}
          </div>
        </div>
        <CombatModuleIcons side={side} />
        {side === 'opponent' && (
          <div className="combat-header__cards" role="img" aria-label={`${cards} cards in hand`}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3.500h6v10H3zM9 5l4 1-2 8.500-2-.5" />
            </svg>
            {cards}
          </div>
        )}
      </div>
      <CombatEffects side={side} player={name} />
    </div>
  )
}

/** Who fights whom, where, and how far the battle has come. */
export function CombatHeader() {
  const rawPlanetId = useCombatStore((s) => s.planetId)
  const areaIndex = useCombatStore((s) => s.areaIndex)
  const step = useCombatStore((s) => s.step)
  const planetsMeta = useGameStore((s) => s.catalog.planetsMeta)
  const title = combatTitle(planetsMeta[planetId(rawPlanetId)]?.name ?? null, areaIndex)
  const current = battleStepIndex(step)

  return (
    <div className="combat-header">
      <button
        type="button"
        className="combat-header__back"
        aria-label="Back to map"
        onClick={() => useCombatStore.getState().close()}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3 5 8l5 5" />
        </svg>
        <span className="combat-header__back-text">Map</span>
      </button>
      <PlayerChip side="opponent" />
      <div className="combat-header__centre">
        <div className="combat-header__title" title={title}>
          <span className="combat-header__title-prefix">Battle for </span>
          {title}
        </div>
        {current >= 0 && (
          <>
            <ol className="combat-header__steps" aria-label="Battle steps">
              {BATTLE_STEPS.map((label, i) => (
                <li
                  key={label}
                  className={`combat-header__step${i === current ? ' combat-header__step--current' : ''}`}
                  aria-current={i === current ? 'step' : undefined}
                >
                  {label}
                </li>
              ))}
            </ol>
            <div className="combat-header__steps-short" aria-hidden="true">
              Step {current + 1} of {BATTLE_STEPS.length}: {BATTLE_STEPS[current]!.toLowerCase()}
            </div>
          </>
        )}
      </div>
      <PlayerChip side="viewer" />
    </div>
  )
}
