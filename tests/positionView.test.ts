import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { activePositionViews } from '../src/core/positionView'
import type { LegRecord, OperationRecord } from '../src/core/execution'
import { OperationsPanel } from '../src/ui/OperationsPanel'

const leg = (coin: string, side: 1 | -1, filled: number, size = filled) => ({ coin, side, size: String(size), cloid: `0x${coin}${filled}`, status: 'filled', fills: [], filled, averagePrice: coin === 'BTC' ? 100 : 50, fee: filled * 0.01 })
const opening = (id: string, at: number): OperationRecord => ({ id, kind: 'open', account: '0xAAA', network: 'mainnet', state: 'filled', createdAt: at, strategyId: 'majors', strategyName: '$MAJOR', legs: [leg('BTC', 1, 1), leg('ETH', -1, 2)] })

describe('active extension positions', () => {
  it('uses one concise empty state when the browser has no tracked operations', () => {
    const markup = renderToStaticMarkup(createElement(OperationsPanel, { operations: [], account: '', markets: [], busy: false,
      onReconcile: () => {}, onClose: () => {}, onComplete: () => {}, onKeep: () => {}, onFunding: () => {}, onCancelTwap: () => {} }))
    expect(markup).toContain('No tracked positions yet')
    expect(markup).not.toContain('Read only')
    expect(markup).not.toContain('Track the market legs')
    expect(markup).not.toContain('Execution history')
  })
  it('shows one grouped instance with only filled quantities still attributed to it', () => {
    const open = opening('open-1', 1)
    const close: OperationRecord = { ...opening('close-1', 2), kind: 'close', sourceOperationId: open.id, legs: [leg('BTC', -1, 0.4), leg('ETH', 1, 2)] }
    const rows = activePositionViews([open, close], 'mainnet', '0xaaa', { BTC: 120, ETH: 40 })
    expect(rows).toHaveLength(1)
    expect(rows[0].opening.id).toBe(open.id)
    expect(rows[0].legs.map(row => [row.coin, row.remaining])).toEqual([['BTC', 0.6]])
    expect(rows[0].pnl.gross).toBe(72)
  })

  it('keeps separate strategy instances and counts completion fills', () => {
    const older = opening('open-1', 1)
    const newer = { ...opening('open-2', 2), state: 'partial' as const, legs: [leg('BTC', 1, 0.5, 1), leg('ETH', -1, 0, 2)] }
    const completion: OperationRecord = { ...opening('complete-2', 3), kind: 'complete', sourceOperationId: newer.id, legs: [leg('BTC', 1, 0.5), leg('ETH', -1, 2)] }
    const rows = activePositionViews([older, newer, completion], 'mainnet', '0xAAA', { BTC: 120, ETH: 40 })
    expect(rows.map(row => row.opening.id)).toEqual(['open-2', 'open-1'])
    expect(rows[0].legs.map(row => row.remaining)).toEqual([1, 2])
    expect(rows[0].targetReached).toBe(true)
  })

  it('hides fully closed and unfilled operations from active positions', () => {
    const open = opening('open-1', 1)
    const close: OperationRecord = { ...opening('close-1', 2), kind: 'close', sourceOperationId: open.id, legs: [leg('BTC', -1, 1), leg('ETH', 1, 2)] }
    const unfilled: OperationRecord = { ...opening('open-2', 3), state: 'unknown', legs: [leg('BTC', 1, 0, 1), leg('ETH', -1, 0, 2)] }
    expect(activePositionViews([open, close, unfilled], 'mainnet', '', { BTC: 120, ETH: 40 })).toEqual([])
  })

  it('flags uncertain fills and filters to the selected network and account', () => {
    const open = opening('open-1', 1)
    const uncertain: OperationRecord = { ...opening('close-1', 2), kind: 'close', state: 'unknown', sourceOperationId: open.id, legs: [leg('BTC', -1, 0.4)] }
    const otherAccount = { ...opening('open-2', 3), account: '0xBBB' }
    const otherNetwork = { ...opening('open-3', 4), network: 'testnet' as const }
    const rows = activePositionViews([open, uncertain, otherAccount, otherNetwork], 'mainnet', '0xaaa', { BTC: 120, ETH: 40 })
    expect(rows).toHaveLength(1)
    expect(rows[0].uncertain).toBe(true)
    expect(rows[0].legs.map(row => [row.coin, row.remaining])).toEqual([['BTC', 0.6], ['ETH', 2]])
  })

  it('keeps a 99.9% fill labeled incomplete', () => {
    const open: OperationRecord = { ...opening('large', 10), state: 'partial', legs: [leg('BTC', 1, 999, 1000)] }
    const [view] = activePositionViews([open], 'mainnet', '0xaaa', { BTC: 100 })
    expect(view.targetReached).toBe(false)
  })

  it('recognizes exact large decimal fills without floating-point drift', () => {
    const first: LegRecord = { ...leg('BTC', 1, 500000000.11111111), size: '1000000000.12345678', fills: [{ tid: 11, oid: 21, coin: 'BTC', px: '100', sz: '500000000.11111111', fee: '0', time: 11 }] }
    const second: LegRecord = { ...leg('BTC', 1, 500000000.01234567), fills: [{ tid: 12, oid: 22, coin: 'BTC', px: '100', sz: '500000000.01234567', fee: '0', time: 12 }] }
    const open: OperationRecord = { ...opening('large-decimal', 11), state: 'partial', legs: [first] }
    const completion: OperationRecord = { ...opening('complete-decimal', 12), kind: 'complete', sourceOperationId: open.id, legs: [second] }
    const [view] = activePositionViews([open, completion], 'mainnet', '0xaaa', { BTC: 100 })
    expect(view.targetReached).toBe(true)
  })

  it('renders attributed positions separately from the complete execution history', () => {
    const open = opening('open-1', 1)
    const close: OperationRecord = { ...opening('close-1', 2), kind: 'close', sourceOperationId: open.id, legs: [leg('BTC', -1, 1), leg('ETH', 1, 2)] }
    const markup = renderToStaticMarkup(createElement(OperationsPanel, { operations: [open, close], account: '0xaaa', markets: [], busy: false, onReconcile: () => {}, onClose: () => {}, onComplete: () => {}, onKeep: () => {}, onFunding: () => {}, onCancelTwap: () => {} }))
    expect(markup).toContain('Positions')
    expect(markup).toContain('No tracked open positions')
    expect(markup).toContain('Execution history')
    expect(markup).toContain('$MAJOR')
  })

  it('lists a running TWAP with its progress and a cancel action instead of close', () => {
    const now = Date.now()
    const twap: OperationRecord = { ...opening('twap-1', now - 60_000), state: 'running', execution: { kind: 'twap', minutes: 30, randomize: false, startedAt: now - 60_000, endsAt: now + 29 * 60_000 }, legs: [{ ...leg('BTC', 1, 1), size: '1', filled: 0.25, status: 'running', twapId: 5 }] }
    const markup = renderToStaticMarkup(createElement(OperationsPanel, { operations: [twap], account: '0xaaa', markets: [], busy: false, onReconcile: () => {}, onClose: () => {}, onComplete: () => {}, onKeep: () => {}, onFunding: () => {}, onCancelTwap: () => {} }))
    expect(markup).toContain('Running TWAPs')
    expect(markup).toContain('Cancel TWAP')
    expect(markup).not.toContain('Review close')
  })
})
