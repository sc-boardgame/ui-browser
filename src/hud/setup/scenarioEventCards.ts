import type { CardId } from '../../engine/types'

/** Picks `id`, or puts it back if it is picked. With all picks made, another one is not taken. */
export function toggleEventCard(picked: readonly CardId[], id: CardId, picks: number): CardId[] {
  if (picked.includes(id)) return picked.filter((c) => c !== id)
  return picked.length < picks ? [...picked, id] : [...picked]
}
