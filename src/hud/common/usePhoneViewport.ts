/**
 * [Iteration 16 follow-up] `usePhoneViewport()` — is the viewport phone-sized, as a live React value.
 *
 * ⚠️ THIS IS A DELIBERATE EXCEPTION TO THIS CODEBASE'S OWN RULE, and the exception is narrow.
 * `phoneCompaction.test.ts` states the rule plainly — *"CSS decides visibility, not React"* — and it
 * is right: a phone branch that hides, shrinks, re-flows or re-orders is a stylesheet's job, it
 * costs no re-render, and it cannot desynchronise from the media query it is written against.
 *
 * The one thing CSS cannot do is REPARENT. `hud/left/PlayerCard.tsx` needs the conquest and order
 * markers to sit in the top strip beside the hero on a desktop card, and inside the body on the
 * SAME FLEX LINE as the player's name on a phone — so that a longer name pushes them right, which is
 * the maintainer's explicit requirement. Those are two different flex containers. No `order`,
 * `display` or `position` value moves a node from one into the other, and faking it with absolute
 * positioning gives up exactly the property that was asked for (following the name's width).
 *
 * So: a media-query subscription, used for that one decision. `PHONE_MEDIA_QUERY` is imported rather
 * than retyped, so this hook and every phone stylesheet agree about the threshold by construction —
 * which is the same guarantee `phoneViewport.test.ts`'s sweep gives the stylesheets.
 *
 * Returns `false` where `matchMedia` does not exist (SSR, older jsdom). That is the desktop layout,
 * which is the correct thing to render when the question cannot be asked — the same never-pretend-a-
 * capability rule `platform/mobilePwa.ts` follows.
 */
import { useEffect, useState } from 'react'
import { PHONE_MEDIA_QUERY } from './phoneViewport'

export function usePhoneViewport(): boolean {
  const [isPhone, setIsPhone] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia(PHONE_MEDIA_QUERY).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(PHONE_MEDIA_QUERY)
    const onChange = () => setIsPhone(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  return isPhone
}
