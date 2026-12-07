import { describe, expect, it } from 'vitest'
import { encode } from '@msgpack/msgpack'
import { agentSetAbstractionAction, proportionalLeverage, basketLeverageCeiling, capacityAtLeverage, estimateBasketMargin, needsLeverageUpdate, parseExchangeAck, planLeverage, updateLeverageAction, validateLeverageTarget } from '../src/core/leverage'

describe('basket leverage', () => {
  it('gives every leg the same share of its own max, set on the highest-max asset', () => {
    // 20x on BTC (40x max) is 50%: the 3x-max asset gets 1.5x, rounded down to 1x.
    const plan = planLeverage(20, [{ coin: 'BTC', maxLeverage: 40 }, { coin: 'PEARL', maxLeverage: 3 }])
    expect(plan).toEqual({ target: 20, ceiling: 40, legs: [
      { coin: 'BTC', leverage: 20, max: 40, cross: true },
      { coin: 'PEARL', leverage: 1, max: 3, cross: true },
    ] })
    expect(planLeverage(40, [{ coin: 'BTC', maxLeverage: 40 }, { coin: 'PEARL', maxLeverage: 3 }]).legs.map(l => l.leverage)).toEqual([40, 3])
    expect(planLeverage(30, [{ coin: 'BTC', maxLeverage: 40 }, { coin: 'ETH', maxLeverage: 25 }, { coin: 'HYPE', maxLeverage: 10 }]).legs.map(l => l.leverage)).toEqual([30, 18, 7])
  })
  it('keeps isolated-only HIP-3 legs isolated and the rest cross', () => {
    const plan = planLeverage(10, [{ coin: 'BTC', maxLeverage: 40 }, { coin: 'xyz:NVDA', maxLeverage: 20, isolatedOnly: true }])
    expect(plan.legs.map(l => [l.coin, l.leverage, l.cross])).toEqual([['BTC', 10, true], ['xyz:NVDA', 5, false]])
  })
  it('never goes below 1x or above a leg max, and rejects a target over the ceiling', () => {
    expect(proportionalLeverage(1, 3, 40)).toBe(1)
    expect(proportionalLeverage(40, 3, 40)).toBe(3)
    expect(() => planLeverage(41, [{ coin: 'BTC', maxLeverage: 40 }])).toThrow()
  })
  it('offers a slider up to the largest max among the legs', () => {
    expect(basketLeverageCeiling([40, 10, 20])).toBe(40)
    expect(basketLeverageCeiling([])).toBeNull()
    expect(basketLeverageCeiling([10, NaN])).toBeNull()
  })
  it('accepts whole numbers only', () => {
    expect(validateLeverageTarget(1)).toBe(1)
    for (const bad of [0, 2.5, -3, 101, '5', NaN]) expect(() => validateLeverageTarget(bad)).toThrow()
    expect(() => planLeverage(5, [{ coin: 'BTC', maxLeverage: 0 }])).toThrow()
  })
  it('builds updateLeverage and agentSetAbstraction in wire key order', () => {
    const action = updateLeverageAction(3, 12, true)
    expect(Object.keys(action)).toEqual(['type', 'asset', 'isCross', 'leverage'])
    expect(encode(action)).toEqual(encode({ type: 'updateLeverage', asset: 3, isCross: true, leverage: 12 }))
    expect(updateLeverageAction(110_002, 5, false).isCross).toBe(false)
    expect(Object.keys(agentSetAbstractionAction())).toEqual(['type', 'abstraction'])
    expect(agentSetAbstractionAction()).toEqual({ type: 'agentSetAbstraction', abstraction: 'u' })
  })
  it('skips the update only when the asset already has that margin mode and leverage', () => {
    expect(needsLeverageUpdate({ type: 'cross', value: 10 }, 10, true)).toBe(false)
    expect(needsLeverageUpdate({ type: 'cross', value: 5 }, 10, true)).toBe(true)
    expect(needsLeverageUpdate({ type: 'isolated', value: 10 }, 10, true)).toBe(true)
    expect(needsLeverageUpdate({ type: 'isolated', value: 10 }, 10, false)).toBe(false)
    expect(needsLeverageUpdate(undefined, 10, false)).toBe(true)
  })
  it('scales trade capacity and margin to the planned leverage', () => {
    expect(capacityAtLeverage(2, 5, 10)).toBe(4)
    expect(capacityAtLeverage(2, 0, 10)).toBe(0)
    expect(estimateBasketMargin([{ coin: 'BTC', notional: 500 }, { coin: 'HYPE', notional: 500 }], { BTC: 20, HYPE: 10 })).toBe(75)
    expect(() => estimateBasketMargin([{ coin: 'SOL', notional: 100 }], {})).toThrow()
  })
  it('reads exchange acknowledgements', () => {
    expect(parseExchangeAck({ status: 'ok', response: { type: 'default' } })).toEqual({ ok: true })
    expect(parseExchangeAck({ status: 'err', response: 'Cannot decrease leverage with open position' })).toEqual({ ok: false, error: 'Cannot decrease leverage with open position' })
    expect(parseExchangeAck(null).ok).toBe(false)
  })
})
