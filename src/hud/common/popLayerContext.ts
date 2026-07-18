/**
 * Context plumbing for the shared z-hud-pop DOM node — split into its own file (rather
 * than living in PopLayer.tsx alongside the `<PopLayerProvider>` component) so that
 * file only exports a component, keeping Fast Refresh happy (oxlint
 * react/only-export-components).
 */
import { createContext, useContext } from 'react'

export const PopLayerContext = createContext<HTMLDivElement | null>(null)

export function usePopLayer(): HTMLDivElement | null {
  return useContext(PopLayerContext)
}
