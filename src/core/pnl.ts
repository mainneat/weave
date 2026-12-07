import type { OperationRecord } from './execution'
export interface PnlSummary { realized: number | null; unrealized: number | null; fees: number; gross: number | null; net: number | null; remaining: Record<string, number>; attribution: 'ok' | 'changed' }
export function calculatePnl(open: OperationRecord, closes: OperationRecord[], marks: Record<string, number>, completions: OperationRecord[] = []): PnlSummary {
  let realized = 0, fees = 0, unrealized = 0, gross = 0, net = 0
  let missingMark = false, missingBasis = false
  let attribution: PnlSummary['attribution'] = 'ok'
  const remaining: Record<string, number> = {}
  for (const leg of open.legs) {
    const added = completions.filter(c => c.kind === 'complete' && c.sourceOperationId === open.id).flatMap(c => c.legs.filter(l => l.coin === leg.coin))
    const entries = [leg, ...added]
    const opened = entries.reduce((sum, l) => sum + (l.filled ?? 0), 0)
    if (entries.some(l => (l.filled ?? 0) > 0 && !(Number(l.averagePrice) > 0))) missingBasis = true
    const entry = opened > 0 && !missingBasis ? entries.reduce((sum, l) => sum + (l.filled ?? 0) * l.averagePrice!, 0) / opened : undefined
    const applicable = closes.filter(c => c.sourceOperationId === open.id).flatMap(c => c.legs.filter(l => l.coin === leg.coin))
    const closed = applicable.reduce((sum, l) => sum + (l.filled ?? 0), 0)
    const residual = Math.max(0, opened - closed)
    remaining[leg.coin] = residual
    if (closed > opened + 1e-8) attribution = 'changed'
    fees += entries.reduce((sum, l) => sum + (l.fee ?? 0), 0)
    for (const l of applicable) {
      fees += l.fee ?? 0
      if ((l.filled ?? 0) > 0 && !(Number(l.averagePrice) > 0)) missingBasis = true
      if (entry !== undefined && l.averagePrice !== undefined) realized += (l.filled ?? 0) * leg.side * (l.averagePrice - entry)
    }
    const mark = marks[leg.coin]
    if (residual > 0) {
      if (!(mark > 0) || entry === undefined) missingMark = true
      else {
        unrealized += residual * leg.side * (mark - entry)
        gross += residual * mark
        net += leg.side * residual * mark
      }
    }
  }
  return { realized: missingBasis ? null : realized, unrealized: missingMark ? null : unrealized, fees, gross: missingMark ? null : gross, net: missingMark ? null : net, remaining, attribution }
}
