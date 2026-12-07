import { describe, expect, it } from 'vitest'
import { arrange, forget, move, readPrefs, toggleFavorite, EMPTY_PREFS } from '../src/ui/library'
import type { Strategy } from '../src/core/engine'

const s = (id: string): Strategy => ({ id, version: 1, name: id, legs: [] })
const list = ['a', 'b', 'c', 'd'].map(s)

describe('Home library order', () => {
  it('keeps favorites first, then the saved order, with new strategies leading their group', () => {
    const prefs = { order: ['c', 'a', 'b'], favorites: ['b'] }
    expect(arrange(list, prefs).map(x => x.id)).toEqual(['b', 'd', 'c', 'a'])
    expect(arrange(list, EMPTY_PREFS).map(x => x.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('moves within the shown section and stops at its ends', () => {
    const shown = arrange(list, EMPTY_PREFS)
    expect(move(EMPTY_PREFS, shown, 'c', -1).order).toEqual(['a', 'c', 'b', 'd'])
    expect(move(EMPTY_PREFS, shown, 'a', -1)).toBe(EMPTY_PREFS)
    expect(move(EMPTY_PREFS, shown, 'd', 1)).toBe(EMPTY_PREFS)
    const moved = move({ order: ['x', 'a', 'b'], favorites: [] }, [s('a'), s('b')], 'b', -1)
    expect(moved.order).toEqual(['b', 'a', 'x'])
  })
  it('toggles favorites and forgets a deleted strategy', () => {
    const fav = toggleFavorite(EMPTY_PREFS, 'a')
    expect(fav.favorites).toEqual(['a'])
    expect(toggleFavorite(fav, 'a').favorites).toEqual([])
    expect(forget({ order: ['a', 'b'], favorites: ['a'] }, 'a')).toEqual({ order: ['b'], favorites: [] })
  })
  it('reads stored preferences defensively', () => {
    expect(readPrefs(undefined)).toEqual(EMPTY_PREFS)
    expect(readPrefs({ order: ['a', 'a', 3], favorites: 'x' })).toEqual({ order: ['a'], favorites: [] })
  })
})
