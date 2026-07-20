/**
 * RetreatEditor — React driver over `retreatUnitChoices` / `withRetreatUnits` (04 §4.3) for
 * Retreat: a checkbox list of the viewer's units in the open battle's area, preselected from the
 * canonical unit list. Confirm writes the chosen units back via `withRetreatUnits` (the collapsed
 * leaf already carries a canonical destination/route). Selection identity is by `idKey`.
 */
import { useState } from 'react'
import { idKey, retreatUnitChoices, withRetreatUnits } from 'sc-console/core'
import type { Retreat, UnitId } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function RetreatEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as Retreat
  const choices = view ? retreatUnitChoices(view, cmd.units, catalog) : []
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
    const units: UnitId[] = choices.filter((c) => selected.has(idKey(c.value))).map((c) => c.value)
    onConfirm(withRetreatUnits(cmd, units))
  }

  return (
    <div className="dm-editor">
      {choices.length === 0 ? (
        <div className="dm-hint">(no eligible units to retreat)</div>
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
      <div className="dm-tally">retreating {selected.size} unit(s)</div>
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
