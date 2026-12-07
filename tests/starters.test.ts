import { describe, expect, it } from 'vitest'
import type { Market } from '../src/core/engine'
import { starterStrategies } from '../src/ui/starters'

const market = (name: string): Market => ({ name, assetId: 0, szDecimals: 2, maxLeverage: 3, price: 10, mark: 10, at: 1 })
const researchedMarkets = [
  'BTC', 'ETH', 'SOL', 'HYPE', 'LIT', 'io:PRL', 'TAO', 'AAVE', 'UNI', 'ZEC', 'XMR', 'NEAR', 'SUI', 'AVAX',
  'LINK', 'ZRO', 'VVV', 'ENA', 'DOGE', 'kPEPE', 'FARTCOIN', 'CRV',
  'xyz:XYZ100', 'xyz:SP500', 'xyz:NVDA', 'xyz:AMD', 'xyz:GOOGL', 'xyz:META', 'xyz:GOLD', 'xyz:SILVER',
  'xyz:BRENTOIL', 'xyz:CL', 'xyz:CRWV', 'xyz:NBIS', 'xyz:COIN', 'xyz:HOOD', 'xyz:AAPL', 'xyz:MSFT',
  'xyz:AMZN', 'xyz:TSM', 'xyz:MU', 'xyz:ORCL', 'xyz:MSTR',
].map(market)
const expandedMarkets = [...researchedMarkets, ...[
  'BNB', 'ARB', 'OP', 'STRK', 'XRP', 'LTC', 'BCH', 'JUP', 'JTO', 'PYTH',
  'xyz:TSLA', 'xyz:PLTR', 'xyz:SMH', 'xyz:XLE', 'xyz:AVGO', 'xyz:SKHX', 'xyz:SMSN', 'xyz:CRCL',
  'xyz:EWY', 'xyz:EWJ', 'xyz:COPPER', 'xyz:PLATINUM', 'xyz:NATGAS',
].map(market)]

describe('starter pairs and baskets', () => {
  it('includes the requested relative-value pairs and uses the HIP-3 Pearl identifier', () => {
    const rows = starterStrategies(['BTC', 'ETH', 'SOL', 'HYPE', 'LIT', 'io:PRL'].map(market))
    expect(rows.filter(row => row.category === 'Pairs').map(row => row.name)).toEqual(expect.arrayContaining(['BTC/ETH', 'BTC/SOL', 'ETH/SOL', 'HYPE/BTC', 'HYPE/LIT', 'PRL/BTC']))
    expect(rows.find(row => row.name === 'PRL/BTC')?.legs.map(leg => leg.coin)).toEqual(['io:PRL', 'BTC'])
  })

  it('only offers complete live templates across crypto, HIP-3 and mixed baskets', () => {
    const names = ['BTC', 'ETH', 'HYPE', 'LIT', 'VVV', 'TAO', 'xyz:NVDA', 'xyz:AMD', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:META']
    const rows = starterStrategies(names.map(market))
    expect(rows.map(row => row.category)).toEqual(expect.arrayContaining(['Crypto baskets', 'HIP-3 baskets', 'Mixed baskets']))
    for (const row of rows) {
      expect(row.legs.every(leg => names.includes(leg.coin))).toBe(true)
      expect(row.legs.reduce((sum, leg) => sum + leg.weight, 0)).toBeCloseTo(1)
      expect(new Set(row.legs.map(leg => leg.coin)).size).toBe(row.legs.length)
      if (row.category === 'Pairs' || row.category === 'Relative baskets')
        expect(row.legs.some(leg => leg.side === 1) && row.legs.some(leg => leg.side === -1)).toBe(true)
      else expect(row.legs.every(leg => leg.side === 1)).toBe(true)
    }
    expect(starterStrategies([market('BTC'), market('io:PRL')]).every(row => row.legs.every(leg => ['BTC', 'io:PRL'].includes(leg.coin)))).toBe(true)
  })

  it('offers a researched universe across crypto, TradFi and cross-asset comparisons', () => {
    const rows = starterStrategies(researchedMarkets)
    expect(rows.length).toBeGreaterThanOrEqual(40)
    expect(new Set(rows.map(row => row.id)).size).toBe(rows.length)
    const names = new Set(rows.map(row => row.name))
    for (const name of [
      'ZEC/XMR', 'SOL/SUI', 'LINK/ZRO', 'VVV/TAO', 'XYZ100/SP500', 'NVDA/AMD', 'GOLD/SILVER',
      'BRENTOIL/CL', 'MSTR/BTC', 'BTC/GOLD', 'Perp DEX / majors', 'Privacy / majors',
      'DeFi / majors', 'Infra / majors', 'Majors / alt L1', 'AI crypto / majors', 'Memes / majors',
      'AI compute / platforms', 'Metals / oil', 'AI cloud / hyperscalers', 'Crypto venues / equities',
      'Crypto majors / US indices',
    ]) expect(names.has(name), name).toBe(true)
    expect(names.has('NVDA/TSLA')).toBe(false)
    expect(names.has('Pearl + HYPE / BTC + NVDA')).toBe(false)
    expect(rows.every(row => row.legs.every(leg => leg.coin !== 'RENDER' && leg.coin !== 'xyz:SNDK'))).toBe(true)
  })

  it('uses distinct, balanced legs and no inverse duplicate basket', () => {
    const rows = starterStrategies(researchedMarkets)
    const signatures = new Set<string>()
    for (const row of rows) {
      expect(row.legs.length).toBeGreaterThanOrEqual(2)
      expect(row.legs.length).toBeLessThanOrEqual(8)
      expect(new Set(row.legs.map(leg => leg.coin)).size).toBe(row.legs.length)
      expect(row.legs.reduce((sum, leg) => sum + leg.weight, 0)).toBeCloseTo(1)
      if (row.category !== 'Pairs' && row.category !== 'Relative baskets') {
        expect(row.legs.every(leg => leg.side === 1)).toBe(true)
        continue
      }
      expect(row.legs.filter(leg => leg.side === 1).reduce((sum, leg) => sum + leg.weight, 0)).toBeCloseTo(0.5)
      expect(row.legs.filter(leg => leg.side === -1).reduce((sum, leg) => sum + leg.weight, 0)).toBeCloseTo(0.5)
      if (row.category === 'Pairs') continue
      const long = row.legs.filter(leg => leg.side === 1).map(leg => leg.coin).sort().join(',')
      const short = row.legs.filter(leg => leg.side === -1).map(leg => leg.coin).sort().join(',')
      expect(signatures.has(`${short}|${long}`), row.name).toBe(false)
      signatures.add(`${long}|${short}`)
    }
  })

  it('labels the actual perp contracts and keeps the semiconductor supply basket focused', () => {
    const rows = starterStrategies(researchedMarkets)
    expect(rows.find(row => row.name === 'MSTR/BTC')?.theme).toBe('Treasury equity / Bitcoin')
    expect(rows.find(row => row.name === 'Memes / majors')?.theme).toContain('kPEPE')
    expect(rows.find(row => row.name === 'Chip supply / designers')?.legs.map(leg => leg.coin)).toEqual(['xyz:TSM', 'xyz:MU', 'xyz:NVDA', 'xyz:AMD'])
  })
  it('gives revised leg sets new IDs so existing favorites keep their original meaning', () => {
    const rows = starterStrategies(researchedMarkets)
    for (const [name, id] of [
      ['Majors / alt L1', 'starter-crypto-majors-alt-l1'],
      ['AI crypto / majors', 'starter-crypto-ai-core-majors'],
      ['AI compute / platforms', 'starter-hip3-ai-compute-platforms'],
      ['AI crypto / semis', 'starter-mixed-ai-crypto-semis'],
    ]) expect(rows.find(row => row.name === name)?.id).toBe(id)
  })
  it('offers standalone longable baskets across crypto, HIP-3 and mixed themes', () => {
    const rows = starterStrategies(researchedMarkets)
    for (const [name, category, coins] of [
      ['Perp DEX', 'Crypto baskets', ['HYPE', 'LIT']],
      ['Privacy', 'Crypto baskets', ['ZEC', 'XMR']],
      ['DeFi', 'Crypto baskets', ['AAVE', 'UNI', 'ENA', 'CRV']],
      ['Infrastructure', 'Crypto baskets', ['LINK', 'ZRO']],
      ['Layer 1', 'Crypto baskets', ['ETH', 'SOL', 'NEAR', 'SUI', 'AVAX']],
      ['AI crypto', 'Crypto baskets', ['VVV', 'TAO', 'io:PRL']],
      ['Memecoins', 'Crypto baskets', ['DOGE', 'kPEPE', 'FARTCOIN']],
      ['Crypto majors', 'Crypto baskets', ['BTC', 'ETH', 'SOL']],
      ['US megacaps', 'HIP-3 baskets', ['xyz:AAPL', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:META', 'xyz:AMZN']],
      ['Semiconductors', 'HIP-3 baskets', ['xyz:NVDA', 'xyz:AMD', 'xyz:TSM', 'xyz:MU']],
      ['AI cloud', 'HIP-3 baskets', ['xyz:CRWV', 'xyz:NBIS', 'xyz:MSFT', 'xyz:AMZN']],
      ['Ad platforms', 'HIP-3 baskets', ['xyz:GOOGL', 'xyz:META']],
      ['Crypto equities', 'HIP-3 baskets', ['xyz:COIN', 'xyz:HOOD', 'xyz:MSTR']],
      ['Precious metals', 'HIP-3 baskets', ['xyz:GOLD', 'xyz:SILVER']],
      ['Oil', 'HIP-3 baskets', ['xyz:CL', 'xyz:BRENTOIL']],
      ['US indices', 'HIP-3 baskets', ['xyz:XYZ100', 'xyz:SP500']],
      ['Crypto trading venues', 'Mixed baskets', ['HYPE', 'LIT', 'xyz:COIN', 'xyz:HOOD']],
      ['AI compute', 'Mixed baskets', ['VVV', 'TAO', 'xyz:NVDA', 'xyz:AMD']],
    ] as const) {
      const row = rows.find(row => row.name === name && row.category === category)
      expect(row?.legs.map(leg => leg.coin), name).toEqual(coins)
      expect(row?.legs.every(leg => leg.side === 1), name).toBe(true)
      expect(row?.legs.reduce((sum, leg) => sum + leg.weight, 0), name).toBeCloseTo(1)
    }
    expect(rows.filter(row => row.category === 'Relative baskets')).toHaveLength(21)
  })
  it('adds the December catalog when its markets are live, with balanced and distinct legs', () => {
    const rows = starterStrategies(expandedMarkets)
    expect(new Set(rows.map(row => row.id)).size).toBe(rows.length)
    const names = new Set(rows.map(row => row.name))
    for (const name of ['HYPE/SOL', 'ARB/OP', 'TSLA/XYZ100', 'NVDA/AVGO', 'COPPER/GOLD', 'Magnificent 7', 'Memory', 'Energy',
      'Payments / legacy L1', 'L2 / ETH', 'Mag7 / SP500', 'Semis / Nasdaq', 'Crypto equities / BTC']) expect(names.has(name), name).toBe(true)
    for (const row of rows) {
      expect(row.legs.length).toBeLessThanOrEqual(8)
      expect(new Set(row.legs.map(leg => leg.coin)).size).toBe(row.legs.length)
      expect(row.legs.reduce((sum, leg) => sum + leg.weight, 0)).toBeCloseTo(1)
    }
    expect(rows.filter(row => row.category === 'Relative baskets')).toHaveLength(25)
  })
})
