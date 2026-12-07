import { filledAtTarget, type OperationRecord } from './execution'
import type { Network } from './hyperliquid'
import type { PnlSummary } from './pnl'
import { calculatePnl } from './pnl'

export interface ActivePositionView {
  opening: OperationRecord
  legs: { coin: string; side: 1 | -1; remaining: number; mark: number | null }[]
  pnl: PnlSummary
  uncertain: boolean
  targetReached: boolean
  related: OperationRecord[]
}

export function activePositionViews(operations: OperationRecord[], network: Network, account: string, marks: Record<string, number>): ActivePositionView[] {
  const accountKey = account.toLowerCase()
  return operations.filter(opening => opening.kind === 'open' && opening.network === network && (!accountKey || opening.account.toLowerCase() === accountKey)).map(opening => {
    const related = operations.filter(op => op.sourceOperationId === opening.id && op.network === opening.network && op.account.toLowerCase() === opening.account.toLowerCase())
    const closes = related.filter(op => op.kind === 'close')
    const completions = related.filter(op => op.kind === 'complete')
    const pnl = calculatePnl(opening, closes, marks, completions)
    const legs = opening.legs.flatMap(leg => {
      const remaining = pnl.remaining[leg.coin] ?? 0
      return remaining > 1e-8 ? [{ coin: leg.coin, side: leg.side, remaining, mark: Number.isFinite(marks[leg.coin]) && marks[leg.coin] > 0 ? marks[leg.coin] : null }] : []
    })
    const uncertain = [opening, ...related].some(op => ['authorized', 'submitting', 'reconciling', 'unknown'].includes(op.state)) || pnl.attribution === 'changed'
    const targetReached = opening.legs.every(leg => {
      const matching = [leg, ...completions.flatMap(op => op.legs.filter(row => row.coin === leg.coin))]
      if (matching.every(row => (row.filled ?? 0) <= 0 || row.fills.length > 0)) {
        return filledAtTarget(leg.size, matching.flatMap(row => row.fills))
      }
      // Older local records may contain only numeric fill totals.
      return matching.reduce((sum, row) => sum + (row.filled ?? 0), 0) >= Number(leg.size) - 1e-10
    })
    return { opening, legs, pnl, uncertain, targetReached, related }
  }).filter(view => view.legs.length > 0).sort((a, b) => b.opening.createdAt - a.opening.createdAt)
}
