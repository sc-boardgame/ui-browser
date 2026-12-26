/** LiveHud — the live-mode DOM overlay host (hookup Phase 3, Streams C/D). */
import { useEffect } from 'react'
import { useIsLiveMode } from '../liveReact'
import { notePointer } from '../liveGestures'
import { CommandChooser } from './CommandChooser'
import { LiveToasts } from './LiveToasts'
import { EventNotices } from './EventNotices'
import { CommandsArea } from './CommandsArea'
import { RetreatPicker } from './RetreatPicker'
import './LiveHud.css'

export function LiveHud() {
  const live = useIsLiveMode()

  useEffect(() => {
    if (!live) return
    const onPointer = (e: PointerEvent) => notePointer(e.clientX, e.clientY)
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [live])

  if (!live) return null

  return (
    <div className="live-hud-root">
      <CommandChooser />
      <RetreatPicker />
      <LiveToasts />
      {/* Top-right event narration — a sibling of the toasts above, not a variant: see
          `eventNotices.ts`'s header for the table of what each one answers. */}
      <EventNotices />
      <CommandsArea />
    </div>
  )
}
