import { describe, expect, it } from 'vitest'
import { agentCanSetUnifiedMargin, dexesOf, dexOf, isolatedOnly, mergeSnapshots, parseAccountConflicts, parseDexMarkets, prefixCoin, sharesHip3Collateral } from '../src/core/hyperliquid'

describe('HIP-3 market data', () => {
  it('reads isolated-only assets from marginMode or the older onlyIsolated flag', () => {
    expect(isolatedOnly({ marginMode: 'strictIsolated' })).toBe(true)
    expect(isolatedOnly({ marginMode: 'noCross' })).toBe(true)
    expect(isolatedOnly({ onlyIsolated: true })).toBe(true)
    expect(isolatedOnly({})).toBe(false)
    const raw = [{ universe: [{ name: 'xyz:NVDA', szDecimals: 3, maxLeverage: 20, marginMode: 'strictIsolated', onlyIsolated: true }], collateralToken: 0 }, [{ midPx: '180', markPx: '180.1' }]]
    const [nvda] = parseDexMarkets(raw, 1, { name: 'xyz', index: 1 })
    expect(nvda).toMatchObject({ name: 'xyz:NVDA', assetId: 110_000, isolatedOnly: true, maxLeverage: 20 })
  })
  it('lists the native DEX plus each HIP-3 DEX the coins trade on', () => {
    expect(dexOf('BTC')).toBe('')
    expect(dexOf('xyz:NVDA')).toBe('xyz')
    expect(dexesOf(['BTC', 'xyz:NVDA', 'xyz:TSLA'])).toEqual(['', 'xyz'])
    expect(dexesOf([])).toEqual([''])
  })
  it('merges positions and orders across DEXes with full coin names', () => {
    expect(prefixCoin('NVDA', 'xyz')).toBe('xyz:NVDA')
    expect(prefixCoin('xyz:NVDA', 'xyz')).toBe('xyz:NVDA')
    expect(prefixCoin('BTC', '')).toBe('BTC')
    const merged = mergeSnapshots([
      { dex: '', state: { withdrawable: '500', assetPositions: [{ position: { coin: 'BTC', szi: '0.01' } }] }, orders: [] },
      { dex: 'xyz', state: { withdrawable: '0', assetPositions: [{ position: { coin: 'NVDA', szi: '-2' } }] }, orders: [{ coin: 'TSLA', sz: '1' }] },
    ])
    expect(merged.state.withdrawable).toBe('500')
    expect(merged.state.assetPositions.map(p => p.position?.coin)).toEqual(['BTC', 'xyz:NVDA'])
    expect(parseAccountConflicts(['xyz:NVDA', 'xyz:TSLA', 'ETH'], merged.state, merged.orders)).toEqual(['xyz:NVDA: existing position', 'xyz:TSLA: open order'])
    expect(() => mergeSnapshots([{ dex: 'xyz', state: {}, orders: [] }])).toThrow()
  })
  it('accepts only account modes that share collateral with HIP-3 DEXes', () => {
    for (const mode of ['unifiedAccount', 'portfolioMargin', 'dexAbstraction']) expect(sharesHip3Collateral(mode)).toBe(true)
    for (const mode of ['default', 'disabled', '']) expect(sharesHip3Collateral(mode)).toBe(false)
  })
  it('uses the agent transition only from the default account mode', () => {
    expect(agentCanSetUnifiedMargin('default')).toBe(true)
    for (const mode of ['disabled', 'unifiedAccount', 'portfolioMargin', 'dexAbstraction', 'unknown']) {
      expect(agentCanSetUnifiedMargin(mode)).toBe(false)
    }
  })
})
