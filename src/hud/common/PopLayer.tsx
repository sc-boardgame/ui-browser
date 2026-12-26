/**
 * The shared `z-hud-pop` DOM node that `<Card>`'s enlarge overlay portals into (both its
 * hover/focus-driven `enlargedCardId` trigger and its click-driven `forceEnlarged` trigger — see
 * Card.tsx), so it renders above the bottom bar without reflowing it.
 *
 * The layer node is created once here and exposed via context (see popLayerContext.ts — split
 * out so this file only exports a component, per oxlint's react/only-export-components / Fast
 * Refresh rule).
 */
import { useState } from 'react'
import type { ReactNode } from 'react'
import { PopLayerContext } from './popLayerContext'
import './PopLayer.css'

export function PopLayerProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  return (
    <PopLayerContext.Provider value={node}>
      {children}
      <div ref={setNode} className="hud-pop-layer" />
    </PopLayerContext.Provider>
  )
}
