import { describe, expect, it } from 'vitest'
import { orderTokenFaceStyle } from './orderTokenArt'

describe('orderTokenFaceStyle', () => {
  it('shows the leader’s own token, cut to its printed shape', () => {
    const build = orderTokenFaceStyle('/assets/heroes/aldaris.png', 'build')
    expect(build.backgroundImage).toBe('url(/assets/markers/orders/aldaris/build.jpg)')
    expect(build.clipPath).toMatch(/^polygon/)
    expect(orderTokenFaceStyle('/assets/heroes/aldaris.png', 'defend').clipPath).toBe('circle(50%)')
  })

  it('shows a special order’s golden token', () => {
    const build = orderTokenFaceStyle('/assets/heroes/aldaris.png', 'build', true)
    expect(build.backgroundImage).toBe('url(/assets/markers/orders/aldaris/buildgold.jpg)')
  })
})
