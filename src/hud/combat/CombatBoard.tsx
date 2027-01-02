import type { CSSProperties, ReactNode } from 'react'
import { combatAcceptsUnpair } from '../../live/combatBoard'
import { submitCombatDecision } from '../../live/liveGestures'
import { skirmishOutcome, supportColumns, supportGroups, supportLosses } from './combatBoardModel'
import type { BoardHalf, BoardRow, SupportGroup } from './combatBoardModel'
import { combatCardPlacementSide } from './combatDrop'
import { useCombatBoard } from './useCombatBoard'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { useFocusedCombatRow } from './useCombatFocus'
import { AttackIcon, HealthIcon } from './CombatStatIcons'
import './CombatBoard.css'

function Stats({ half }: { half: BoardHalf }) {
  const value = (n: number | null) => n ?? '?'
  const spoken =
    half.attack === null ? 'Cards not revealed yet' : `Attack ${half.attack}, health ${half.health}`
  return (
    <div className="combat-board__stats" role="img" aria-label={spoken} title={spoken}>
      <span className="combat-board__stat combat-board__stat--attack">
        <AttackIcon />
        {value(half.attack)}
      </span>
      <span className="combat-board__stat combat-board__stat--health">
        <HealthIcon />
        {value(half.health)}
      </span>
    </div>
  )
}

function TakeBack({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="combat-board__take-back"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <span aria-hidden="true">×</span>
    </button>
  )
}

/**
 * The battle in words: one plate per skirmish with who fights, who supports, attack and health, and
 * the buttons to place a picked piece, take one back or reveal the cards. Everything here can also
 * be done by dragging on the field above; what is allowed is asked of the server either way.
 */
export function CombatBoard({ concluded = false }: { concluded?: boolean }) {
  const board = useCombatBoard(concluded)
  const focused = useFocusedCombatRow()
  const names = usePlayerNamesStore((s) => s.names)
  if (!board) return null
  const { state, live, legal, mayAct, mockActs, release, colorOf, targetsFor } = board
  const { canTakeBackUnit, canTakeBackCard, canReveal, reveal } = board
  const { step } = state
  const deckName = ({ deckOf }: BoardHalf) =>
    deckOf ? `${playerNameFrom(names, deckOf)}'s deck` : 'your deck'
  const rows = focused === null ? board.rows : board.rows.filter((r) => r.row === focused)

  function frontTakeBack(half: BoardHalf, row: number): ReactNode {
    if (step !== 'ESTABLISH_SKIRMISHES' || !half.front || !mayAct) return null
    // Settled pairs are split as a whole, with the button in the plate's title line.
    const allowed = half.planned || (!live && mockActs)
    if (!allowed) return null
    const { id, name } = half.front
    return (
      <TakeBack
        label={`Take ${name} back from skirmish ${row + 1}`}
        onClick={() => release({ kind: 'unpair', unitId: id })}
      />
    )
  }

  function supportLine({ name, destroyed, units }: SupportGroup): ReactNode {
    const last = units[units.length - 1]!
    const many = units.length > 1
    return (
      <span
        key={last.id}
        className={`combat-board__chip${destroyed ? ' combat-board__name--lost' : ''}`}
      >
        + {many && `${units.length} × `}
        {name}
        {step === 'ASSIGN_SUPPORT' && canTakeBackUnit(last.id) && (
          <TakeBack
            label={`Take ${many ? 'one ' : ''}${name} back`}
            onClick={() => release({ kind: 'unassign', unitId: last.id })}
          />
        )}
      </span>
    )
  }

  function cardLines(half: BoardHalf, row: number): ReactNode {
    const chips = [
      {
        slot: 'standard',
        label: half.standardFromDeck ? 'Deck card' : 'Standard',
        takeBack: half.standardFromDeck
          ? `Put the card back on ${deckName(half)}`
          : 'Take the standard card back',
        placed: half.standardPlaced,
      },
      {
        slot: 'reinforcement',
        label: 'Reinforcement',
        takeBack: 'Take the reinforcement card back',
        placed: half.reinforcementPlaced,
      },
    ] as const
    const shown = chips.filter((c) => c.placed)
    const mine = half.side === 'viewer' && mayAct
    if (shown.length === 0) {
      const due = mine && combatCardPlacementSide(state) === 'viewer'
      return (
        <span className={`combat-board__sub${due ? ' combat-board__sub--due' : ''}`}>
          No card yet
        </span>
      )
    }
    if (!mine) {
      return (
        <span className="combat-board__sub">
          {shown.length === 1 ? '1 card' : `${shown.length} cards`}
        </span>
      )
    }
    return shown.map(({ slot, label, takeBack }) => (
      <span key={slot} className="combat-board__chip">
        {label}
        {canTakeBackCard(row, slot) && (
          <TakeBack label={takeBack} onClick={() => release({ kind: 'returnCard', row, slot })} />
        )}
      </span>
    ))
  }

  function halfBody(half: BoardHalf, { row, opponent, viewer }: BoardRow): ReactNode {
    if (step === 'ESTABLISH_SKIRMISHES') return null
    if (step === 'PLACE_COMBAT_CARDS') return cardLines(half, row)
    if (step !== 'ASSIGN_SUPPORT' && opponent.support.length + viewer.support.length === 0)
      return null
    return half.support.length > 0 ? (
      <>
        {supportLosses(half.support).map((line) => (
          <span key={line} className="combat-board__loss">
            {line}
          </span>
        ))}
        {supportGroups(half.support.filter((u) => !u.reason)).map(supportLine)}
      </>
    ) : (
      <span className="combat-board__sub">No support</span>
    )
  }

  const deckPlays =
    live && mayAct ? (legal ?? []).filter((c) => c['@type'] === 'PlaceCombatCardFromDeck') : []
  const showsSupport = step !== 'ESTABLISH_SKIRMISHES' && step !== 'PLACE_COMBAT_CARDS'
  const showStats =
    step === 'RESOLVE_SKIRMISHES' || step === 'RESOLVE_SPLASH_DAMAGE' || step === 'RESOLVE_RETREATS'

  return (
    <ol
      className={`combat-board${focused === null ? '' : ' combat-board--focus'}`}
      aria-label="Skirmishes"
    >
      {rows.map((r) => {
        const targets = targetsFor(r)
        const deckCommand = deckPlays.find((c) => c.skirmishIndex === r.row)
        const outcome = skirmishOutcome(r)
        const columnsOf = ({ support }: BoardHalf) =>
          showsSupport ? supportColumns(supportGroups(support).length) : 1
        const revealable = canReveal(r.row)
        const splittable =
          step === 'ESTABLISH_SKIRMISHES' && live && mayAct && combatAcceptsUnpair(r.row)
        return (
          <li
            key={r.row}
            className={`combat-board__plate${targets.length > 0 ? ' combat-board__plate--target' : ''}${r.resolved ? ' combat-board__plate--done' : ''}`}
            style={{ '--columns': columnsOf(r.opponent) + columnsOf(r.viewer) } as CSSProperties}
          >
            <div className="combat-board__head">
              <span className="combat-board__title">Skirmish {r.row + 1}</span>
              {outcome && (
                <span
                  className={`combat-board__outcome${outcome.endsWith('destroyed') ? ' combat-board__outcome--loss' : ''}`}
                >
                  {outcome}
                </span>
              )}
              {revealable && (
                <button
                  type="button"
                  className="combat-board__reveal"
                  aria-label={`Reveal skirmish ${r.row + 1}`}
                  onClick={() => reveal(r.row)}
                >
                  Reveal
                </button>
              )}
              {deckCommand && targets.length === 0 && (
                <button
                  type="button"
                  className="combat-board__split"
                  aria-label={`Play the top card of ${deckName(r.viewer)} on skirmish ${r.row + 1}`}
                  title={`Play the top card of ${deckName(r.viewer)}, unseen${
                    r.viewer.deckOf ? '. This unit is mind-controlled.' : ''
                  }`}
                  onClick={() => void submitCombatDecision(deckCommand)}
                >
                  {r.viewer.deckOf ? `From ${deckName(r.viewer)}` : 'From deck'}
                </button>
              )}
              {splittable && (
                <button
                  type="button"
                  className="combat-board__split"
                  aria-label={`Split the pair in skirmish ${r.row + 1}`}
                  onClick={() => {
                    const id = r.viewer.front?.id ?? r.opponent.front?.id
                    if (id) release({ kind: 'unpair', unitId: id })
                  }}
                >
                  Undo
                </button>
              )}
            </div>
            <div className="combat-board__halves">
              {[r.opponent, r.viewer].map((half) => (
                <div
                  key={half.side}
                  className={`combat-board__half combat-board__half--${half.side}`}
                  style={
                    {
                      '--side-color': colorOf(half.side),
                      '--half-columns': columnsOf(half),
                    } as CSSProperties
                  }
                >
                  <div className="combat-board__front">
                    {half.front ? (
                      <span
                        className={`combat-board__name${half.front.destroyed ? ' combat-board__name--lost' : ''}${half.planned ? ' combat-board__name--planned' : ''}`}
                        title={half.front.name}
                      >
                        {half.front.name}
                      </span>
                    ) : (
                      !targets.some((t) => t.side === half.side) && (
                        <span className="combat-board__name combat-board__name--empty">Empty</span>
                      )
                    )}
                    {frontTakeBack(half, r.row)}
                  </div>
                  {half.front?.reason && (
                    <span className="combat-board__loss">Destroyed {half.front.reason}</span>
                  )}
                  {half.cannotHit && <span className="combat-board__sub">{half.cannotHit}</span>}
                  {half.noRoomToWithdraw && (
                    <span className="combat-board__sub">No room to withdraw</span>
                  )}
                  {step === 'ESTABLISH_SKIRMISHES' &&
                    targets
                      .filter((t) => t.side === half.side)
                      .map((t) => (
                        <button
                          key={t.label}
                          type="button"
                          className="combat-board__target"
                          onClick={() => release(t.release)}
                        >
                          {t.label}
                        </button>
                      ))}
                  <div
                    className={`combat-board__detail${focused === null ? '' : ' combat-board__detail--capped'}`}
                  >
                    {halfBody(half, r)}
                  </div>
                  {showStats && <Stats half={half} />}
                </div>
              ))}
            </div>
            {step !== 'ESTABLISH_SKIRMISHES' && targets.length > 0 && (
              <div className="combat-board__targets">
                {targets.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    className="combat-board__target"
                    onClick={() => release(t.release)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
