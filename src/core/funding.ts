import type { OperationRecord } from './execution'
export interface FundingEvent { time: number; delta: { coin: string; szi: string; usdc: string; type?: string } }
export interface FundingSummary { value: number | null; status: 'actual' | 'unavailable' }
export function allocateFunding(open: OperationRecord, closes: OperationRecord[], events: FundingEvent[], completions: OperationRecord[] = []): FundingSummary {
  const allFills = [open, ...completions.filter(c => c.kind === 'complete' && c.sourceOperationId === open.id), ...closes.filter(c => c.sourceOperationId === open.id)].flatMap(op => op.legs.flatMap(leg => leg.fills.map(fill => ({ coin: leg.coin, signed: Number(fill.sz) * leg.side, time: fill.time }))))
  let value = 0
  for (const event of events) {
    const leg = open.legs.find(l => l.coin === event.delta.coin)
    if (!leg || event.time < open.createdAt || (event.delta.type && event.delta.type !== 'funding')) continue
    const expected = allFills.filter(f => f.coin === leg.coin && f.time <= event.time).reduce((sum, fill) => sum + fill.signed, 0)
    const actual = Number(event.delta.szi), payment = Number(event.delta.usdc)
    if (!Number.isFinite(actual) || !Number.isFinite(payment) || Math.abs(actual - expected) > Math.max(1e-8, Math.abs(expected) * 0.001)) return { value: null, status: 'unavailable' }
    value += payment
  }
  return { value, status: 'actual' }
}
