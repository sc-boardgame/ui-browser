import { useEffect } from 'react'
import { ContextMenuSuppressor } from '../hud/ContextMenuSuppressor'
import { FullscreenGesture } from '../hud/FullscreenGesture'
import { OrientationGate } from '../hud/OrientationGate'
import { UiScale } from '../hud/UiScale'
import { FactionTheme } from '../hud/useFactionTheme'
import { MapViewport } from '../scene/MapViewport'
import { Music } from '../music/Music'
import { ErrorBoundary, SceneCrashed } from '../shell/ErrorBoundary'
import { ShellNotice } from '../shell/ShellNotice'
import { managerUrl } from '../platform/runtimeConfig'
import { withoutTrailingSlashes } from '../platform/url'
import type { ReplayEntry } from './replayLink'
import type { ReplayProblem } from './replayClient'
import { ReplayBar } from './ReplayBar'
import { ReplayHud } from './ReplayHud'
import { openReplay, useReplayStore } from './replayStore'

const PROBLEM: Record<ReplayProblem, { title: string; text: string }> = {
  expired: {
    title: 'This replay link has expired',
    text: 'Open the replay again from the archive.',
  },
  unreachable: { title: 'Can’t load the replay', text: 'The archive did not answer.' },
  unreadable: { title: 'Can’t read this replay', text: 'Try again from the archive.' },
}

function Problem({ problem, archive }: { problem: ReplayProblem; archive: string }) {
  const { title, text } = PROBLEM[problem]
  const toArchive = {
    label: 'Open archive',
    onClick: () => window.location.assign(archive),
    secondary: problem === 'unreachable',
  }
  const retry = { label: 'Try again', onClick: () => window.location.reload() }
  return (
    <ShellNotice
      title={title}
      actions={problem === 'unreachable' ? [retry, toArchive] : [toArchive]}
    >
      {text}
    </ShellNotice>
  )
}

/** Shows a finished game again. Takes the place of `<App/>` on a replay link. */
export function ReplayApp({ entry }: { entry: Exclude<ReplayEntry, { kind: 'none' }> }) {
  const ticket = entry.kind === 'replay' ? entry.ticket : null
  const ready = useReplayStore((s) => s.timeline !== null)
  const failure = useReplayStore((s) => s.problem)

  useEffect(() => {
    document.documentElement.classList.add('replay')
    if (ticket && useReplayStore.getState().ticket === null) void openReplay(ticket)
  }, [ticket])

  const archive = `${withoutTrailingSlashes(managerUrl())}/archive`
  const problem = ticket ? failure : 'expired'
  if (problem) return <Problem problem={problem} archive={archive} />
  if (!ready) {
    return (
      <ShellNotice title="Loading the replay…" role="status">
        This usually takes a moment.
      </ShellNotice>
    )
  }
  return (
    <div id="app-root">
      <FactionTheme />
      <UiScale />
      <FullscreenGesture />
      <ContextMenuSuppressor />
      <OrientationGate />
      <Music />
      <ErrorBoundary fallback={<SceneCrashed what="map" />}>
        <MapViewport />
      </ErrorBoundary>
      <ReplayHud />
      <ReplayBar archive={archive} />
    </div>
  )
}
