import { createContext } from 'react'
import type { EngineClient } from './engineClient'

export const EngineContext = createContext<EngineClient | null>(null)
