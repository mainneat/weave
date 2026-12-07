import type { Strategy } from './engine'

export function isDirectionalPair(strategy: Strategy): boolean {
  const legs = strategy.legs
  return legs.length === 2 && legs[0].coin !== legs[1].coin && legs.some(leg => leg.side === 1) && legs.some(leg => leg.side === -1)
}

/** A trade-time direction choice may swap an existing pair, never replace a market. */
export function withPairLong(strategy: Strategy, longCoin: string): Strategy {
  const legs = strategy.legs
  if (!isDirectionalPair(strategy) || !legs.some(leg => leg.coin === longCoin)) throw new Error('Choose a long market from this pair')
  if (legs.find(leg => leg.side === 1)?.coin === longCoin) return strategy
  const oriented = legs.map(leg => ({ ...leg, side: leg.coin === longCoin ? 1 as const : -1 as const })).sort((a, b) => b.side - a.side)
  const symbol = (coin: string) => coin.split(':').at(-1) || coin
  return { ...strategy, name: `${symbol(oriented[0].coin)}/${symbol(oriented[1].coin)}`, legs: oriented }
}
