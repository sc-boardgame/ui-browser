/** CombatSkirmishRows — maps the slot table to scene content. */
import type { CombatSlotTable } from './combatTypes'
import { CombatClashes } from './CombatMotion'
import { CombatUnitSlots } from './CombatUnitSlots'
import { CombatCardSlots } from './CombatCardSlots'
import { CombatSlotHighlights } from './CombatSlotHighlights'
import { CombatSkirmishClickTargets } from './CombatSkirmishClickTargets'
import { CombatChoiceOverlay } from './CombatChoiceOverlay'
import { CombatRowNumbers } from './CombatRowNumbers'
import { useCombatStore } from '../../state/combatStore'

export interface CombatSkirmishRowsProps {
  table: CombatSlotTable
}

export function CombatSkirmishRows({ table }: CombatSkirmishRowsProps) {
  const resolvedRows = useCombatStore((s) => s.resolvedRows)
  return (
    <>
      <CombatClashes table={table} />
      <CombatUnitSlots table={table} />
      <CombatCardSlots table={table} />
      <CombatSlotHighlights table={table} />
      <CombatSkirmishClickTargets table={table} />
      <CombatChoiceOverlay table={table} />
      {!table.focus && (
        <CombatRowNumbers
          rowCount={table.rowCount}
          rowPitch={table.rowPitch}
          resolved={resolvedRows}
        />
      )}
    </>
  )
}
