/**
 * <ContextMenuSuppressor/> — the DOM half of "no long-press menu on Android". Renders nothing and
 * installs exactly one listener; every decision it makes is
 * `src/platform/contextMenuPolicy.ts`'s, whose header explains WHY a CSS property cannot do this
 * job on Blink and what the two carve-outs are.
 *
 * Mounted in `App.tsx` beside `<UiScale/>`/`<FullscreenGesture/>`, the same render-nothing-effect
 * idiom those two use.
 *
 * **One listener, on `document`, not on `#app-root`.** The policy is scoped to the app subtree, but
 * the *listener* is not: a `contextmenu` raised inside a React portal (`hud/common/PopLayer.tsx`
 * mounts into `#app-root`, but nothing stops a future portal choosing `document.body`) still
 * bubbles to the document, and `suppressesContextMenu` re-checks ancestry per event anyway, so the
 * document is both the simplest mount point and the one that cannot miss an event. Not capturing:
 * an element that wants its own menu behaviour should be able to stop the event before this sees
 * it, and the map canvas's own handler (`scene/controls/usePanZoom.ts`) already cancels the event
 * before it gets here.
 */
import { useEffect } from 'react'
import { suppressesContextMenu } from '../platform/contextMenuPolicy'

export function ContextMenuSuppressor() {
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (suppressesContextMenu(e.target)) e.preventDefault()
    }
    document.addEventListener('contextmenu', onContextMenu)
    return () => document.removeEventListener('contextmenu', onContextMenu)
  }, [])

  return null
}
