import { BadRequestError, HttpStatusError } from 'sc-console/core'
import { getLiveSession } from './sessionRegistry'

/** Writes to the in-game chat. Returns what went wrong in words for the player, or `null`. */
export async function sendChat(text: string): Promise<string | null> {
  try {
    const session = getLiveSession()
    if (!session) return 'Not connected.'
    await session.say(text)
    return null
  } catch (err) {
    if (err instanceof HttpStatusError && err.status === 429) return 'Too fast. Wait a moment.'
    if (err instanceof BadRequestError) return 'This message can’t be sent.'
    return 'Not sent. Try again.'
  }
}
