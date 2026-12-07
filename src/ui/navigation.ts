import type { Market, Strategy, StrategyLeg } from '../core/engine'
import { isDirectionalPair } from '../core/pairDirection'

export function needsDraftConfirmation(currentId: string | null, saved: boolean): boolean {
  return currentId !== null && !saved
}

/** A pair is named after its legs, long first: "ETH/BTC". Baskets keep the name you type. */
export function pairName(legs: { coin: string; side: 1 | -1 }[]): string {
  const symbol = (coin: string) => coin.split(':').at(-1) || coin
  const ordered = [...legs].sort((a, b) => b.side - a.side)
  return ordered.map(leg => symbol(leg.coin)).join('/')
}

/** Long legs always sit above short ones; within a side the order is kept. */
export function longsFirst<T extends { side: 1 | -1 }>(legs: T[]): T[] {
  return [...legs].sort((a, b) => b.side - a.side)
}

export function draftNameAfterLegChange(previous: Strategy, nextLegs: StrategyLeg[]): string {
  if (!isDirectionalPair(previous) || previous.name !== pairName(previous.legs) || isDirectionalPair({ ...previous, legs: nextLegs })) return previous.name
  const names = nextLegs.map(leg => leg.coin.split(':').at(-1) || leg.coin)
  return names.join(nextLegs.every(leg => leg.side === nextLegs[0].side) ? ' + ' : ' · ')
}

export function createPairDraft(markets: Market[], id: string): Strategy | null {
  const available = new Set(markets.map(market => market.name))
  const preferred = ['BTC', 'ETH'].filter(name => available.has(name))
  const native = markets.filter(market => !market.dex).map(market => market.name)
  const names = [...new Set([...preferred, ...native, ...available])].slice(0, 2)
  if (names.length < 2) return null
  const legs: StrategyLeg[] = [{ coin: names[0], side: 1, weight: 50 }, { coin: names[1], side: -1, weight: 50 }]
  return { id, version: 1, name: pairName(legs), legs }
}
