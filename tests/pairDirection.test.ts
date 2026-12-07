import { describe, expect, it } from 'vitest'
import { isDirectionalPair, withPairLong } from '../src/core/pairDirection'
import { buildOpenPlan } from '../src/core/engine'

const pair = { id: 'pair-1', version: 1, name: 'BTC/ETH', legs: [
  { coin: 'BTC', side: 1 as const, weight: 0.6 }, { coin: 'ETH', side: -1 as const, weight: 0.4 },
] }

describe('pair direction at trade time', () => {
  it('swaps long and short without changing the saved pair or market weights', () => {
    const trade = withPairLong(pair, 'ETH')
    expect(trade.name).toBe('ETH/BTC')
    expect(trade.legs).toEqual([{ coin: 'ETH', side: 1, weight: 0.4 }, { coin: 'BTC', side: -1, weight: 0.6 }])
    expect(pair.legs[0].side).toBe(1)
    expect(withPairLong(pair, 'BTC')).toBe(pair)
    const plan = buildOpenPlan(trade, [
      { name: 'BTC', assetId: 0, szDecimals: 2, maxLeverage: 20, price: 100, mark: 100, at: 1000 },
      { name: 'ETH', assetId: 1, szDecimals: 2, maxLeverage: 20, price: 50, mark: 50, at: 1000 },
    ], 1000, 0.005, 1000)
    expect(plan.legs.map(leg => [leg.coin, leg.side])).toEqual([['ETH', 1], ['BTC', -1]])
  })
  it('rejects a third asset and a basket so an override cannot change the saved market set', () => {
    expect(() => withPairLong(pair, 'SOL')).toThrow(/pair/i)
    expect(() => withPairLong({ ...pair, legs: [...pair.legs, { coin: 'SOL', side: -1, weight: 0.2 }] }, 'ETH')).toThrow(/pair/i)
  })
  it('leaves same-side two-leg strategies on their existing trade path', () => {
    expect(isDirectionalPair({ ...pair, legs: pair.legs.map(leg => ({ ...leg, side: 1 })) })).toBe(false)
    expect(isDirectionalPair({ ...pair, legs: pair.legs.map(leg => ({ ...leg, side: -1 })) })).toBe(false)
  })
})
