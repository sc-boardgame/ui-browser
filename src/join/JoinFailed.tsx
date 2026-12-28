/**
 * JoinFailed — what a player sees when `/join` had nothing usable to consume.
 *
 * `Continue anyway` is deliberately offered: a player whose connection is already persisted from
 * an earlier join is one click from their game, and nothing about a spent link invalidates it.
 *
 * No secret can reach this component — it takes a `message` built by `consumeJoin` from a
 * `JoinRejection`, never any part of the fragment.
 */
import { managerUrl } from '../platform/runtimeConfig'
import type { JoinRejection } from './joinHandoff'
import './JoinFailed.css'

export interface JoinFailedProps {
  reason: JoinRejection
  message: string
  /** Where "Continue anyway" goes. The app's root; a prop only so tests/hosting can vary it. */
  continueHref?: string
}

export function JoinFailed({ reason, message, continueHref = '/' }: JoinFailedProps) {
  const title =
    reason === 'absent' ? 'This join link is spent' : "This join link didn't survive the trip"
  return (
    <div className="join-failed">
      <div className="join-failed__card" role="alert">
        <h1 className="join-failed__title">{title}</h1>
        <p className="join-failed__body">{message}</p>
        <div className="join-failed__links">
          <a className="join-failed__link" href={managerUrl()}>
            Open Manager
          </a>
          <a className="join-failed__link join-failed__link--secondary" href={continueHref}>
            Continue to the game anyway
          </a>
        </div>
      </div>
    </div>
  )
}
