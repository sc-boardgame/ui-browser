/**
 * LiveHud — the live-mode DOM overlay host (hookup Phase 3, Streams C/D). Mounted once by
 * `HudOverlay` and active ONLY in live mode, so mock mode mounts nothing new (no listeners, no
 * overlays — byte-identical). Hosts the shared `CommandChooser` popover, the `LiveToasts` layer,
 * and (Iteration 6, Stream E) the bottom-centre `CommandsArea` strip, and installs the window
 * pointer tracker that anchors a chooser opened from a gesture (a unit-group drop) that carries no
 * coordinates of its own (`liveGestures.notePointer`).
 */
import { useEffect } from 'react'
import { useIsLiveMode } from '../liveReact'
import { notePointer } from '../liveGestures'
import { CommandChooser } from './CommandChooser'
import { LiveToasts } from './LiveToasts'
import { CommandsArea } from './CommandsArea'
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
      <LiveToasts />
      <CommandsArea />
    </div>
  )
}
