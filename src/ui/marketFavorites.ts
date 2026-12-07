import type { Market } from '../core/engine'

/** Market names are stable across refreshes, including the DEX prefix on HIP-3 markets. */
export function readMarketFavorites(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((name): name is string => typeof name === 'string' && name.length > 0))] : []
}

export function toggleMarketFavorite(favorites: string[], name: string): string[] {
  return favorites.includes(name) ? favorites.filter(saved => saved !== name) : [...favorites, name]
}

export function marketSections(markets: Market[], favorites: string[], search = '') {
  const saved = new Set(favorites)
  const query = search.trim().toLowerCase()
  const visible = query ? markets.filter(market => market.name.toLowerCase().includes(query)) : markets
  return {
    favorites: visible.filter(market => saved.has(market.name)),
    native: visible.filter(market => !market.dex && !saved.has(market.name)),
    hip3: visible.filter(market => !!market.dex && !saved.has(market.name)),
  }
}
