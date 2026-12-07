import { sameDefinition, type Strategy } from '../core/engine'
import { isDirectionalPair, withPairLong } from '../core/pairDirection'
import { isDirectionalBasket, withBasketSide } from '../core/basketDirection'
import type { StarterStrategy } from './starters'

export type TradeSelection = { kind: 'saved'; strategy: Strategy } | { kind: 'starter'; strategy: StarterStrategy }

function chartedDefinition<T extends Strategy>(charted: Strategy, stored: T): T | null {
  if (sameDefinition(charted, stored)) return stored
  if (isDirectionalPair(charted) && isDirectionalPair(stored)) {
    const longCoin = charted.legs.find(leg => leg.side === 1)?.coin
    if (longCoin && stored.legs.some(leg => leg.coin === longCoin)) {
      const oriented = withPairLong(stored, longCoin) as T
      if (sameDefinition(charted, oriented)) return oriented
    }
  }
  if (isDirectionalBasket(charted) && isDirectionalBasket(stored)) {
    const oriented = withBasketSide(stored, charted.legs[0].side) as T
    if (sameDefinition(charted, oriented)) return oriented
  }
  return null
}

export function tradeableChartSelection(charted: Strategy | null, saved: Strategy[], starters: StarterStrategy[], chartReady: boolean): TradeSelection | null {
  if (!charted || !chartReady) return null
  for (const strategy of saved) {
    const match = chartedDefinition(charted, strategy)
    if (match) return { kind: 'saved', strategy: match }
  }
  for (const strategy of starters) {
    const match = chartedDefinition(charted, strategy)
    if (match) return { kind: 'starter', strategy: match }
  }
  return null
}
