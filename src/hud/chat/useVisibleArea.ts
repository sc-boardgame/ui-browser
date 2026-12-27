import { useEffect, useState } from 'react'

/** The part of the screen an on-screen keyboard leaves free, in px. */
export function useVisibleArea(): { top: number; height: number } {
  const [area, setArea] = useState(measure)
  useEffect(() => {
    const viewport = window.visualViewport
    const update = () =>
      setArea((before) => {
        const now = measure()
        return now.top === before.top && now.height === before.height ? before : now
      })
    update()
    window.addEventListener('resize', update)
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    return () => {
      window.removeEventListener('resize', update)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
    }
  }, [])
  return area
}

function measure() {
  const viewport = window.visualViewport
  return { top: viewport?.offsetTop ?? 0, height: viewport?.height ?? window.innerHeight }
}
