/**
 * The live viewport size, as React state — the small `resize` subscription `BottomHud.tsx`/
 * `CardHand.tsx` each carry inline, extracted for the Setup picker's card sizing
 * (`hud/setup/leadershipCardSizes.ts` is a pure function of `(vw, vh)`, like `bottomCardSizes.ts`;
 * this is the one place the two numbers come from). Desktop-reference defaults where `window`
 * does not exist (SSR, a test that never resizes), matching those two call sites.
 */
import { useEffect, useState } from 'react'

export interface ViewportSize {
  width: number
  height: number
}

function read(): ViewportSize {
  if (typeof window === 'undefined') return { width: 1280, height: 720 }
  return { width: window.innerWidth, height: window.innerHeight }
}

export function useViewportSize(): ViewportSize {
  const [size, setSize] = useState<ViewportSize>(read)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setSize(read())
    onResize()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])
  return size
}
