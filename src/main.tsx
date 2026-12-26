// ORDER IS LOAD-BEARING: `./join/bootstrap` must be evaluated before `./App`.
//
// It consumes the manager's `/join` handoff (contracts.md §3) into `sc-console:connection` at
// module-evaluation time, and BOTH `ConsoleProvider` (during its first render) and `consoleStore`
// (at module scope) read that key to decide which game this page load is pointed at. ES module
// evaluation is depth-first in import-declaration order, so moving this import below `./App` would
// hand the joining player a session built against the PREVIOUS game's origin. `entryOrder.test.ts`
// fails if the imports are reordered.
import { joinOutcome } from './join/bootstrap'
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
import { AppCrashed, ErrorBoundary } from './shell/ErrorBoundary'

// A `/join` navigation that carried nothing usable gets an explanation, not the app: falling
// through would show a fully-rendered mock game with no seat, which reads as "the game is broken"
// rather than "this link is spent" (contracts §3.2).
const root =
  joinOutcome.kind === 'failed' ? (
    <JoinFailed reason={joinOutcome.reason} message={joinOutcome.message} />
  ) : (
    <App />
  )

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<AppCrashed />}>{root}</ErrorBoundary>
  </StrictMode>,
)
