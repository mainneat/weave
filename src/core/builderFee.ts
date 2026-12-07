import type { Hex } from 'viem'
import type { PlanLeg } from './engine'

// Hyperliquid encodes this fee in tenths of a basis point: 33 = 3.3 bps = 0.033%.
export const BUILDER_ADDRESS = '0x514c71bb087b8c355232627f3992cabc79043eb6' as Hex
export const BUILDER_FEE_UNITS = 33
export const BUILDER_MAX_FEE_RATE = '0.033%'

/**
 * Hyperliquid only pays a builder with at least 100 USDC of perps account value in standard account mode
 * ('disabled' in userAbstraction). Until then WEAVE sends orders without a builder code, so trading never waits on it.
 */
export const BUILDER_MIN_ACCOUNT_VALUE = 100
export function builderEligible(accountValue: unknown, abstraction: unknown): boolean {
  const value = typeof accountValue === 'number' || typeof accountValue === 'string' ? Number(accountValue) : NaN
  return Number.isFinite(value) && value >= BUILDER_MIN_ACCOUNT_VALUE && abstraction === 'disabled'
}

export function builderFeeEstimate(notional: number): number {
  return notional * BUILDER_FEE_UNITS / 100_000
}

export function hasBuilderApproval(value: unknown): boolean {
  const approved = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(approved) && approved >= BUILDER_FEE_UNITS
}

export function buildIocAction(legs: Pick<PlanLeg, 'assetId' | 'side' | 'limitPrice' | 'size' | 'cloid'>[], kind: 'open' | 'complete' | 'close', withBuilder = true) {
  return {
    type: 'order' as const,
    orders: legs.map(leg => ({ a: leg.assetId, b: leg.side === 1, p: leg.limitPrice, s: leg.size, r: kind === 'close', t: { limit: { tif: 'Ioc' as const } }, c: leg.cloid })),
    grouping: 'na' as const,
    ...(withBuilder ? { builder: { b: BUILDER_ADDRESS, f: BUILDER_FEE_UNITS } } : {}),
  }
}
