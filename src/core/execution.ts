import type { Network } from './hyperliquid'
import type { Side } from './engine'
export type OperationState = 'draft' | 'previewed' | 'authorized' | 'submitting' | 'reconciling' | 'running' | 'filled' | 'partial' | 'failed' | 'unknown'
/** Hyperliquid's fee already includes the optional builderFee breakdown. */
export interface Fill { tid: number; oid: number; coin: string; px: string; sz: string; fee: string; builderFee?: string; time: number }
export interface LegRecord { coin: string; side: Side; size: string; cloid: string; oid?: number; status: string; fills: Fill[]; filled?: number; averagePrice?: number; fee?: number; twapId?: number }
export interface OperationRecord { id: string; kind: 'open' | 'complete' | 'close'; account: string; network: Network; state: OperationState; createdAt: number; strategyId: string; strategyName?: string; strategyVersion?: number; legs: LegRecord[]; error?: string; sourceOperationId?: string; exposure?: number; funding?: { value: number | null; status: 'actual' | 'unavailable'; at: number }; resolution?: 'keep'; execution?: TwapExecution }
/** Present only on operations sent as Hyperliquid TWAP orders. Market operations omit it. */
export interface TwapExecution { kind: 'twap'; minutes: number; randomize: boolean; startedAt: number; endsAt: number; canceledAt?: number }
export interface OrderLookup { cloid: string; oid?: number; status: string }

export function hasUnresolvedOperation(operations: OperationRecord[], account: string, network: Network): boolean {
  return operations.some(op => op.account.toLowerCase() === account.toLowerCase() && op.network === network && ['authorized', 'submitting', 'reconciling', 'unknown'].includes(op.state))
}

export function attributedQuantity(operations: OperationRecord[], openId: string, coin: string): number {
  const opening = operations.find(o => o.id === openId && o.kind === 'open')
  if (!opening) return 0
  const related = operations.filter(o => o.id === openId || o.sourceOperationId === openId)
  return Math.max(0, related.reduce((sum, op) => {
    const filled = op.legs.filter(l => l.coin === coin).reduce((s, l) => s + (l.filled ?? 0), 0)
    return sum + (op.kind === 'close' ? -filled : filled)
  }, 0))
}

export function filledAtTarget(size: string, fills: Fill[]): boolean {
  const values = [size, ...fills.map(fill => fill.sz)]
  if (values.some(value => !/^\d+(?:\.\d+)?$/.test(value))) return false
  const precision = Math.max(...values.map(value => value.split('.')[1]?.length ?? 0))
  const units = (value: string) => {
    const [whole, fraction = ''] = value.split('.')
    return BigInt(whole) * 10n ** BigInt(precision) + BigInt(fraction.padEnd(precision, '0') || '0')
  }
  return fills.reduce((sum, fill) => sum + units(fill.sz), 0n) >= units(size)
}

export function reconcileRecord(record: OperationRecord, lookups: OrderLookup[], newFills: Fill[], fillsComplete = true): OperationRecord {
  const byCloid = new Map(lookups.map(x => [x.cloid.toLowerCase(), x]))
  const legs = record.legs.map(leg => {
    const lookup = byCloid.get(leg.cloid.toLowerCase())
    const oid = lookup?.oid ?? leg.oid
    const fillMap = new Map(leg.fills.map(f => [`${f.coin}:${f.tid}`, f]))
    for (const fill of newFills) if (oid !== undefined && fill.oid === oid && fill.coin === leg.coin) fillMap.set(`${fill.coin}:${fill.tid}`, fill)
    const fills = [...fillMap.values()].sort((a, b) => a.time - b.time)
    const filled = fills.reduce((s, f) => s + Number(f.sz), 0)
    const notional = fills.reduce((s, f) => s + Number(f.sz) * Number(f.px), 0)
    const fee = fills.reduce((s, f) => s + Number(f.fee), 0)
    return { ...leg, oid, status: lookup?.status ?? leg.status, fills, filled, averagePrice: filled > 0 ? notional / filled : undefined, fee }
  })
  const allFilled = legs.every(l => filledAtTarget(l.size, l.fills))
  const anyFilled = legs.some(l => (l.filled ?? 0) > 0)
  const resolved = legs.every(l => /^(filled|canceled|rejected|scheduledCancel|.*Canceled|.*Rejected)$/.test(l.status) && (l.status !== 'filled' || filledAtTarget(l.size, l.fills)))
  const state: OperationState = !fillsComplete || !resolved ? 'unknown' : allFilled ? 'filled' : anyFilled ? 'partial' : 'failed'
  return { ...record, state, legs }
}
