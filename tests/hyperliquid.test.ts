import { describe, expect, it, vi } from 'vitest'
import { loadAllPerpMarkets, loadPositionRisks, parseNativeMarkets, parsePerpDexs, parseDexMarkets, parseCandles, parseAccountConflicts, mergeCandles } from '../src/core/hyperliquid'

describe('Hyperliquid parsing', () => {
  it('uses native perp metadata order as asset IDs and excludes delisted assets', () => {
    const rows = parseNativeMarkets([{ universe: [{ name: 'BTC', szDecimals: 5, maxLeverage: 40 }, { name: 'OLD', szDecimals: 2, maxLeverage: 5, isDelisted: true }, { name: 'ETH', szDecimals: 4, maxLeverage: 25 }] }, [{ midPx: '100', markPx: '101' }, { midPx: '1', markPx: '1' }, { midPx: '20', markPx: '21' }]], 1000)
    expect(rows.map(x => [x.name, x.assetId])).toEqual([['BTC', 0], ['ETH', 2]])
  })
  it('keeps perp DEX indexes and parses HIP-3 asset IDs without dropping prefixed coins', () => {
    const dexs = parsePerpDexs([null, { name: 'xyz' }, { name: 'cash' }])
    expect(dexs).toEqual([{ name: 'xyz', index: 1 }, { name: 'cash', index: 2 }])
    const rows = parseDexMarkets([{ collateralToken: 0, universe: [
      { name: 'xyz:AAPL', szDecimals: 2, maxLeverage: 20 },
      { name: 'xyz:HALTED', szDecimals: 2, maxLeverage: 5, isDelisted: true },
      { name: 'xyz:GOLD', szDecimals: 3, maxLeverage: 20 },
    ] }, [{ midPx: '150', markPx: '151' }, null, { midPx: null, markPx: '3000' }]], 1000, dexs[0])
    expect(rows.map(row => [row.name, row.assetId, row.dex, row.collateralToken, row.price])).toEqual([
      ['xyz:AAPL', 110000, 'xyz', 0, 150],
      ['xyz:GOLD', 110002, 'xyz', 0, 3000],
    ])
  })
  it('loads the native venue and every listed HIP-3 DEX', async () => {
    const requests: string[] = []
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { type: string; dex?: string }
      requests.push(`${body.type}:${body.dex ?? ''}`)
      const markets = body.type === 'perpDexs' ? [null, { name: 'xyz' }, { name: 'cash' }]
        : body.dex === 'xyz' ? [{ collateralToken: 0, universe: [{ name: 'xyz:AAPL', szDecimals: 2, maxLeverage: 20 }] }, [{ midPx: '100', markPx: '101' }]]
        : body.dex === 'cash' ? [{ collateralToken: 1, universe: [{ name: 'cash:GOLD', szDecimals: 3, maxLeverage: 10 }] }, [{ midPx: '3000', markPx: '3001' }]]
        : [{ universe: [{ name: 'BTC', szDecimals: 5, maxLeverage: 40 }] }, [{ midPx: '60000', markPx: '60001' }]]
      return { ok: true, json: async () => markets } as Response
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const markets = await loadAllPerpMarkets('mainnet')
      expect(requests.sort()).toEqual(['metaAndAssetCtxs:', 'metaAndAssetCtxs:cash', 'metaAndAssetCtxs:xyz', 'perpDexs:'])
      expect(markets.map(market => [market.name, market.assetId])).toEqual([['BTC', 0], ['xyz:AAPL', 110000], ['cash:GOLD', 120000]])
      expect(markets[2].collateralToken).toBe(1)
    } finally { vi.unstubAllGlobals() }
  })
  it('rejects bad candles and deduplicates timestamps', () => {
    expect(parseCandles([{ t: 1, c: '10' }, { t: 1, c: '11' }, { t: 2, c: '0' }, { t: 3, c: 'x' }])).toEqual([{ t: 1, c: 11 }])
  })
  it('replaces forming candles by timestamp and keeps history ordered', () => {
    expect(mergeCandles([{t:1,c:10},{t:2,c:20}], [{t:2,c:21},{t:3,c:30}])).toEqual([{t:1,c:10},{t:2,c:21},{t:3,c:30}])
  })
  it('reports exposure and open order conflicts for requested legs', () => {
    const state = { assetPositions: [{ position: { coin: 'BTC', szi: '0.1' } }] }
    const orders = [{ coin: 'ETH', sz: '1' }]
    expect(parseAccountConflicts(['BTC', 'ETH', 'SOL'], state, orders)).toEqual(['BTC: existing position', 'ETH: open order'])
  })
  it('reads exchange entry and liquidation prices for native and HIP-3 legs', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { type: string; dex?: string }
      requests.push(`${body.type}:${body.dex ?? ''}`)
      return { ok: true, json: async () => ({ assetPositions: [{ position: body.dex
        ? { coin: 'GOLD', szi: '-2', entryPx: '3000', liquidationPx: null }
        : { coin: 'BTC', szi: '0.5', entryPx: '100000', liquidationPx: '76000' } }] }) } as Response
    }))
    try {
      expect(await loadPositionRisks('mainnet', '0xabc', ['BTC', 'xyz:GOLD'])).toEqual([
        { coin: 'BTC', size: 0.5, entry: 100000, liquidation: 76000 },
        { coin: 'xyz:GOLD', size: -2, entry: 3000, liquidation: null },
      ])
      expect(requests).toEqual(['clearinghouseState:', 'clearinghouseState:xyz'])
    } finally { vi.unstubAllGlobals() }
  })
})
