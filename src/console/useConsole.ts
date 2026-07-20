import { useContext } from 'react'
import { ConsoleContext, type ConsoleContextValue } from './ConsoleContext'

/** Read the wired `GameSession` + action wrappers (see ConsoleProvider.tsx). Throws outside the
 *  provider — mirrors src/engine/useEngine.ts. */
export function useConsole(): ConsoleContextValue {
  const value = useContext(ConsoleContext)
  if (!value) {
    throw new Error('useConsole() called outside <ConsoleProvider>')
  }
  return value
}
