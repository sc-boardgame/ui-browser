import type { CSSProperties } from 'react'
import { supportGroups } from './combatBoardModel'
import type { BoardHalf, BoardRow } from './combatBoardModel'
import { useCombatFocusStore } from './combatFocusStore'
import { combatCardPlacementSide } from './combatDrop'
import { useCombatBoard } from './useCombatBoard'
import { useCombatChoiceRows, useFocusedCombatRow } from './useCombatFocus'
import './CombatSkirmishList.css'

type Mark = 'due' | 'done' | 'open' | null

const MARK_TEXT: Record<'due' | 'done' | 'open', string> = {
  due: 'needs you',
  done: 'done',
  open: 'can be revealed',
}

const halfText = ({ front, support }: BoardHalf): string =>
  `${front?.name ?? 'nobody'}${support.length > 0 ? ` and ${support.length} supporting` : ''}`

/**
 * Every skirmish in two short lines, beside the one that has the field to itself. Tapping an entry
 * shows that skirmish, or places the picked piece there.
 */
export function CombatSkirmishList({ concluded = false }: { concluded?: boolean }) {
  const board = useCombatBoard(concluded)
  const focused = useFocusedCombatRow()
  const choices = useCombatChoiceRows()
  const show = useCombatFocusStore((s) => s.show)
  if (!board || focused === null || board.rows.length < 2) return null
  const { state, rows, mayAct, release, colorOf, targetsFor, canReveal } = board

  function markOf(r: BoardRow): Mark {
    if (choices.includes(r.row)) return 'due'
    switch (state.step) {
      case 'ESTABLISH_SKIRMISHES':
        return r.viewer.front && r.opponent.front ? 'done' : null
      case 'PLACE_COMBAT_CARDS':
        if (r.viewer.standardPlaced) return 'done'
        return mayAct && combatCardPlacementSide(state) === 'viewer' ? 'due' : null
      default:
        return r.resolved ? 'done' : canReveal(r.row) ? 'open' : null
    }
  }

  return (
    <ol className="combat-list" aria-label="All skirmishes">
      {rows.map((r) => {
        const targets = targetsFor(r)
        const target = targets.length === 1 ? targets[0]! : null
        const mark = markOf(r)
        const fighters = `Skirmish ${r.row + 1}, ${halfText(r.opponent)} against ${halfText(r.viewer)}`
        const label = target ? `Place it in ${fighters}` : fighters
        return (
          <li key={r.row}>
            <button
              type="button"
              data-skirmish={r.row}
              className={`combat-list__entry${r.row === focused ? ' combat-list__entry--shown' : ''}${targets.length > 0 ? ' combat-list__entry--target' : ''}`}
              aria-current={r.row === focused ? 'true' : undefined}
              aria-label={mark ? `${label}, ${MARK_TEXT[mark]}` : label}
              onClick={() => {
                show(r.row)
                if (target) release(target.release)
              }}
            >
              <span className="combat-list__number">{r.row + 1}</span>
              <span className="combat-list__names">
                {[r.opponent, r.viewer].map((half) => (
                  <Half key={half.side} half={half} color={colorOf(half.side)} />
                ))}
              </span>
              {mark && <MarkIcon mark={mark} />}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function Half({ half, color }: { half: BoardHalf; color: string }) {
  const { front, support } = half
  const living = supportGroups(support)
    .filter((g) => !g.destroyed)
    .reduce((n, g) => n + g.units.length, 0)
  return (
    <span className="combat-list__half" style={{ '--side-color': color } as CSSProperties}>
      <span
        className={`combat-list__name${front?.destroyed ? ' combat-list__name--lost' : ''}${front ? '' : ' combat-list__name--empty'}`}
      >
        {front?.name ?? 'Empty'}
      </span>
      {living > 0 && <span className="combat-list__support">+{living}</span>}
    </span>
  )
}

function MarkIcon({ mark }: { mark: 'due' | 'done' | 'open' }) {
  return (
    <span className={`combat-list__mark combat-list__mark--${mark}`} aria-hidden="true">
      {mark === 'done' && (
        <svg viewBox="0 0 16 16">
          <path d="m3 8.5 3.2 3.2L13 5" />
        </svg>
      )}
    </span>
  )
}
