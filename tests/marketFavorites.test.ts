import { describe, expect, it } from 'vitest'
import type { Market } from '../src/core/engine'
import { marketSections, readMarketFavorites, toggleMarketFavorite } from '../src/ui/marketFavorites'

const market = (name: string, dex?: string): Market => ({ name, dex, assetId: 0, szDecimals: 2, maxLeverage: 10, price: 1, mark: 1, at: 0 })

describe('market favorites', () => {
  it('reads stored names defensively and toggles a market once', () => {
    expect(readMarketFavorites(['BTC', 'BTC', 12, '', 'xyz:ETH'])).toEqual(['BTC', 'xyz:ETH'])
    expect(readMarketFavorites('BTC')).toEqual([])
    expect(toggleMarketFavorite(['BTC'], 'ETH')).toEqual(['BTC', 'ETH'])
    expect(toggleMarketFavorite(['BTC', 'ETH'], 'BTC')).toEqual(['ETH'])
  })

  it('shows available favorites first without duplicating them in market groups', () => {
    const markets = [market('BTC'), market('ETH'), market('xyz:GOLD', 'xyz'), market('xyz:ETH', 'xyz')]
    const sections = marketSections(markets, ['xyz:ETH', 'BTC', 'DELISTED'])
    expect(sections.favorites.map(m => m.name)).toEqual(['BTC', 'xyz:ETH'])
    expect(sections.native.map(m => m.name)).toEqual(['ETH'])
    expect(sections.hip3.map(m => m.name)).toEqual(['xyz:GOLD'])
    expect(marketSections(markets, []).favorites).toEqual([])
    expect(marketSections(markets, ['BTC', 'xyz:ETH'], 'eth').favorites.map(m => m.name)).toEqual(['xyz:ETH'])
    expect(marketSections(markets, ['BTC', 'xyz:ETH'], 'eth').native.map(m => m.name)).toEqual(['ETH'])
    expect(marketSections(markets, ['BTC', 'xyz:ETH'], 'missing').hip3).toEqual([])
  })
})
