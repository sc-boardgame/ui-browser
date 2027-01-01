// ORDER IS LOAD-BEARING: `./join/bootstrap` must be evaluated before `./App`.
import { joinOutcome } from './join/bootstrap'
import { replayEntry } from './replay/bootstrap'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/chakra-petch/latin-500.css'
import '@fontsource/chakra-petch/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import './index.css'
import App from './App.tsx'
import { JoinFailed } from './join/JoinFailed'
import { installOpenReports } from './platform/openReports'
import { ReplayApp } from './replay/ReplayApp'
import { AppCrashed, ErrorBoundary } from './shell/ErrorBoundary'

// A `/join` navigation that carried nothing usable gets an explanation, not the app: falling
// through would show a fully-rendered mock game with no seat, which reads as "the game is broken"
// rather than "this link is spent" (contracts §3.2).
function root() {
  if (replayEntry.kind !== 'none') return <ReplayApp entry={replayEntry} />
  if (joinOutcome.kind === 'failed')
    return <JoinFailed reason={joinOutcome.reason} message={joinOutcome.message} />
  return <App />
}

installOpenReports()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<AppCrashed />}>{root()}</ErrorBoundary>
  </StrictMode>,
)
