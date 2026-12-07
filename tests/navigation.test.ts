import { describe, expect, it } from 'vitest'
import { createPairDraft, draftNameAfterLegChange, needsDraftConfirmation, pairName } from '../src/ui/navigation'

describe('strategy navigation', () => {
  it('protects an unsaved definition when another strategy replaces it', () => {
    expect(needsDraftConfirmation('draft-a', false)).toBe(true)
    expect(needsDraftConfirmation('draft-a', true)).toBe(false)
    expect(needsDraftConfirmation(null, false)).toBe(false)
  })
  it('names a pair after its legs, long first, and follows a reverse', () => {
    expect(pairName([{ coin: 'BTC', side: -1 }, { coin: 'ETH', side: 1 }])).toBe('ETH/BTC')
    expect(pairName([{ coin: 'BTC', side: 1 }, { coin: 'ETH', side: -1 }])).toBe('BTC/ETH')
    expect(pairName([{ coin: 'xyz:NVDA', side: 1 }, { coin: 'BTC', side: -1 }])).toBe('NVDA/BTC')
  })
  it('starts Build with BTC long and ETH short regardless of market order', () => {
    const markets = ['SOL', 'ETH', 'BTC'].map((name, assetId) => ({ name, assetId, szDecimals: 2, maxLeverage: 10, price: 1, mark: 1, at: 1 }))
    expect(createPairDraft(markets, 'draft-1')).toEqual({ id: 'draft-1', version: 1, name: 'BTC/ETH', legs: [
      { coin: 'BTC', side: 1, weight: 50 }, { coin: 'ETH', side: -1, weight: 50 },
    ] })
  })
  it('uses available markets if BTC or ETH is missing and needs two distinct markets', () => {
    const markets = ['xyz:AAPL', 'SOL', 'HYPE'].map((name, assetId) => ({ name, assetId, dex: name.startsWith('xyz:') ? 'xyz' : undefined, szDecimals: 2, maxLeverage: 10, price: 1, mark: 1, at: 1 }))
    expect(createPairDraft(markets, 'draft-2')?.legs.map(leg => leg.coin)).toEqual(['SOL', 'HYPE'])
    expect(createPairDraft(markets.slice(0, 1), 'draft-3')).toBeNull()
  })
  it('replaces an auto-generated pair name when the draft becomes a basket', () => {
    const pair = { id: 'p', version: 1, name: 'BTC/ETH', legs: [
      { coin: 'BTC', side: 1 as const, weight: 50 }, { coin: 'ETH', side: -1 as const, weight: 50 },
    ] }
    expect(draftNameAfterLegChange(pair, pair.legs.map(leg => ({ ...leg, side: 1 })))).toBe('BTC + ETH')
    expect(draftNameAfterLegChange(pair, [...pair.legs, { coin: 'SOL', side: 1, weight: 1 }])).toBe('BTC · ETH · SOL')
    const named = { ...pair, name: 'Privacy' }
    expect(draftNameAfterLegChange(named, pair.legs.map(leg => ({ ...leg, side: 1 })))).toBe('Privacy')
  })
})

describe('Build leg order', () => {
  it('lists long legs above short ones, keeping the order within a side', async () => {
    const { longsFirst } = await import('../src/ui/navigation')
    const legs = [{ coin: 'A', side: -1 as const }, { coin: 'B', side: 1 as const }, { coin: 'C', side: -1 as const }, { coin: 'D', side: 1 as const }]
    expect(longsFirst(legs).map(leg => leg.coin)).toEqual(['B', 'D', 'A', 'C'])
  })
  it('treats a saved strategy reopened longs-first as unchanged', async () => {
    const { sameDefinition, draftFromSaved } = await import('../src/core/engine')
    const { longsFirst } = await import('../src/ui/navigation')
    const saved = { id: 's', version: 2, name: 'Mix', legs: [{ coin: 'ETH', side: -1 as const, weight: 0.5 }, { coin: 'BTC', side: 1 as const, weight: 0.5 }] }
    const draft = draftFromSaved(saved)
    expect(sameDefinition({ ...draft, legs: longsFirst(draft.legs) }, saved)).toBe(true)
  })
})
