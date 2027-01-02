import type { Direction } from './types'

/** Not a file: names a planet model that `drawnWorld.ts` builds, such as `drawn-world:UR+moon`. */
const SCHEME = 'drawn-world:'

export function drawnWorldUrl(directions: readonly Direction[], moon: boolean): string {
  const sides = (['U', 'L', 'R', 'D'] as const).filter((side) => directions.includes(side)).join('')
  return `${SCHEME}${sides}${moon ? '+moon' : ''}`
}

export function parseDrawnWorldUrl(url: string): { directions: Direction[]; moon: boolean } | null {
  if (!url.startsWith(SCHEME)) return null
  const [sides, moon] = url.slice(SCHEME.length).split('+')
  return { directions: [...sides!] as Direction[], moon: moon === 'moon' }
}
