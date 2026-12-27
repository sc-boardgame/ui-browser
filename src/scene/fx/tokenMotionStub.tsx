/** Stands in for `TokenMotion` in tests that render the map into a plain DOM. */
import type { ReactNode } from 'react'

export function TokenMotion({
  id: _id,
  drawnScale: _drawnScale,
  children,
  ...group
}: {
  id: string
  drawnScale?: number
  children: ReactNode
}) {
  return <group {...group}>{children}</group>
}
