import { useEffect } from 'react'
import { startMusic } from './player'

export function Music() {
  useEffect(startMusic, [])
  return null
}
