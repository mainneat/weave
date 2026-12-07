import { describe, expect, it } from 'vitest'
import { buildOpenPlan } from '../src/core/engine'
import { basketChartStrategy, isDirectionalBasket, orientTradeStrategy, withBasketSide } from '../src/core/basketDirection'

const basket = { id: 'privacy', version: 1, name: 'Privacy', legs: [
  { coin: 'ZEC', side: 1 as const, weight: 0.6 }, { coin: 'XMR', side: 1 as const, weight: 0.4 },
] }

describe('thematic basket direction', () => {
  it('shorts every constituent at trade time without mutating the saved basket', () => {
    expect(isDirectionalBasket(basket)).toBe(true)
    const short = withBasketSide(basket, -1)
    expect(short.legs).toEqual([{ coin: 'ZEC', side: -1, weight: 0.6 }, { coin: 'XMR', side: -1, weight: 0.4 }])
    expect(withBasketSide(short, 1).legs).toEqual(basket.legs)
    expect(basket.legs.map(leg => leg.side)).toEqual([1, 1])
    const plan = buildOpenPlan(short, [
      { name: 'ZEC', assetId: 1, szDecimals: 2, maxLeverage: 5, price: 100, mark: 100, at: 1000 },
      { name: 'XMR', assetId: 2, szDecimals: 2, maxLeverage: 5, price: 50, mark: 50, at: 1000 },
    ], 1000, 0.005, 1000)
    expect(plan.legs.map(leg => [leg.coin, leg.side, leg.targetNotional])).toEqual([['ZEC', -1, 600], ['XMR', -1, 400]])
    expect(plan.net).toBe(-1000)
  })
  it('keeps a basket chart on its long reference while leaving relative pairs alone', () => {
    const short = withBasketSide(basket, -1)
    expect(basketChartStrategy(short).legs).toEqual(basket.legs)
    expect(basketChartStrategy(basket)).toBe(basket)
    expect(short.legs.map(leg => leg.side)).toEqual([-1, -1])
    const relative = { ...basket, legs: [{ ...basket.legs[0] }, { ...basket.legs[1], side: -1 as const }] }
    expect(basketChartStrategy(relative)).toBe(relative)
  })
  it('accepts a basket override from the trade request and rejects relative strategies or invalid overrides', () => {
    expect(orientTradeStrategy(basket, { basketSide: -1 }).legs.map(leg => leg.side)).toEqual([-1, -1])
    expect(orientTradeStrategy(basket, { basketSide: 1 })).toBe(basket)
    expect(() => orientTradeStrategy(basket, { basketSide: 0 })).toThrow(/basket direction/i)
    expect(() => orientTradeStrategy(basket, { basketSide: -1, longCoin: 'ZEC' })).toThrow(/direction/i)
    const relative = { ...basket, legs: [{ ...basket.legs[0] }, { ...basket.legs[1], side: -1 as const }] }
    expect(isDirectionalBasket(relative)).toBe(false)
    expect(() => withBasketSide(relative, -1)).toThrow(/basket/i)
    expect(() => orientTradeStrategy(relative, { basketSide: -1 })).toThrow(/basket/i)
  })
})
