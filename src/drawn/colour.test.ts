import { describe, expect, it } from 'vitest'
import { hueOf, recolour, rgbOf, shiftHues } from './colour'

const pixels = (...colours: [number, number, number][]) =>
  new Uint8ClampedArray(colours.flatMap((rgb) => [...rgb, 200]))
const at = (data: Uint8ClampedArray, i: number) =>
  hueOf([data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!])

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

it.each([0, 45, 130, 215, 300])('goes to hue %i and back', (hue) => {
  const { hue: back, saturation } = hueOf(rgbOf(hue, 0.6, 200))
  expect(back).toBeCloseTo(hue)
  expect(saturation).toBeCloseTo(0.6)
})

describe('recolour', () => {
  it('gives the whole picture the asked hue and keeps light, dark and transparency', () => {
    const data = pixels([200, 80, 40], [100, 40, 20], [0, 0, 0])
    recolour(data, 215)
    expect(apart(at(data, 0).hue, 215)).toBeLessThan(3)
    expect(apart(at(data, 1).hue, 215)).toBeLessThan(3)
    expect(Math.max(data[0]!, data[1]!, data[2]!)).toBe(200)
    expect([...data.slice(8, 11)]).toEqual([0, 0, 0])
    expect(data[3]).toBe(200)
  })
  it('colours a grey picture too', () => {
    const data = pixels([150, 150, 150])
    recolour(data, 120)
    expect(at(data, 0).hue).toBeCloseTo(120, 0)
  })
  it('is an absolute hue: the same again changes nothing', () => {
    const data = pixels([200, 80, 40])
    recolour(data, 300)
    const once = [...data]
    recolour(data, 300)
    data.forEach((value, i) => expect(Math.abs(value - once[i]!)).toBeLessThanOrEqual(2))
  })
})

describe('shiftHues', () => {
  it('turns only the hues in the range', () => {
    const data = pixels(rgbOf(210, 0.8, 200), rgbOf(40, 0.8, 200), [90, 90, 90])
    const before = [...data]
    shiftHues(data, [190, 240], 90)
    expect(apart(at(data, 0).hue, 300)).toBeLessThan(2)
    expect([...data.slice(4)]).toEqual(before.slice(4))
  })
  it('knows a range across red, and leaves skipped pixels alone', () => {
    const data = pixels(rgbOf(5, 0.8, 200), rgbOf(355, 0.8, 200))
    const second = [...data.slice(4)]
    shiftHues(data, [340, 380], 100, (pixel) => pixel === 1)
    expect(apart(at(data, 0).hue, 105)).toBeLessThan(2)
    expect([...data.slice(4)]).toEqual(second)
  })
})
