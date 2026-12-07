import { describe, expect, it } from 'vitest'
import { reconcileRecord, attributedQuantity, hasUnresolvedOperation, type OperationRecord } from '../src/core/execution'
const record: OperationRecord = { id: 'op', kind: 'open', account: '0x1', network: 'testnet', state: 'submitting', createdAt: 1000, strategyId: 's', legs: [
  { coin: 'BTC', side: 1, size: '0.01', cloid: '0xaa', status: 'unknown', fills: [] },
  { coin: 'ETH', side: -1, size: '1', cloid: '0xbb', status: 'unknown', fills: [] },
] }

describe('order reconciliation', () => {
  it('uses the exchange total fee once when a fill breaks out a builder fee', () => {
    const one: OperationRecord = { ...record, legs: [{ ...record.legs[0], status: 'filled' }] }
    const settled = reconcileRecord(one, [{ cloid: '0xaa', oid: 11, status: 'filled' }], [
      { tid: 1, oid: 11, coin: 'BTC', px: '100', sz: '0.01', fee: '0.12', builderFee: '0.10', time: 1100 },
    ])
    expect(settled.legs[0].fee).toBe(0.12)
    expect(settled.legs[0].fills[0].builderFee).toBe('0.10')
  })
  it('uses fills, not HTTP acceptance, to mark a basket filled', () => {
    const next = reconcileRecord(record, [{ cloid: '0xaa', oid: 11, status: 'filled' }, { cloid: '0xbb', oid: 12, status: 'filled' }], [])
    expect(next.state).toBe('unknown')
    const settled = reconcileRecord(next, [], [{ tid: 1, oid: 11, coin: 'BTC', px: '100', sz: '0.01', fee: '0.01', time: 1100 }, { tid: 2, oid: 12, coin: 'ETH', px: '20', sz: '1', fee: '0.01', time: 1100 }])
    expect(settled.state).toBe('filled')
    expect(settled.legs.map(l => l.filled)).toEqual([0.01, 1])
  })
  it('deduplicates fills and reports partial exposure', () => {
    const next = reconcileRecord(record, [{ cloid: '0xaa', oid: 11, status: 'filled' }, { cloid: '0xbb', oid: 12, status: 'rejected' }], [{ tid: 1, oid: 11, coin: 'BTC', px: '100', sz: '0.01', fee: '0.01', time: 1100 }, { tid: 1, oid: 11, coin: 'BTC', px: '100', sz: '0.01', fee: '0.01', time: 1100 }])
    expect(next.state).toBe('partial')
    expect(next.legs[0].fills).toHaveLength(1)
  })
  it('does not let a known fill hide an unresolved other leg', () => {
    const next = reconcileRecord(record, [{ cloid: '0xaa', oid: 11, status: 'filled' }, { cloid: '0xbb', status: 'unknownOid' }], [{ tid: 1, oid: 11, coin: 'BTC', px: '100', sz: '0.01', fee: '0.01', time: 1100 }])
    expect(next.state).toBe('unknown')
  })
  it('blocks new account actions while any earlier operation is unresolved', () => {
    expect(hasUnresolvedOperation([record], '0x1', 'testnet')).toBe(true)
    expect(hasUnresolvedOperation([{...record,state:'failed'}], '0x1', 'testnet')).toBe(false)
  })
  it('keeps a canceled IOC unknown when fill history is incomplete', () => {
    const next = reconcileRecord(record, [{cloid:'0xaa',status:'canceled'},{cloid:'0xbb',status:'rejected'}], [], false)
    expect(next.state).toBe('unknown')
  })
  it('adds explicitly completed fills and subtracts close fills', () => {
    const opening = { ...record, state: 'partial' as const, legs: [{ ...record.legs[0], filled: 0.005, fills: [] }, record.legs[1]] }
    const complete = { ...record, id: 'complete', kind: 'complete' as const, sourceOperationId: 'op', legs: [{ ...record.legs[0], filled: 0.003, fills: [] }] }
    const close = { ...record, id: 'close', kind: 'close' as const, sourceOperationId: 'op', legs: [{ ...record.legs[0], filled: 0.002, fills: [] }] }
    expect(attributedQuantity([opening, complete, close], 'op', 'BTC')).toBeCloseTo(0.006)
  })
  it('keeps an unknown cloid unresolved', () => {
    expect(reconcileRecord(record, [{ cloid: '0xaa', status: 'unknownOid' }, { cloid: '0xbb', status: 'rejected' }], []).state).toBe('unknown')
  })
  it('recognizes documented IOC terminal statuses', () => {
    const next = reconcileRecord(record, [{cloid:'0xaa',status:'scheduledCancel'},{cloid:'0xbb',status:'marginCanceled'}], [])
    expect(next.state).toBe('failed')
  })
  it('does not call a 99.9% fill complete or clear an unknown result', () => {
    const large: OperationRecord = { ...record, legs: [{ ...record.legs[0], size: '1000', status: 'unknown' }] }
    const fill = { tid: 5, oid: 55, coin: 'BTC', px: '100', sz: '999', fee: '1', time: 1200 }
    const uncertain = reconcileRecord(large, [{ cloid: '0xaa', oid: 55, status: 'unknownOid' }], [fill], false)
    expect(uncertain.state).toBe('unknown')
    expect(hasUnresolvedOperation([uncertain], large.account, large.network)).toBe(true)
    const canceled = reconcileRecord(uncertain, [{ cloid: '0xaa', oid: 55, status: 'canceled' }], [], true)
    expect(canceled.state).toBe('partial')
  })
  it('requires a terminal order result and complete fill history for a filled state', () => {
    const one: OperationRecord = { ...record, legs: [{ ...record.legs[0], size: '1' }] }
    const fill = { tid: 6, oid: 56, coin: 'BTC', px: '100', sz: '1', fee: '0.01', time: 1200 }
    expect(reconcileRecord(one, [{ cloid: '0xaa', oid: 56, status: 'unknownOid' }], [fill], true).state).toBe('unknown')
    expect(reconcileRecord(one, [{ cloid: '0xaa', oid: 56, status: 'filled' }], [fill], false).state).toBe('unknown')
    expect(reconcileRecord(one, [{ cloid: '0xaa', oid: 56, status: 'filled' }], [fill], true).state).toBe('filled')
  })
})
