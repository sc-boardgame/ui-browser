import { describe, expect, it } from 'vitest'
import { withoutTrailingSlashes } from './url'

describe('withoutTrailingSlashes', () => {
  it.each([
    ['', ''],
    ['/', ''],
    ['https://example.com', 'https://example.com'],
    ['https://example.com/play//', 'https://example.com/play'],
  ])('%j → %j', (url, expected) => {
    expect(withoutTrailingSlashes(url)).toBe(expected)
  })
})
