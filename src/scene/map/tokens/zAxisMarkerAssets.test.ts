import { describe, it, expect } from 'vitest'
import { zAxisColorArt } from './zAxisMarkerAssets'

describe('zAxisColorArt', () => {
  it('resolves the public path for each of the six shipped colors', () => {
    expect(zAxisColorArt('yellow')).toBe('/assets/markers/planetary/z-axis/yellow.jpg')
    expect(zAxisColorArt('blue')).toBe('/assets/markers/planetary/z-axis/blue.jpg')
    expect(zAxisColorArt('green')).toBe('/assets/markers/planetary/z-axis/green.jpg')
    expect(zAxisColorArt('orange')).toBe('/assets/markers/planetary/z-axis/orange.jpg')
    expect(zAxisColorArt('purple')).toBe('/assets/markers/planetary/z-axis/purple.jpg')
    expect(zAxisColorArt('white')).toBe('/assets/markers/planetary/z-axis/white.jpg')
  })

  it('never uses the source directory\'s "pueple" typo', () => {
    expect(zAxisColorArt('purple')).not.toContain('pueple')
  })
})
