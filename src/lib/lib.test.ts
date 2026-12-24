import { describe, expect, test } from 'bun:test'
import { BREATHS, EMPTY_BREATH, breathIndex, cueFor, guidedHold, isGone, stepBreath } from './breath'
import { orbRadius, halfHeight, wrapText } from './layout'
import { LINE_SETS } from './lines'
import { needsSupport } from './safety'
import { addStar, placeStar } from './sky'
import { pickTheme, THEMES } from './themes'

describe('breath', () => {
  test('guided mode finishes in about a minute and visits every line', () => {
    let breath = EMPTY_BREATH
    let holding = false
    let seconds = 0
    const seen = new Set<number>()
    while (!isGone(breath) && seconds < 200) {
      holding = guidedHold(breath, holding)
      breath = stepBreath(breath, 1 / 60, holding)
      if (cueFor(breath, holding) === 'out') seen.add(breathIndex(breath))
      seconds += 1 / 60
    }
    expect(seconds).toBeGreaterThan(58)
    expect(seconds).toBeLessThan(62)
    expect(seen.size).toBe(BREATHS)
  })

  test('holding forever never finishes, and neither does doing nothing', () => {
    let held = EMPTY_BREATH
    let idle = EMPTY_BREATH
    for (let i = 0; i < 10_000; i++) {
      held = stepBreath(held, 0.1, true)
      idle = stepBreath(idle, 0.1, false)
    }
    expect(held).toEqual({ charge: 1, progress: 0 })
    expect(cueFor(held, true)).toBe('full')
    expect(idle).toEqual(EMPTY_BREATH)
  })

  test('a short breath only lets go of a short breath', () => {
    let breath = stepBreath(EMPTY_BREATH, 2, true)
    breath = stepBreath(breath, 60, false)
    expect(breath.progress).toBeCloseTo(0.5 / BREATHS)
  })
})

test('every line set covers every breath', () => {
  for (const set of LINE_SETS) expect(set).toHaveLength(BREATHS)
})

describe('safety', () => {
  test.each([
    'I want to die',
    'i don’t want to live anymore',
    'thinking about killing myself',
    'I keep hurting myself',
    'everyone is better off without me',
  ])('flags %p', (text) => expect(needsSupport(text)).toBe(true))

  test.each([
    'this deadline is killing me',
    'I died of embarrassment in that meeting',
    'my dog might die',
    'want to end my contract',
    'too many things to finish this week',
  ])('ignores %p', (text) => expect(needsSupport(text)).toBe(false))
})

describe('sky', () => {
  test('stars stay on screen and clear of the orb', () => {
    for (let i = 0; i < 2000; i++) {
      const { x, y } = placeStar()
      expect(Math.abs(x)).toBeLessThanOrEqual(0.92)
      expect(Math.abs(y)).toBeLessThanOrEqual(0.9)
      expect((x / 0.55) ** 2 + (y / 0.7) ** 2).toBeGreaterThan(1)
    }
  })

  test('is capped', () => {
    let stars = [{ x: 0, y: 0 }]
    for (let i = 0; i < 500; i++) stars = addStar(stars, { x: 1, y: 1 })
    expect(stars).toHaveLength(400)
  })
})

describe('themes', () => {
  test('a refresh never repeats the last theme, and every other one can come up', () => {
    for (const { name } of THEMES) {
      const seen = new Set(Array.from({ length: 300 }, () => pickTheme(name).name))
      expect(seen.has(name)).toBe(false)
      expect(seen.size).toBe(THEMES.length - 1)
    }
  })
  test('a first visit, or an unknown saved name, can get any theme', () => {
    for (const previous of [null, 'gone']) {
      const seen = new Set(Array.from({ length: 300 }, () => pickTheme(previous).name))
      expect(seen.size).toBe(THEMES.length)
    }
  })
})

describe('layout', () => {
  test('orb fits a phone', () => {
    expect(orbRadius(390, 844)).toBeLessThan(halfHeight * (390 / 844))
  })
  test('wraps words and splits oversized ones', () => {
    const measure = (s: string) => s.length
    expect(wrapText('one two three', 7, measure)).toEqual(['one two', 'three'])
    expect(wrapText('a abcdefghij', 4, measure)).toEqual(['a', 'abcd', 'efgh', 'ij'])
  })
})
