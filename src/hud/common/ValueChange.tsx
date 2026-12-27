/** A number that shows when it changes: it pops, and `ValueDelta` floats the difference beside it. */
import { useState } from 'react'
import { statText } from './statText'
import './ValueChange.css'

/** How often `value` has changed since this mounted, and by how much the last time. */
function useValueChange(value: number | undefined): { changes: number; delta: number } {
  const [state, setState] = useState({ value, changes: 0, delta: 0 })
  if (state.value === value) return state
  const known = state.value !== undefined && value !== undefined
  const next = {
    value,
    changes: known ? state.changes + 1 : state.changes,
    delta: known ? value - state.value! : 0,
  }
  setState(next)
  return next
}

export function ValuePop({ value, className }: { value: number | undefined; className: string }) {
  const { changes } = useValueChange(value)
  return (
    <span key={changes} className={changes > 0 ? `${className} fx-value-pop` : className}>
      {statText(value)}
    </span>
  )
}

export function ValueDelta({ value }: { value: number | undefined }) {
  const { changes, delta } = useValueChange(value)
  if (delta === 0) return null
  return (
    <span
      key={changes}
      className={`fx-value-delta${delta < 0 ? ' fx-value-delta--less' : ''}`}
      aria-hidden="true"
    >
      {delta > 0 ? `+${delta}` : `−${-delta}`}
    </span>
  )
}
