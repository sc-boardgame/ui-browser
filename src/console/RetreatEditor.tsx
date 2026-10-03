/**
 * RetreatEditor — React driver over `unitListChoices` / `withUnits` (04 §4.3) for every
 * `unitList` command. For Retreat: the viewer's units in the open battle's area, preselected from
 * the canonical unit list. For a Warp Gate / Covert Operations / Conclave Fleet move: the units
 * the engine's canonical candidate already carries, all ticked, to narrow. Confirm writes the
 * chosen units back (the leaf already carries the destination). Selection identity is by `idKey`.
 */
import { useState } from 'react'
import { idKey, unitListChoices, unitListVerb, withUnits } from 'sc-console/core'
import type { UnitId, UnitListCommand } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function RetreatEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const cmd = command as UnitListCommand
  const verb = unitListVerb(cmd)
  const choices = view ? unitListChoices(view, cmd, catalog) : []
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
    onConfirm(withUnits(cmd, units))
  }

  return (
    <div className="dm-editor">
      {choices.length === 0 ? (
        <div className="dm-hint">(no eligible units to {verb})</div>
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
        {verb === 'retreat' ? 'retreating' : verb === 'warp' ? 'warping' : 'moving'} {selected.size}{' '}
        unit(s)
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
