/**
 * UndepleteEditor — React driver over `undepleteResourceCardChoices` / `withUndepleteCards` for
 * UndepleteResourceCards (Riches Of Aiur): a checkbox list of the viewer's own partially depleted
 * area Resource cards, preselected from the collapsed leaf's canonical set. Confirming with none
 * ticked sends the empty set, the engine's decline. The cap is shown, not enforced — the server's
 * `IllegalUndepleteChoice` is the authority. Selection identity is by `idKey`.
 */
import { useState } from 'react'
import {
  idKey,
  undepleteCap,
  undepleteResourceCardChoices,
  withUndepleteCards,
} from 'sc-console/core'
import type { AreaResourceCardId, UndepleteResourceCards } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function UndepleteEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as UndepleteResourceCards
  const choices = view ? undepleteResourceCardChoices(view, cmd.cards, catalog) : []
  const cap = view ? undepleteCap(view, catalog) : undefined
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(choices.filter((c) => c.checked).map((c) => idKey(c.value))),
  )

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function confirm() {
    const cards: AreaResourceCardId[] = choices
      .filter((c) => selected.has(idKey(c.value)))
      .map((c) => c.value)
    onConfirm(withUndepleteCards(cmd, cards))
  }

  return (
    <div className="dm-editor">
      {choices.length === 0 ? (
        <div className="dm-hint">(no partially depleted resource cards to un-deplete)</div>
      ) : (
        choices.map((c) => {
          const key = idKey(c.value)
          return (
            <label className="dm-check" key={key}>
              <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
              <span>{c.label}</span>
            </label>
          )
        })
      )}
      <div className="dm-tally">
        {selected.size === 0
          ? 'un-depleting nothing (decline)'
          : `un-depleting ${selected.size} card(s)`}
        {cap === undefined ? '' : ` · up to ${cap}`}
      </div>
      <div className="dm-extras">
        <button className="dm-btn dm-primary" onClick={confirm}>
          Confirm
        </button>
        <button className="dm-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
