import { describe, expect, it } from 'vitest'
import { normalizeLegs, buildOpenPlan, syntheticSeries, ratioSeries, reconcileOperation, orderResultStates, wirePrice, draftFromSaved, sameDefinition, wireSizeFloor } from '../src/core/engine'

const markets = [
  { name: 'HYPE', assetId: 3, szDecimals: 2, maxLeverage: 10, price: 20, mark: 20, at: 1000 },
  { name: 'BTC', assetId: 0, szDecimals: 5, maxLeverage: 20, price: 100000, mark: 100000, at: 1000 },
]

describe('financial engine', () => {
  it('keeps saved weights editable as percentages and detects unsaved changes', () => {
    const saved = { id: 's', version: 1, name: 'pair', legs: [{ coin: 'HYPE', side: 1 as const, weight: 0.5 }, { coin: 'BTC', side: -1 as const, weight: 0.5 }] }
    const draft = draftFromSaved(saved)
    expect(draft.legs.map(l => l.weight)).toEqual([50, 50])
    expect(sameDefinition(draft, saved)).toBe(true)
    draft.legs[0].weight = 60
    expect(sameDefinition(draft, saved)).toBe(false)
  })
  it('normalizes absolute weights, including a balanced long/short pair', () => {
    expect(normalizeLegs([{ coin: 'HYPE', side: 1, weight: 50 }, { coin: 'BTC', side: -1, weight: 50 }]).map(x => x.weight)).toEqual([0.5, 0.5])
  })
  it('rounds quantity down and reports realizable exposure', () => {
    const p = buildOpenPlan({ id: 's', version: 1, name: 'pair', legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }] }, markets, 1000, 0.005, 1000)
    expect(p.legs.map(x => x.size)).toEqual(['25', '0.005'])
    expect(p.gross).toBe(1000)
    expect(p.net).toBe(0)
  })
  it('never rounds a close size above attributed quantity', () => {
    expect(wireSizeFloor(0.005555, 4)).toBe('0.0055')
    expect(wireSizeFloor(0.58, 2)).toBe('0.58')
  })
  it('preserves integer price zeros when tick precision is zero', () => {
    expect(wirePrice(100000, 0, 1)).toBe('100000')
  })
  it('blocks undersized legs rather than dropping them', () => {
    expect(() => buildOpenPlan({ id: 's', version: 1, name: 'x', legs: [{ coin: 'BTC', side: 1, weight: 1 }] }, markets, 1, 0.005, 1000)).toThrow(/minimum/i)
  })
  it('calculates fixed-quantity synthetic performance and keeps missing bars out', () => {
    const legs = [{ coin: 'HYPE', side: 1 as const, weight: 0.5 }, { coin: 'BTC', side: -1 as const, weight: 0.5 }]
    const candles = { HYPE: [{ t: 1, c: 20 }, { t: 2, c: 22 }, { t: 3, c: 22 }], BTC: [{ t: 1, c: 100 }, { t: 2, c: 100 }] }
    expect(syntheticSeries(legs, candles)).toEqual([{ t: 1, value: 100 }, { t: 2, value: 105 }])
    expect(ratioSeries('HYPE', 'BTC', candles)).toEqual([{ t: 1, value: 0.2 }, { t: 2, value: 0.22 }])
  })
  it('does not mistake an accepted request for a filled operation', () => {
    expect(orderResultStates([{ resting: { oid: 1 } }, { filled: { oid: 2, totalSz: '0.005' } }])).toEqual(['accepted', 'accepted'])
    expect(reconcileOperation([25, 0.005], [25, 0], false)).toBe('partial')
    expect(reconcileOperation([25, 0.005], [25, 0.005], false)).toBe('filled')
    expect(reconcileOperation([25, 0.005], [0, 0], true)).toBe('unknown')
  })
})
