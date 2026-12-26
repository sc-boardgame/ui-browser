import { Html } from '@react-three/drei'
import { rowZ } from './combatSceneLayout'
import './CombatRowNumbers.css'

/** The skirmish numbers on the field, so a row there and its plate on the board read as one. */
export function CombatRowNumbers({
  rowCount,
  rowPitch,
  resolved,
}: {
  rowCount: number
  rowPitch: number
  resolved: readonly number[]
}) {
  return Array.from({ length: rowCount }, (_, row) => (
    <Html
      key={row}
      center
      position={[0, 0, rowZ(row, rowCount, rowPitch)]}
      zIndexRange={[0, 0]}
      pointerEvents="none"
    >
      <span
        className={`combat-row-number${resolved.includes(row) ? ' combat-row-number--done' : ''}${rowCount > 3 ? ' combat-row-number--tight' : ''}`}
        aria-hidden="true"
      >
        {row + 1}
      </span>
    </Html>
  ))
}
