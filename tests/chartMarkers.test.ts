import { describe, expect, it } from 'vitest'
import type { Strategy } from '../src/core/engine'
import type { OperationRecord } from '../src/core/execution'
import type { PositionRisk } from '../src/core/hyperliquid'
import { chartPositionMarkers } from '../src/ui/chartMarkers'

const strategy: Strategy = { id: 'pair-1', version: 1, name: 'BTC/ETH', legs: [
  { coin: 'BTC', side: 1, weight: 0.5 }, { coin: 'ETH', side: -1, weight: 0.5 },
] }
const opening: OperationRecord = { id: 'open-1', kind: 'open', account: '0xabc', network: 'mainnet', state: 'filled', createdAt: 1,
  strategyId: strategy.id, legs: [
    { coin: 'BTC', side: 1, size: '1', cloid: 'btc', status: 'filled', fills: [], filled: 1, averagePrice: 100 },
    { coin: 'ETH', side: -1, size: '2', cloid: 'eth', status: 'filled', fills: [], filled: 2, averagePrice: 50 },
  ] }
const risks: PositionRisk[] = [
  { coin: 'BTC', size: 1, entry: 100, liquidation: 80 },
  { coin: 'ETH', size: -2, entry: 50, liquidation: 65 },
]
const marks = { BTC: 110, ETH: 45 }

describe('synthetic chart position markers', () => {
  it('uses exchange position levels only when the attributed basket matches the live legs', () => {
    expect(chartPositionMarkers(strategy, [opening], '0xABC', marks, risks)).toEqual({
      strategyId: 'pair-1', operationId: 'open-1', legs: [
        { coin: 'BTC', entry: 100, mark: 110, liquidation: 80 },
        { coin: 'ETH', entry: 50, mark: 45, liquidation: 65 },
      ],
    })
  })

  it('does not show misleading markers for another account, ambiguous exposure, or uncertain fills', () => {
    expect(chartPositionMarkers(strategy, [opening], '', marks, risks)).toBeNull()
    expect(chartPositionMarkers(strategy, [opening], '0xother', marks, risks)).toBeNull()
    expect(chartPositionMarkers(strategy, [opening], '0xabc', marks, [{ ...risks[0], size: 2 }, risks[1]])).toBeNull()
    expect(chartPositionMarkers(strategy, [opening], '0xabc', marks, [{ ...risks[0], entry: 120 }, risks[1]])).toBeNull()
    expect(chartPositionMarkers({ ...strategy, version: 2 }, [{ ...opening, strategyVersion: 1 }], '0xabc', marks, risks)).toBeNull()
    expect(chartPositionMarkers({ ...strategy, legs: [{ ...strategy.legs[0], weight: 0.7 }, { ...strategy.legs[1], weight: 0.3 }] }, [opening], '0xabc', marks, risks)).toBeNull()
    expect(chartPositionMarkers(strategy, [{ ...opening, legs: [{ ...opening.legs[0], filled: 0.5 }, opening.legs[1]] }], '0xabc', marks, risks)).toBeNull()
    expect(chartPositionMarkers(strategy, [{ ...opening, state: 'unknown' }], '0xabc', marks, risks)).toBeNull()
    expect(chartPositionMarkers(strategy, [opening, { ...opening, id: 'open-2' }], '0xabc', marks, risks)).toBeNull()
  })

  it('keeps entry when Hyperliquid has no liquidation price for a leg', () => {
    expect(chartPositionMarkers(strategy, [opening], '0xabc', marks, [risks[0], { ...risks[1], liquidation: null }])?.legs[1].liquidation).toBeNull()
  })

  it('shows short basket position levels against the basket long reference chart', () => {
    const basket: Strategy = { ...strategy, id: 'basket-1', name: 'Majors', legs: strategy.legs.map(leg => ({ ...leg, side: 1 as const })) }
    const shortOpen: OperationRecord = { ...opening, strategyId: basket.id, legs: opening.legs.map(leg => ({ ...leg, side: -1 as const })) }
    const shortRisks = risks.map(risk => ({ ...risk, size: -Math.abs(risk.size) }))
    expect(chartPositionMarkers(basket, [shortOpen], '0xabc', marks, shortRisks)).toEqual({
      strategyId: basket.id, operationId: opening.id, legs: [
        { coin: 'BTC', entry: 100, mark: 110, liquidation: 80 },
        { coin: 'ETH', entry: 50, mark: 45, liquidation: 65 },
      ],
    })
    expect(chartPositionMarkers(basket, [shortOpen], '0xabc', marks, [risks[0], shortRisks[1]])).toBeNull()
  })
})
