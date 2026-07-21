/**
 * StartingForcesEditor — React driver over `startingForcesRows` / `withAreaAssignment` (04 §4.3)
 * for PlaceStartingForces: one row per starting-roster unit with an area-index picker. Edits
 * accumulate immutably onto the command via `withAreaAssignment`; Confirm reports the built command.
 * This is the collapsed-leaf editor the menu opens directly as the selection step.
 */
import { useState } from 'react'
import { startingForcesRows, withAreaAssignment } from 'sc-console/core'
import type { Command, PlaceStartingForces } from 'sc-console/core'
import type { EditorProps } from './editorTypes'

export function StartingForcesEditor({ command, view, catalog, onConfirm, onCancel }: EditorProps) {
  const [current, setCurrent] = useState<PlaceStartingForces>(command as PlaceStartingForces)
  const rows = view ? startingForcesRows(current, view, catalog) : []

  function setArea(rowIndex: number, raw: string) {
    const n = Number(raw)
    if (Number.isNaN(n) || n < 0) return
    setCurrent((c) => withAreaAssignment(c, rowIndex, n))
  }

  return (
    <div className="dm-editor">
      {rows.length === 0 ? (
        <div className="dm-hint">(no starting roster in catalog — leaving assignment as-is)</div>
      ) : (
        rows.map((row, i) => (
          <div className="dm-editor-row" key={`${row.unitDef}-${i}`}>
            <span className="dm-optline">
              #{i} {row.label}
            </span>
            <span className="dm-hint">→ area</span>
            <input
              className="dm-num"
              type="number"
              min={0}
              value={row.areaIndex}
              onChange={(e) => setArea(i, e.target.value)}
            />
          </div>
        ))
      )}
      <div className="dm-extras">
        <button className="dm-btn dm-primary" onClick={() => onConfirm(current as Command)}>
          Confirm
        </button>
        <button className="dm-btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
