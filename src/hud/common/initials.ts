/** Pure logic: derive a 2-letter placeholder-badge initial pair from a leader/name string. */

const STOP_WORDS = new Set(['of', 'the'])

export function leaderInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0)
  if (words.length === 0) return ''

  const significant = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()))
  const pool = significant.length > 0 ? significant : words

  if (pool.length === 1) {
    return pool[0].slice(0, 2).toUpperCase()
  }
  const first = pool[0][0]
  const last = pool[pool.length - 1][0]
  return (first + last).toUpperCase()
}
