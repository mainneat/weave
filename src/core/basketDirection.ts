import type { Side, Strategy } from './engine'
import { withPairLong } from './pairDirection'

export function isDirectionalBasket(strategy: Strategy): boolean {
  const legs = strategy.legs
  return legs.length >= 2 && legs.length <= 8 && legs.every(leg => leg.side === legs[0].side)
}

export function withBasketSide(strategy: Strategy, side: Side): Strategy {
  if (!isDirectionalBasket(strategy) || (side !== 1 && side !== -1)) throw new Error('Invalid basket direction')
  if (strategy.legs[0].side === side) return strategy
  return { ...strategy, legs: strategy.legs.map(leg => ({ ...leg, side })) }
}

/** A thematic basket chart always shows its long reference, independent of trade direction. */
export function basketChartStrategy(strategy: Strategy): Strategy {
  return isDirectionalBasket(strategy) ? withBasketSide(strategy, 1) : strategy
}

/** The worker reorients the stored definition; the panel's draft is never trusted for execution. */
export function orientTradeStrategy(strategy: Strategy, request: { longCoin?: unknown; basketSide?: unknown }): Strategy {
  if (request.longCoin !== undefined && request.basketSide !== undefined) throw new Error('Choose one trade direction')
  if (request.basketSide !== undefined) {
    if (request.basketSide !== 1 && request.basketSide !== -1) throw new Error('Invalid basket direction')
    return withBasketSide(strategy, request.basketSide)
  }
  if (request.longCoin !== undefined) {
    if (typeof request.longCoin !== 'string') throw new Error('Invalid pair direction')
    return withPairLong(strategy, request.longCoin)
  }
  return strategy
}
