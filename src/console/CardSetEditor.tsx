/**
 * CardSetEditor — React driver over `cardSetChoices` / `withCards` (04 §4.3) for
 * DiscardCombatCards: a checkbox list of the viewer's hand, preselected from the canonical set.
 * Confirm writes the chosen card ids back onto the command via `withCards`.
 */
import { useState } from 'react'
import { cardSetChoices, withCards } from 'sc-console/core'
import type { DiscardCombatCards } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function CardSetEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as DiscardCombatCards
  const choices = view ? cardSetChoices(view, cmd.cards, catalog) : []
  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(choices.filter((c) => c.checked).map((c) => c.value)),
  )

  function toggle(value: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })
  }

  return (
    <div className="dm-editor">
      {choices.length === 0 ? (
        <div className="dm-hint">(no cards in hand to discard)</div>
      ) : (
        choices.map((c) => (
          <label className="dm-check" key={c.value}>
            <input type="checkbox" checked={selected.has(c.value)} onChange={() => toggle(c.value)} />
            <span>{c.label}</span>
          </label>
        ))
      )}
      <div className="dm-tally">discarding {selected.size} card(s)</div>
      <div className="dm-extras">
        <button className="dm-btn dm-primary" onClick={() => onConfirm(withCards(cmd, [...selected]))}>
          Confirm
        </button>
        <button className="dm-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
