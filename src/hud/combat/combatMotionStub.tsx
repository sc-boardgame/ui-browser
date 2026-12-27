/** Stands in for `CombatMotion` in tests that render the battle into a plain DOM. */
import type { ReactNode } from 'react'
import { CardMarker } from '../common/CardMarker'

export function CombatUnitMotion({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export function CombatCardMotion({
  slotId: _slotId,
  row: _row,
  ...card
}: {
  slotId: string
  row: number
  textureUrl: string | null
  fallbackColor: string
  width: number
}) {
  return <CardMarker {...card} />
}

export function CombatClashes() {
  return null
}
