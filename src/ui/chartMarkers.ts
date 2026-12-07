import type { Strategy } from '../core/engine'
import type { OperationRecord } from '../core/execution'
import type { PositionRisk } from '../core/hyperliquid'
import { normalizeLegs } from '../core/engine'
import { isDirectionalBasket } from '../core/basketDirection'
import { activePositionViews } from '../core/positionView'

export interface ChartPositionMarkers {
  strategyId: string
  operationId: string
  legs: { coin: string; entry: number; mark: number; liquidation: number | null }[]
}

/** Only a single, fully attributed live basket can be mapped to the exchange's per-market risk levels. */
export function chartPositionMarkers(strategy: Strategy, operations: OperationRecord[], account: string,
  marks: Record<string, number>, risks: PositionRisk[]): ChartPositionMarkers | null {
  if (!account) return null
  const views = activePositionViews(operations, 'mainnet', account, marks).filter(view => view.opening.strategyId === strategy.id)
  if (views.length !== 1 || views[0].uncertain || !views[0].targetReached || views[0].legs.length !== strategy.legs.length
    || (views[0].opening.strategyVersion !== undefined && views[0].opening.strategyVersion !== strategy.version)) return null
  const view = views[0]
  const direction = strategy.legs.every(leg => view.legs.some(row => row.coin === leg.coin && row.side === leg.side)) ? 1
    : isDirectionalBasket(strategy) && strategy.legs.every(leg => view.legs.some(row => row.coin === leg.coin && row.side === -leg.side)) ? -1 : null
  if (direction === null) return null
  const byRisk = new Map(risks.map(risk => [risk.coin, risk]))
  const weights = normalizeLegs(strategy.legs)
  const totalNotional = strategy.legs.reduce((sum, leg) => {
    const risk = byRisk.get(leg.coin)
    return sum + (risk ? Math.abs(risk.size) * risk.entry : 0)
  }, 0)
  if (!(totalNotional > 0)) return null
  const legs = strategy.legs.map(leg => {
    const positionSide = leg.side * direction
    const attributed = view.legs.find(row => row.coin === leg.coin && row.side === positionSide)
    const risk = byRisk.get(leg.coin)
    const mark = marks[leg.coin]
    const entries = [view.opening, ...view.related.filter(op => op.kind === 'complete')].flatMap(op => op.legs.filter(row => row.coin === leg.coin && (row.filled ?? 0) > 0))
    const filled = entries.reduce((sum, row) => sum + (row.filled ?? 0), 0)
    const localEntry = filled > 0 && entries.every(row => Number(row.averagePrice) > 0)
      ? entries.reduce((sum, row) => sum + (row.filled ?? 0) * row.averagePrice!, 0) / filled : NaN
    const weight = weights.find(row => row.coin === leg.coin)!.weight
    if (!attributed || !risk || !Number.isFinite(mark) || mark <= 0 || !Number.isFinite(localEntry)
      || Math.sign(risk.size) !== positionSide || Math.abs(Math.abs(risk.size) - attributed.remaining) > Math.max(1e-8, attributed.remaining * 1e-6)
      || Math.abs(risk.entry - localEntry) / localEntry > 0.001
      || Math.abs(Math.abs(risk.size) * risk.entry / totalNotional - weight) > Math.max(0.01, weight * 0.05)) return null
    return { coin: leg.coin, entry: risk.entry, mark, liquidation: risk.liquidation }
  })
  return legs.every(leg => leg !== null) ? { strategyId: strategy.id, operationId: view.opening.id, legs: legs as ChartPositionMarkers['legs'] } : null
}
