import { describe, expect, it } from 'vitest'
import type { Strategy } from '../src/core/engine'
import { tradeableChartSelection } from '../src/ui/tradeSelection'
import { withPairLong } from '../src/core/pairDirection'
import { withBasketSide } from '../src/core/basketDirection'
import { draftFromSaved } from '../src/core/engine'
import type { StarterStrategy } from '../src/ui/starters'

const saved: Strategy = { id: 'mine', version: 2, name: 'BTC/ETH', legs: [
  { coin: 'BTC', side: 1, weight: 0.5 }, { coin: 'ETH', side: -1, weight: 0.5 },
] }
const starter: StarterStrategy = { ...saved, id: 'starter-btc-eth', version: 1, category: 'Pairs', theme: 'Majors' }

describe('Home trade action', () => {
  it('uses the pair displayed on the chart', () => {
    expect(tradeableChartSelection(saved, [saved], [starter], true)).toEqual({ kind: 'saved', strategy: saved })
    expect(tradeableChartSelection(starter, [saved], [starter], true)).toEqual({ kind: 'starter', strategy: starter })
  })
  it('does not offer a trade without a selected saved definition', () => {
    expect(tradeableChartSelection(null, [saved], [starter], true)).toBeNull()
    expect(tradeableChartSelection(saved, [saved], [starter], false)).toBeNull()
    expect(tradeableChartSelection({ ...saved, legs: [{ ...saved.legs[0], weight: 0.6 }, { ...saved.legs[1], weight: 0.4 }] }, [saved], [starter], true)).toBeNull()
  })
  it('uses normalized saved weights after Build previews a percentage-weight draft', () => {
    const draft = draftFromSaved(saved)
    expect(draft.legs[0].weight).toBe(50)
    expect(tradeableChartSelection(draft, [saved], [starter], true)).toEqual({ kind: 'saved', strategy: saved })
  })
  it('preserves a pair or basket direction chosen in the trade dialog', () => {
    const reversed = withPairLong(saved, 'ETH')
    expect(tradeableChartSelection(reversed, [saved], [starter], true)).toEqual({ kind: 'saved', strategy: reversed })
    const basket: Strategy = { id: 'privacy', version: 1, name: 'Privacy', legs: [
      { coin: 'ZEC', side: 1, weight: 0.5 }, { coin: 'XMR', side: 1, weight: 0.5 },
    ] }
    const short = withBasketSide(basket, -1)
    expect(tradeableChartSelection(short, [basket], [starter], true)).toEqual({ kind: 'saved', strategy: short })
  })
})
