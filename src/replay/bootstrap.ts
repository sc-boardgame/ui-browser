/** Reads the replay link once, before anything renders. Imported by `main.tsx`. */
import { takeReplayLink } from './replayLink'

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

export const replayEntry = takeReplayLink({
  path: window.location.pathname,
  fragment: window.location.hash,
  store: sessionStore(),
  replaceUrl: (url) => window.history.replaceState(null, '', url),
})
