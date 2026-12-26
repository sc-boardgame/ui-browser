/**
 * <ContextMenuSuppressor/> — the DOM half of "no long-press menu on Android".
 *
 * The policy is scoped to the app subtree, but the *listener* is not: a `contextmenu` raised
 * inside a React portal (`hud/common/PopLayer.tsx` mounts into `#app-root`, but nothing stops a
 * future portal choosing `document.body`) still bubbles to the document, and
 * `suppressesContextMenu` re-checks ancestry per event anyway, so the document is both the
 * simplest mount point and the one that cannot miss an event.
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
