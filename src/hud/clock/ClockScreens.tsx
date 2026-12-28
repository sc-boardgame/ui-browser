/**
 * What a timer asks of the players: the vote about a player who is gone, and, for that player, the
 * way back in. The game stands still for the vote, so these may lie over the board.
 */
import { useEffect, useState } from 'react'
import { useConsoleStore } from '../../console/consoleStore'
import { imBack, voteOnSeat } from '../../live/clockActions'
import { useIsLiveMode } from '../../live/liveReact'
import {
  shortTime,
  useClockStore,
  useTimeLeft,
  type Clocks,
  type SeatVote,
} from '../../state/clockStore'
import { useGameStore } from '../../state/gameStore'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { Modal, type ModalPlacement } from '../common/Modal'
import { savedKeys, type SavedKey } from './savedKeys'
import './ClockScreens.css'

const PLACEMENT: ModalPlacement = {
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: 'min(460px, 92vw)',
  height: 'auto',
}

const nothing = () => {}

export function ClockScreens() {
  const live = useIsLiveMode()
  const seats = useConsoleStore((s) => s.seats)
  const clocks = useClockStore((s) => s.clocks)
  const [seenEnd, setSeenEnd] = useState(false)
  const [back, setBack] = useState(false)
  const over = useGameStore((s) => s.phase === 'GAME_OVER')
  const timeUp = clocks?.timeUp ?? false
  useEffect(() => {
    if (!timeUp) setSeenEnd(false)
  }, [timeUp])
  const random = clocks?.seats.some((s) => s.random && seats.includes(s.player)) ?? false
  useEffect(() => {
    if (!random) setBack(false)
  }, [random])
  if (!live || !clocks || over) return null

  if (timeUp) {
    return (
      <Modal
        open={!seenEnd}
        onClose={() => setSeenEnd(true)}
        ariaLabel="Time's up"
        placement={PLACEMENT}
        className="clock-screen"
        showClose={false}
      >
        <h2>Time’s up</h2>
        <p>The game’s time limit is reached. Nobody wins.</p>
        <button type="button" className="clock-screen__main" onClick={() => setSeenEnd(true)}>
          Look at the board
        </button>
      </Modal>
    )
  }
  const vote = clocks.vote
  const own = clocks.seats.filter((s) => seats.includes(s.player))
  if (vote && own.some((s) => vote.voters.includes(s.player))) {
    return <Vote key={vote.player} vote={vote} seats={seats} />
  }
  if (own.length > 0 && own.every((s) => s.by === 'REMOVED' || s.by === 'AI_COMING')) {
    return <VotedOut removed={own.every((s) => s.by === 'REMOVED')} />
  }
  const away = own.find((s) => s.by === 'HUMAN' && (s.strikes > 0 || (s.random && !back)))
  if (!away) return null
  return <Away voted={vote?.player === away.player} random={random} onBack={() => setBack(true)} />
}

function Vote({ vote, seats }: { vote: NonNullable<Clocks['vote']>; seats: readonly string[] }) {
  const name = usePlayerNamesStore((s) => playerNameFrom(s.names, vote.player))
  const left = useTimeLeft(vote.leftMs)
  const [choice, setChoice] = useState<SeatVote | null>(null)
  const [keys, setKeys] = useState<SavedKey[]>([])
  const [offered, setOffered] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const voter = vote.voters.find((v) => seats.includes(v))

  useEffect(() => {
    let current = true
    if (voter) void savedKeys(voter).then((found) => current && setKeys(found))
    return () => {
      current = false
    }
  }, [voter])

  const send = async (next: SeatVote, key: string | null) => {
    setChoice(next)
    setFailed(!(await voteOnSeat(next, key)))
  }
  const offer = (provider: string | null) => {
    setOffered(provider)
    // Already voted for the AI: the vote changes with the box.
    if (choice === 'AI') void send('AI', provider)
  }

  return (
    <Modal
      open
      onClose={nothing}
      ariaLabel={`Vote about ${name}`}
      placement={PLACEMENT}
      className="clock-screen"
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <h2>{name} is gone</h2>
      <p>Three turns without a sign. Who plays on?</p>
      <div className="clock-screen__choices" role="group" aria-label="Your vote">
        <Choice picked={choice === 'AI'} onClick={() => void send('AI', offered)}>
          <b>An AI</b>
          <span>takes the seat</span>
        </Choice>
        <Choice picked={choice === 'REMOVE'} onClick={() => void send('REMOVE', null)}>
          <b>Nobody</b>
          <span>all their pieces are destroyed</span>
        </Choice>
      </div>
      {keys.length > 0 && (
        <div className="clock-screen__key">
          <label>
            <input
              type="checkbox"
              checked={offered !== null}
              onChange={(e) => offer(e.target.checked ? keys[0]!.provider : null)}
            />
            <span>
              Let the AI use my {keys.length === 1 && `${keys[0]!.name} `}API key, up to 2 million
              tokens
            </span>
          </label>
          {keys.length > 1 && offered !== null && (
            <select aria-label="API key" value={offered} onChange={(e) => offer(e.target.value)}>
              {keys.map((key) => (
                <option key={key.provider} value={key.provider}>
                  {key.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <p className="clock-screen__status" role="status">
        {failed
          ? 'Your vote didn’t arrive. Try again.'
          : `${vote.voted.length} of ${vote.voters.length} voted, ${shortTime(left ?? 0)} left. A tie goes to the AI.`}
      </p>
    </Modal>
  )
}

function Choice(props: { picked: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={props.picked} onClick={props.onClick}>
      {props.children}
    </button>
  )
}

function Away(props: { voted: boolean; random: boolean; onBack: () => void }) {
  const left = useTimeLeft(useClockStore((s) => s.clocks?.vote?.leftMs))
  const [failed, setFailed] = useState(false)
  return (
    <Modal
      open
      onClose={nothing}
      ariaLabel="Are you there?"
      placement={PLACEMENT}
      className="clock-screen"
      dismissOnClickAway={false}
      dismissOnEscape={false}
      showClose={false}
    >
      <h2>Are you there?</h2>
      <p role="status">
        {failed
          ? 'That didn’t arrive. Try again.'
          : props.voted
            ? `The others are voting on your seat, ${shortTime(left ?? 0)} left.`
            : `Your time ran out${props.random ? '. Random moves are made until your turn ends' : ', and your turn was played with random moves'}. After three such turns the others vote on your seat.`}
      </p>
      <button
        type="button"
        className="clock-screen__main"
        onClick={() =>
          void imBack().then((ok) => {
            setFailed(!ok)
            if (ok) props.onBack()
          })
        }
      >
        I’m back
      </button>
    </Modal>
  )
}

function VotedOut({ removed }: { removed: boolean }) {
  const [seen, setSeen] = useState(false)
  return (
    <Modal
      open={!seen}
      onClose={() => setSeen(true)}
      ariaLabel="Your seat is gone"
      placement={PLACEMENT}
      className="clock-screen"
      showClose={false}
    >
      <h2>You were away too long</h2>
      <p>{removed ? 'The others voted you out of the game.' : 'An AI plays your seat now.'}</p>
      <button type="button" className="clock-screen__main" onClick={() => setSeen(true)}>
        Look at the board
      </button>
    </Modal>
  )
}
