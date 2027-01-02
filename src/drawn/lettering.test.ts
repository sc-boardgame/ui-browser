import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeBrowser } from './__fixtures__/fakeCanvas'
import { contextOf, newCanvas } from './colour'
import { startRows } from './drawCards'
import {
  drawBody,
  drawNarrow,
  drawNumber,
  drawTitle,
  paragraphsOf,
  runsOf,
  splitInTwo,
} from './lettering'

const plain = (rows: string[]) => rows.map((row) => row.replaceAll('\u00a0', ' '))

describe('paragraphs of a card text', () => {
  it('sets the two halves of a choice apart', () => {
    expect(plain(paragraphsOf('Gain 1 mineral. OR Gain 1 gas.'))).toEqual([
      'Gain 1 mineral.',
      'OR',
      'Gain 1 gas.',
    ])
  })
  it('sets the opening line apart', () => {
    expect(plain(paragraphsOf('Place in your play area. Your workers sing.'))).toEqual([
      'Place in your play area.',
      'Your workers sing.',
    ])
    expect(plain(paragraphsOf('Special Victory: You have a moon.'))).toEqual([
      'Special Victory',
      'You have a moon.',
    ])
  })
  it('takes any number of spaces around the OR', () => {
    expect(paragraphsOf('Draw a card.   OR  Gain nothing.')).toEqual([
      'Draw a card.',
      'OR',
      'Gain nothing.',
    ])
  })
  it('is nothing for an empty text', () => expect(paragraphsOf('')).toEqual([]))
  it('keeps a number with its noun', () => {
    expect(paragraphsOf('Draw 2 cards')).toEqual(['Draw 2\u00a0cards'])
  })
})

describe('runs of a paragraph', () => {
  it('prints keywords bold and the time of an effect italic', () => {
    expect(runsOf('At the start of a battle: Gain Cloaking now')).toEqual([
      { text: 'At the start of a battle:', style: 'italic 400' },
      { text: ' Gain ', style: '400' },
      { text: 'Cloaking', style: '700' },
      { text: ' now', style: '400' },
    ])
  })
  it('never loses a letter', () => {
    const text = 'Ground Splash Damage. Sacrifice 1 unit during a battle: Detector OR nothing.'
    expect(
      runsOf(text)
        .map((run) => run.text)
        .join(''),
    ).toBe(text)
  })
})

it('splits a long name where its two rows come out most even', () => {
  const letters = (row: string) => row.length
  expect(splitInTwo('The Sons Of The Moon', letters)).toEqual(['The Sons', 'Of The Moon'])
  expect(splitInTwo('Moon', letters)).toEqual(['Moon'])
})

it('joins what a faction starts with into rows', () => {
  expect(startRows(['2 Marines', '1 Firebat', '1 Transport', '7 Workers'])).toEqual([
    '2 Marines, 1 Firebat,',
    '1 Transport, 7 Workers',
  ])
  expect(startRows([])).toEqual([])
})

describe('on a canvas', () => {
  beforeEach(() => void fakeBrowser())
  afterEach(() => void vi.unstubAllGlobals())
  const box = { left: 84, top: 361, right: 454, bottom: 727 }

  it.each([1, 8, 60])('a text of %i sentences stays in its box', (sentences) => {
    const canvas = newCanvas(300, 300)
    drawBody(contextOf(canvas), 'Your units may move twice. '.repeat(sentences), box, 28)
    const words = callsOf(canvas).filter(({ name }) => name === 'fillText')
    expect(words.length).toBeGreaterThan(sentences)
    for (const { args, font } of words) {
      const [text, x, y] = args as [string, number, number]
      const size = Number(/(\d+)px/.exec(font)![1])
      expect(size).toBeLessThanOrEqual(28)
      expect(x).toBeGreaterThanOrEqual(box.left)
      expect(x + (text.length * size) / 2).toBeLessThanOrEqual(box.right + 0.01)
      expect(y).toBeLessThanOrEqual(box.bottom)
      expect(y - size).toBeGreaterThanOrEqual(box.top)
    }
  })

  it('a word wider than the box makes the whole text smaller', () => {
    const canvas = newCanvas(300, 300)
    const word = 'Übergrößenträgerpanzerwagen12'
    drawBody(contextOf(canvas), `Gain 9 free ${word}.`, box, 28)
    const drawn = callsOf(canvas).find(({ args }) => String(args[0]).startsWith(word))!
    const size = Number(/(\d+)px/.exec(drawn.font)![1])
    const [text, x] = drawn.args as [string, number]
    expect(size).toBeLessThan(28)
    expect(x).toBeGreaterThanOrEqual(box.left)
    expect(x + (text.length * size) / 2).toBeLessThanOrEqual(box.right + 0.01)
  })

  it('the outline of a long title gets thinner with its letters', () => {
    const look = { x: 0, y: 0, maxWidth: 100, size: 30, lines: 1 as const }
    const outline = { colour: '#000', width: 9 }
    const canvas = newCanvas(300, 300)
    const c = contextOf(canvas)
    const widths: number[] = []
    const seen = new Proxy(c, {
      get: (target, name) => Reflect.get(target, name),
      set: (target, name, value) => {
        if (name === 'lineWidth') widths.push(value as number)
        return Reflect.set(target, name, value)
      },
    })
    drawTitle(seen, 'IO', { ...look, outline })
    expect(Math.max(...widths)).toBeCloseTo(9)
    widths.length = 0
    drawTitle(seen, 'A planet with a very long name', { ...look, outline })
    expect(Math.max(...widths)).toBeLessThan(3)
  })

  it('a long unit name gets smaller letters', () => {
    const canvas = newCanvas(300, 300)
    const at = { x: 0, y: 0, size: 20, maxWidth: 100, fill: '#000' }
    drawNarrow(contextOf(canvas), 'A Very Long Unit Name', at)
    expect(Number(/([\d.]+)px/.exec(callsOf(canvas).at(-1)!.font)![1])).toBeLessThan(10)
  })

  it('a number is drawn with the printed digits', () => {
    const canvas = newCanvas(300, 300)
    const look = { x: 0, y: 0, size: 20, fill: '#000', outline: { colour: '#fff', width: 2 } }
    drawNumber(contextOf(canvas), 10, look)
    expect(callsOf(canvas).find(({ name }) => name === 'fillText')!.args[0]).toBe('IO')
  })
})
