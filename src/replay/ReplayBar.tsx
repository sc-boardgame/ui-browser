import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { playerNameFrom, usePlayerNamesStore } from '../state/playerNames'
import {
  jumpTo,
  playTo,
  SPEEDS,
  togglePlaying,
  useReplayStore,
  watchSeat,
  type Speed,
} from './replayStore'
import { nextRound, previousRound, stepBack, stepForward, type Timeline } from './timeline'
import './ReplayBar.css'

/** Moves on when the moment shown has been up long enough. */
function usePlayback(): void {
  const timeline = useReplayStore((s) => s.timeline)
  const index = useReplayStore((s) => s.index)
  const speed = useReplayStore((s) => s.speed)
  const running = useReplayStore((s) => s.playing && !s.scrubbing && !s.switching)

  useEffect(() => {
    if (!timeline || !running) return
    if (index === timeline.moments.length - 1) {
      useReplayStore.setState({ playing: false })
      return
    }
    const timer = setTimeout(() => playTo(index + 1), timeline.moments[index]!.dwellMs / speed)
    return () => clearTimeout(timer)
  }, [timeline, index, speed, running])
}

const move = {
  stepBack: () => withTimeline((t, i) => jumpTo(stepBack(t, i))),
  stepForward: () => withTimeline((t, i) => playTo(stepForward(t, i))),
  roundBack: () => withTimeline((t, i) => jumpTo(previousRound(t, i))),
  roundForward: () => withTimeline((t, i) => jumpTo(nextRound(t, i))),
}

function withTimeline(then: (timeline: Timeline, index: number) => void): void {
  const { timeline, index } = useReplayStore.getState()
  if (timeline) then(timeline, index)
}

/** The keys of a video player: space, arrows for a step, Shift and arrows for a round. */
function useKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target?.tagName === 'SELECT') return
      // Space on a focused button presses that button.
      if (e.key === ' ' && target?.tagName !== 'BUTTON') togglePlaying()
      else if (e.key === 'ArrowLeft') (e.shiftKey ? move.roundBack : move.stepBack)()
      else if (e.key === 'ArrowRight') (e.shiftKey ? move.roundForward : move.stepForward)()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

const ICON = {
  play: <path d="M7 4.5v15l12-7.5z" />,
  pause: <path d="M6 5h4v14H6zM14 5h4v14h-4z" />,
  stepBack: <path d="M15.5 5v14l-10-7z" />,
  stepForward: <path d="M8.5 5v14l10-7z" />,
  roundBack: <path d="M4 5h2.5v14H4zM20 5v14l-6.5-7zM13.5 5v14L7 12z" />,
  roundForward: <path d="M17.5 5H20v14h-2.5zM4 5v14l6.5-7zM10.5 5v14l6.5-7z" />,
}

function IconButton({
  label,
  icon,
  className = '',
  onClick,
}: {
  label: string
  icon: ReactNode
  className?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`replay-bar__button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {icon}
      </svg>
    </button>
  )
}

function Scrubber({ timeline }: { timeline: Timeline }) {
  const index = useReplayStore((s) => s.index)
  const last = Math.max(timeline.moments.length - 1, 1)
  const at = (i: number) => `${(i / last) * 100}%`
  const round = timeline.rounds.findLast((r) => r.index <= index)?.round
  const release = () => useReplayStore.setState({ scrubbing: false })
  return (
    <div className="replay-scrubber" style={{ '--at': at(index) } as CSSProperties}>
      <div className="replay-scrubber__track" aria-hidden="true">
        <div className="replay-scrubber__played" />
        {timeline.battles.map(({ from, to }) => (
          <div
            key={from}
            className="replay-scrubber__battle"
            style={{ left: at(from), width: at(to - from) }}
          />
        ))}
        {timeline.rounds.map((r) => (
          <div key={r.round} className="replay-scrubber__round" style={{ left: at(r.index) }}>
            <span>{r.round}</span>
          </div>
        ))}
      </div>
      <input
        type="range"
        aria-label="Timeline"
        aria-valuetext={`${round ? `Round ${round}` : 'Setup'}, step ${index} of ${last}`}
        min={0}
        max={last}
        value={index}
        onChange={(e) => jumpTo(Number(e.target.value))}
        onPointerDown={() => useReplayStore.setState({ scrubbing: true })}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      />
    </div>
  )
}

export function ReplayBar({ archive }: { archive: string }) {
  const timeline = useReplayStore((s) => s.timeline)
  const game = useReplayStore((s) => s.game)
  const playing = useReplayStore((s) => s.playing)
  const speed = useReplayStore((s) => s.speed)
  const switching = useReplayStore((s) => s.switching)
  const index = useReplayStore((s) => s.index)
  const names = usePlayerNamesStore((s) => s.names)
  usePlayback()
  useKeys()
  if (!timeline || !game) return null

  return (
    <div className="replay-bar" role="group" aria-label="Replay">
      <IconButton label="Round back" icon={ICON.roundBack} onClick={move.roundBack} />
      <IconButton label="Step back" icon={ICON.stepBack} onClick={move.stepBack} />
      <IconButton
        label={playing ? 'Pause' : 'Play'}
        icon={playing ? ICON.pause : ICON.play}
        className="replay-bar__button--play"
        onClick={togglePlaying}
      />
      <IconButton label="Step forward" icon={ICON.stepForward} onClick={move.stepForward} />
      <IconButton label="Round forward" icon={ICON.roundForward} onClick={move.roundForward} />
      <Scrubber timeline={timeline} />
      <span className="replay-bar__position">
        {index}/{timeline.moments.length - 1}
      </span>
      <select
        className="replay-bar__select"
        aria-label="Speed"
        value={speed}
        onChange={(e) => useReplayStore.setState({ speed: Number(e.target.value) as Speed })}
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
      {game.seats.length > 1 && (
        <select
          className="replay-bar__select replay-bar__select--seat"
          aria-label="Watch as"
          title="Watch as"
          value={timeline.seat}
          disabled={switching}
          onChange={(e) => void watchSeat(e.target.value)}
        >
          {game.seats.map((seat) => (
            <option key={seat} value={seat}>
              {playerNameFrom(names, seat)}
            </option>
          ))}
        </select>
      )}
      <a className="replay-bar__exit" href={archive}>
        Exit
      </a>
    </div>
  )
}
