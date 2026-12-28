/** What a player can tell the server about an absent player, or about having been one. */
import type { SeatVote } from 'sc-console/core'
import { getLiveSession } from './sessionRegistry'

/** Returns false if the vote didn't arrive. */
export async function voteOnSeat(choice: SeatVote, provider: string | null): Promise<boolean> {
  try {
    await getLiveSession()?.voteOnSeat(choice, provider)
    return true
  } catch {
    return false
  }
}

export async function imBack(): Promise<boolean> {
  try {
    await getLiveSession()?.imBack()
    return true
  } catch {
    return false
  }
}
