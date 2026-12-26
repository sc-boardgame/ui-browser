/**
 * `usePhoneViewport` — is the viewport phone-sized, as a live React value.
 *
 * ⚠️ THIS IS A DELIBERATE EXCEPTION TO THIS CODEBASE'S OWN RULE, and the exception is narrow.
 * `phoneCompaction.test.ts` states the rule plainly — *"CSS decides visibility, not React"* —
 * and it is right: a phone branch that hides, shrinks, re-flows or re-orders is a stylesheet's
 * job, it costs no re-render, and it cannot desynchronise from the media query it is written
 * against.
 *
 * The one thing CSS cannot do is REPARENT.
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
