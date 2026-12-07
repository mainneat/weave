import type { Strategy } from '../core/engine'

/** Display preferences for Home, kept apart from versioned strategy definitions. */
export interface LibraryPrefs { order: string[]; favorites: string[] }
export const EMPTY_PREFS: LibraryPrefs = { order: [], favorites: [] }

export function readPrefs(raw: unknown): LibraryPrefs {
  const value = raw as Partial<LibraryPrefs> | undefined
  const ids = (list: unknown) => Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === 'string'))] : []
  return { order: ids(value?.order), favorites: ids(value?.favorites) }
}

/**
 * Favorites first, then the saved order. Strategies not in the order yet (new ones) come
 * first among their group, newest kept as given.
 */
export function arrange(strategies: Strategy[], prefs: LibraryPrefs): Strategy[] {
  const rank = new Map(prefs.order.map((id, i) => [id, i]))
  const fav = new Set(prefs.favorites)
  const position = (s: Strategy) => rank.get(s.id) ?? -1
  return [...strategies].sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)) || position(a) - position(b))
}

/** Moves one strategy up or down among the ones shown together (a section), and records the full order. */
export function move(prefs: LibraryPrefs, shown: Strategy[], id: string, direction: -1 | 1): LibraryPrefs {
  const ids = shown.map(s => s.id)
  const from = ids.indexOf(id), to = from + direction
  if (from < 0 || to < 0 || to >= ids.length) return prefs
  ;[ids[from], ids[to]] = [ids[to], ids[from]]
  const rest = prefs.order.filter(existing => !ids.includes(existing))
  return { ...prefs, order: [...ids, ...rest] }
}

export function toggleFavorite(prefs: LibraryPrefs, id: string): LibraryPrefs {
  return { ...prefs, favorites: prefs.favorites.includes(id) ? prefs.favorites.filter(f => f !== id) : [...prefs.favorites, id] }
}

export function forget(prefs: LibraryPrefs, id: string): LibraryPrefs {
  return { order: prefs.order.filter(x => x !== id), favorites: prefs.favorites.filter(x => x !== id) }
}
