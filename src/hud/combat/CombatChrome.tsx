import { useRef } from 'react'
import type { CSSProperties } from 'react'
import { isPhoneSizedViewport } from '../common/phoneViewport'
import { useWindowSize } from '../common/useWindowSize'
import { useCombatStore } from '../../state/combatStore'
import { COMBAT_HAND_RESERVE_CSS } from './combatHandConfig'
import { combatHandStrip } from './combatHandStrip'
import type { CombatSide } from './combatTypes'
import { CombatBoard } from './CombatBoard'
import { CombatCardPreview } from './CombatCardPreview'
import { useReplayMode } from '../../state/replayMode'
import { CombatCommands } from './CombatCommands'
import { CombatReplayLine } from './CombatReplayLine'
import { CombatHands } from './CombatHands'
import { CombatHeader } from './CombatHeader'
import { CombatPanRail } from './CombatPanRail'
import { CombatSkirmishList } from './CombatSkirmishList'
import { CombatStagingArea } from './CombatStagingArea'
import { CombatStartOfBattleAbilities } from './CombatStartOfBattleAbilities'
import { useCombatStage } from './useCombatFocus'

const SIDES: readonly CombatSide[] = ['opponent', 'viewer']

export interface CombatChromeProps {
  panLimit: number
  concluded: boolean
}

/** Everything of the battle window that is not the 3D field. The empty stretches let presses
 *  through to the field behind. */
export function CombatChrome({ panLimit, concluded }: CombatChromeProps) {
  const field = useRef<HTMLDivElement | null>(null)
  useCombatStage(field)
  const replay = useReplayMode((s) => s.on)
  const { width, height } = useWindowSize()
  const cards = useCombatStore((s) => s.hands.viewer.length)
  const handReserve = isPhoneSizedViewport(width, height)
    ? `${combatHandStrip(cards, width, height)?.total ?? 0}px`
    : COMBAT_HAND_RESERVE_CSS
  return (
    <div className="hud-combat__chrome">
      <div className="hud-combat__header">
        <CombatHeader />
      </div>
      <div className="hud-combat__main">
        <CombatSkirmishList concluded={concluded} />
        <div className="hud-combat__body">
          <div className="hud-combat__staging">
            {SIDES.map((side) => (
              <CombatStagingArea key={side} side={side} />
            ))}
          </div>
          <div className="hud-combat__field" ref={field}>
            <CombatPanRail limit={panLimit} />
          </div>
          <CombatBoard concluded={concluded} />
        </div>
      </div>
      <div
        className="hud-combat__hands"
        style={{ '--combat-hand-w': handReserve } as CSSProperties}
      >
        {replay ? <CombatReplayLine /> : <CombatCommands concluded={concluded} />}
        <CombatHands />
      </div>
      <CombatCardPreview />
      <CombatStartOfBattleAbilities />
    </div>
  )
}
