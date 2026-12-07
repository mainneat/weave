export type Side = 1 | -1
export interface StrategyLeg { coin: string; side: Side; weight: number }
export interface Strategy { id: string; version: number; name: string; legs: StrategyLeg[]; origin?: 'preset' }
export interface Market { name: string; assetId: number; szDecimals: number; maxLeverage: number; price: number; mark: number; at: number; dex?: string; collateralToken?: number; isolatedOnly?: boolean; prevDay?: number; dayVolume?: number }
/** How long a reviewed plan can be confirmed. Prices stay protected by each leg's IOC limit, checked against the book at confirm. */
export const PLAN_TTL_MS = 60_000
export interface PlanLeg { coin: string; assetId: number; side: Side; weight: number; targetNotional: number; size: string; limitPrice: string; actualNotional: number; difference: number; cloid: string }
export interface Plan { id: string; strategyId: string; strategyVersion: number; createdAt: number; expiresAt: number; exposure: number; gross: number; net: number; slippage: number; legs: PlanLeg[]; execution?: { kind: 'twap'; minutes: number; randomize: boolean }; leverage?: { target: number; ceiling: number; legs: { coin: string; leverage: number; max: number; cross: boolean }[] } }
export interface Point { t: number; value: number }
export interface Candle { t: number; c: number }

const trim = (n: number, decimals: number) => decimals === 0 ? n.toFixed(0) : n.toFixed(decimals).replace(/\.?0+$/, '')
export function wireSizeFloor(size: number, decimals: number): string {
  if (!(size > 0) || !Number.isInteger(decimals) || decimals < 0 || decimals > 8) throw new Error('Invalid size precision')
  const factor = 10 ** decimals
  return trim(Math.floor(size * factor + 1e-9) / factor, decimals)
}

export function normalizeLegs(legs: StrategyLeg[]): StrategyLeg[] {
  if (!legs.length || legs.length > 8) throw new Error('A basket needs 1–8 legs')
  const names = new Set<string>()
  let total = 0
  for (const leg of legs) {
    if (!leg.coin || names.has(leg.coin)) throw new Error('Each market must be unique')
    if (leg.side !== 1 && leg.side !== -1) throw new Error('Invalid side')
    if (!Number.isFinite(leg.weight) || leg.weight <= 0) throw new Error('Weights must be positive')
    names.add(leg.coin)
    total += leg.weight
  }
  return legs.map(leg => ({ ...leg, weight: leg.weight / total }))
}

export function draftFromSaved(saved: Strategy): Strategy {
  return { ...saved, legs: saved.legs.map(l => ({ ...l, weight: l.weight * 100 })) }
}

export function sameDefinition(draft: Strategy, saved: Strategy): boolean {
  if (draft.id !== saved.id || draft.version !== saved.version || draft.name.trim() !== saved.name || draft.legs.length !== saved.legs.length) return false
  try {
    // Leg order is presentation only (Build lists longs first), so legs are matched by market.
    const normalized = normalizeLegs(draft.legs)
    const byCoin = new Map(saved.legs.map(leg => [leg.coin, leg]))
    return normalized.every(leg => { const match = byCoin.get(leg.coin); return !!match && leg.side === match.side && Math.abs(leg.weight - match.weight) < 1e-8 })
  } catch { return false }
}

export function wirePrice(value: number, szDecimals: number, side: Side): string {
  if (!(value > 0) || !Number.isFinite(value)) throw new Error('Invalid price')
  const decimals = Math.max(0, Math.min(6 - szDecimals, 4 - Math.floor(Math.log10(value))))
  const step = 10 ** -decimals
  // A buy limit never exceeds the slippage cap; a sell limit never falls below it.
  const units = side === 1 ? Math.floor(value / step + 1e-9) : Math.ceil(value / step - 1e-9)
  return trim(units * step, decimals)
}

export function buildOpenPlan(strategy: Strategy, markets: Market[], exposure: number, slippage: number, now = Date.now()): Plan {
  if (!Number.isFinite(exposure) || exposure <= 0) throw new Error('Exposure must be positive')
  if (!Number.isFinite(slippage) || slippage < 0 || slippage > 0.03) throw new Error('Slippage must be 0–3%')
  const normalized = normalizeLegs(strategy.legs)
  const byName = new Map(markets.map(m => [m.name, m]))
  const id = crypto.randomUUID()
  const legs = normalized.map((leg): PlanLeg => {
    const market = byName.get(leg.coin)
    if (!market || !(market.price > 0) || !(market.mark > 0)) throw new Error(`${leg.coin}: market unavailable`)
    if (now - market.at > 15_000 || market.at > now + 1000) throw new Error(`${leg.coin}: stale market data`)
    const targetNotional = exposure * leg.weight
    const size = wireSizeFloor(targetNotional / market.price, market.szDecimals)
    const actualNotional = Number(size) * market.price
    if (actualNotional < 10) throw new Error(`${leg.coin}: below $10 minimum`)
    const limitPrice = wirePrice(market.price * (1 + leg.side * slippage), market.szDecimals, leg.side)
    return { coin: leg.coin, assetId: market.assetId, side: leg.side, weight: leg.weight, targetNotional, size, limitPrice, actualNotional, difference: targetNotional - actualNotional, cloid: `0x${crypto.randomUUID().replaceAll('-', '')}` }
  })
  return { id, strategyId: strategy.id, strategyVersion: strategy.version, createdAt: now, expiresAt: now + PLAN_TTL_MS, exposure, gross: legs.reduce((s, l) => s + l.actualNotional, 0), net: legs.reduce((s, l) => s + l.side * l.actualNotional, 0), slippage, legs }
}

function commonTimes(coins: string[], candles: Record<string, Candle[]>): number[] {
  if (!coins.length) return []
  const sets = coins.map(c => new Map((candles[c] ?? []).filter(x => x.c > 0 && Number.isFinite(x.c)).map(x => [x.t, x.c])))
  return [...sets[0].keys()].filter(t => sets.every(s => s.has(t))).sort((a, b) => a - b)
}

export function syntheticSeries(legs: StrategyLeg[], candles: Record<string, Candle[]>): Point[] {
  const normalized = normalizeLegs(legs)
  const times = commonTimes(normalized.map(l => l.coin), candles)
  if (!times.length) return []
  const prices = Object.fromEntries(normalized.map(l => [l.coin, new Map(candles[l.coin].map(c => [c.t, c.c]))])) as Record<string, Map<number, number>>
  const first = times[0]
  return times.map(t => ({ t, value: 100 * (1 + normalized.reduce((sum, l) => sum + l.side * l.weight * ((prices[l.coin].get(t)! / prices[l.coin].get(first)!) - 1), 0)) }))
}

export function ratioSeries(a: string, b: string, candles: Record<string, Candle[]>): Point[] {
  const times = commonTimes([a, b], candles)
  const aPrices = new Map((candles[a] ?? []).map(c => [c.t, c.c]))
  const bPrices = new Map((candles[b] ?? []).map(c => [c.t, c.c]))
  return times.map(t => ({ t, value: aPrices.get(t)! / bPrices.get(t)! }))
}

export function orderResultStates(statuses: unknown[]): ('accepted' | 'rejected' | 'unknown')[] {
  return statuses.map(s => {
    if (s && typeof s === 'object' && 'error' in s) return 'rejected'
    if (s && typeof s === 'object' && ('filled' in s || 'resting' in s)) return 'accepted'
    return 'unknown'
  })
}

export function reconcileOperation(expected: number[], filled: number[], uncertain: boolean): 'filled' | 'partial' | 'failed' | 'unknown' {
  if (expected.length !== filled.length || expected.some(x => !(x > 0)) || filled.some(x => x < 0)) return 'unknown'
  if (expected.every((x, i) => filled[i] >= x - 1e-9)) return 'filled'
  if (filled.some(x => x > 0)) return 'partial'
  return uncertain ? 'unknown' : 'failed'
}
