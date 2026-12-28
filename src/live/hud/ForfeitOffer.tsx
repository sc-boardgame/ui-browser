import { useConsoleStore } from '../../console/consoleStore'
import type { PlayerSummary } from '../../engine/types'
import { useClockStore } from '../../state/clockStore'
import { requestConfirm } from '../../state/confirmStore'
import { useGameStore } from '../../state/gameStore'
import { playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { answerForfeit } from '../clockActions'
import { useLiveToastStore } from './liveToasts'
import { Button, type Ask } from './CommandsArea'

/** Whether the viewer's side is all that is left without `ai`. */
export function winsWithout(ai: string, viewer: string, players: readonly PlayerSummary[]) {
  return players.every((p) => p.id === ai || p.id === viewer || p.out || p.team?.withViewer)
}

/** An AI that wants to give up, for as long as somebody at this screen has to answer it. */
export function useForfeitOffer(): Ask | null {
  const own = useConsoleStore((s) => s.seats)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const names = usePlayerNamesStore((s) => s.names)
  const players = useGameStore((s) => s.players)
  const offers = useClockStore((s) => s.clocks?.forfeitOffers)
  // A game keeps the server it was started with, and older servers know no offers.
  const offer = offers?.find((o) =>
    o.voters.some((voter) => own.includes(voter) && !o.voted.includes(voter)),
  )
  if (!offer || !activeSeat) return null

  const name = playerNameFrom(names, offer.player)
  const wins = winsWithout(offer.player, activeSeat, players)
  const answer = async (accept: boolean) => {
    if (!(await answerForfeit(offer.player, accept)))
      useLiveToastStore.getState().push(['Your answer didn’t arrive. Try again.'])
  }
  const agree = async () => {
    const sure = await requestConfirm({
      title: `Let ${name} give up?`,
      detail: `${wins ? 'You win.' : 'All their pieces will be destroyed if most of you agree.'} You can’t undo this.`,
      confirmLabel: 'Agree',
      denyLabel: 'Back',
    })
    if (sure) await answer(true)
  }
  return {
    title: `${name} wants to give up`,
    sub: offer.voters.length > 1 ? `${offer.voted.length} of ${offer.voters.length} voted.` : '',
    buttons: (
      <>
        <Button onClick={() => void answer(false)}>Play on</Button>
        <Button primary onClick={() => void agree()}>
          Agree
        </Button>
      </>
    ),
  }
}
