/**
 * CardSetEditor — React driver over the `cardSet` aspect (04 §4.3), shared by two commands with
 * different source lists (doc 05 §2):
 *  - `DiscardCombatCards` — the viewer's HAND, via `cardSetChoices` / `withCards`.
 *  - `UseSpecializedStrategy` (iteration 5, doc 03 §2.2) — the viewer's own discard pile + own
 *    combat-card draw pile (never the hand), via `recoverableCardChoices`; each row's core-supplied
 *    label already carries its source suffix ("· discard" / "· draw pile"), rendered verbatim —
 *    this component doesn't invent a second source label.
 * Both builders return the same `CardChoice[]` shape, so only the builder call and the write-back
 * differ; the checkbox list / tally / Confirm-Cancel footer below are shared, unchanged code.
 */
import { useState } from 'react'
import { cardSetChoices, recoverableCardChoices, withCards } from 'sc-console/core'
import type { DiscardCombatCards, UseSpecializedStrategy } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function CardSetEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as DiscardCombatCards | UseSpecializedStrategy
  const choices = view
    ? cmd['@type'] === 'UseSpecializedStrategy'
      ? recoverableCardChoices(view, cmd.cards, catalog)
      : cardSetChoices(view, cmd.cards, catalog)
    : []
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

  const recovering = cmd['@type'] === 'UseSpecializedStrategy'
  const verb = recovering ? 'recovering' : 'discarding'

  return (
    <div className="dm-editor">
      {choices.length === 0 ? (
        <div className="dm-hint">
          {recovering ? '(no recoverable cards in discard/draw pile)' : '(no cards in hand to discard)'}
        </div>
      ) : (
        choices.map((c) => (
          <label className="dm-check" key={c.value}>
            <input type="checkbox" checked={selected.has(c.value)} onChange={() => toggle(c.value)} />
            <span>{c.label}</span>
          </label>
        ))
      )}
      <div className="dm-tally">
        {verb} {selected.size} card(s)
      </div>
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
