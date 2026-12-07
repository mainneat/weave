/**
 * Basket leverage. Hyperliquid sets leverage per asset on the account, so one basket target
 * becomes one setting per leg. The target is expressed on the leg with the highest max leverage
 * (the ceiling); every other leg gets the same share of its own max. With BTC (40x max) and an
 * asset at 3x max, a 20x target is 50%: BTC runs at 20x and the other at 1.5x, rounded down to
 * 1x because Hyperliquid only accepts whole leverage. Legs use cross margin so both sides of a
 * pair share collateral, except HIP-3 assets whose deployer made them isolated-only.
 */
export interface LegLeverage { coin: string; leverage: number; max: number; cross: boolean }
export interface LeveragePlan { target: number; ceiling: number; legs: LegLeverage[] }

/** Hyperliquid accepts whole numbers from 1 to the asset's max; no listed perp exceeds 100x. */
export function validateLeverageTarget(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100) throw new Error('Leverage must be a whole number from 1x')
  return value
}

/** One leg's whole-number leverage for a target set on the ceiling asset: floor(target × max ÷ ceiling), at least 1x. */
export function proportionalLeverage(target: number, max: number, ceiling: number): number {
  if (!(max >= 1) || !(ceiling >= 1)) return 1
  return Math.min(max, Math.max(1, Math.floor(target * max / ceiling + 1e-9)))
}

export function planLeverage(target: number, legs: { coin: string; maxLeverage: number; isolatedOnly?: boolean }[]): LeveragePlan {
  validateLeverageTarget(target)
  for (const { coin, maxLeverage } of legs) if (!Number.isInteger(maxLeverage) || maxLeverage < 1) throw new Error(`${coin}: max leverage unavailable`)
  const ceiling = basketLeverageCeiling(legs.map(l => l.maxLeverage))!
  if (target > ceiling) throw new Error(`Leverage is above the highest max (${ceiling}x)`)
  return { target, ceiling, legs: legs.map(({ coin, maxLeverage, isolatedOnly }) => ({ coin, leverage: proportionalLeverage(target, maxLeverage, ceiling), max: maxLeverage, cross: !isolatedOnly })) }
}

/** The slider's range: the largest max among the legs. Every other leg scales with it. */
export function basketLeverageCeiling(maxima: number[]): number | null {
  return maxima.length && maxima.every(m => Number.isInteger(m) && m >= 1) ? Math.max(...maxima) : null
}

/** Key order matches Hyperliquid's wire struct (type, asset, isCross, leverage); the signature hashes it. */
export function updateLeverageAction(assetId: number, leverage: number, isCross: boolean) {
  return { type: 'updateLeverage', asset: assetId, isCross, leverage }
}

export function needsLeverageUpdate(current: { type?: string; value?: number } | undefined, leverage: number, cross: boolean): boolean {
  return current?.type !== (cross ? 'cross' : 'isolated') || Number(current?.value) !== leverage
}

/** Account abstraction switch an agent may sign: 'u' sets unifiedAccount. Key order: type, abstraction. */
export function agentSetAbstractionAction(abstraction: 'u' | 'p' | 'i' = 'u') {
  return { type: 'agentSetAbstraction', abstraction }
}

/**
 * availableToTrade is quoted at the account's current leverage. Size available at a new
 * leverage scales with it; this is an estimate, and the exchange still has the final word.
 */
export function capacityAtLeverage(available: number, currentLeverage: number, nextLeverage: number): number {
  if (!(available >= 0) || !(currentLeverage >= 1) || !(nextLeverage >= 1)) return 0
  return available * nextLeverage / currentLeverage
}

export function estimateBasketMargin(legs: { coin: string; notional: number }[], leverage: Record<string, number>): number {
  return legs.reduce((sum, leg) => {
    const lev = leverage[leg.coin]
    if (!(lev >= 1)) throw new Error(`${leg.coin}: leverage unavailable`)
    return sum + leg.notional / lev
  }, 0)
}

export type ExchangeAck = { ok: true } | { ok: false; error: string }
/** updateLeverage answers {"status":"ok","response":{"type":"default"}} or {"status":"err","response":"…"}. */
export function parseExchangeAck(raw: unknown): ExchangeAck {
  const body = raw as { status?: string; response?: unknown } | null
  if (body?.status === 'ok') return { ok: true }
  return { ok: false, error: body?.status === 'err' ? String(body.response ?? 'Rejected') : `Unexpected reply: ${JSON.stringify(raw)?.slice(0, 160)}` }
}
