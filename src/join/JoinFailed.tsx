/**
 * JoinFailed — what a player sees when `/join` had nothing usable to consume (contracts §3.2).
 *
 * The failure modes this covers are all normal human behaviour: bookmarking the join link,
 * pressing reload after the fragment was stripped, or pasting a URL that a chat client truncated.
 * None of them are the player's fault and none of them are recoverable HERE, so the page says
 * plainly what happened and points at the one thing that does work — going back to the game
 * browser and pressing Play again, which mints a fresh link from a token the manager re-reads
 * from the game's Secret every time.
 *
 * Rejected alternative: silently falling through to the normal app. That is what "dropped on an
 * empty console" looks like from the player's side — a fully-rendered mock game with no seat and
 * no explanation, which reads as "the game is broken" rather than "this link is spent".
 *
 * `Continue anyway` is deliberately offered: a player whose connection is already persisted from
 * an earlier join is one click from their game, and nothing about a spent link invalidates it.
 *
 * No secret can reach this component — it takes a `message` built by `consumeJoin` from a
 * `JoinRejection`, never any part of the fragment.
 */
import type { JoinRejection } from './joinHandoff'
import './JoinFailed.css'

export interface JoinFailedProps {
  reason: JoinRejection
  message: string
  /** Where "Continue anyway" goes. The app's root; a prop only so tests/hosting can vary it. */
  continueHref?: string
}

export function JoinFailed({ reason, message, continueHref = '/' }: JoinFailedProps) {
  const title = reason === 'absent' ? 'This join link is spent' : "This join link didn't survive the trip"
  return (
    <div className="join-failed">
      <div className="join-failed__card" role="alert">
        <h1 className="join-failed__title">{title}</h1>
        <p className="join-failed__body">{message}</p>
        <a className="join-failed__link" href={continueHref}>
          Continue to the game anyway
        </a>
      </div>
    </div>
  )
}
