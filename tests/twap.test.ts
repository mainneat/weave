import { describe, expect, it } from 'vitest'
import { encode } from '@msgpack/msgpack'
import { parseTwapCancel, parseTwapPlace, reconcileTwapRecord, sliceFillsComplete, twapCancelAction, twapOrderAction, validateTwap, formatDuration, TWAP_SETTLE_GRACE_MS, type TwapSliceFill } from '../src/core/twap'
import { hasUnresolvedOperation, type OperationRecord } from '../src/core/execution'

const start = 1_000_000
const record: OperationRecord = {
  id: 'op', kind: 'open', account: '0x1', network: 'mainnet', state: 'running', createdAt: start, strategyId: 's',
  execution: { kind: 'twap', minutes: 10, randomize: false, startedAt: start, endsAt: start + 600_000 },
  legs: [
    { coin: 'BTC', side: 1, size: '0.01', cloid: '0xaa', status: 'running', fills: [], twapId: 7 },
    { coin: 'ETH', side: -1, size: '1', cloid: '0xbb', status: 'running', fills: [], twapId: 8 },
  ],
}
const slice = (twapId: number, coin: string, tid: number, sz: string, time = start + 60_000): TwapSliceFill => ({ twapId, fill: { coin, tid, oid: tid * 10, px: '100', sz, fee: '0.01', time } })

describe('TWAP actions', () => {
  it('builds the wire struct in Hyperliquid field order', () => {
    const action = twapOrderAction({ assetId: 3, side: -1, size: '0.5' }, { kind: 'twap', minutes: 30, randomize: true })
    expect(Object.keys(action)).toEqual(['type', 'twap'])
    expect(Object.keys(action.twap)).toEqual(['a', 'b', 's', 'r', 'm', 't'])
    expect(action.twap).toEqual({ a: 3, b: false, s: '0.5', r: false, m: 30, t: true })
    expect(encode(action)).toEqual(encode({ type: 'twapOrder', twap: { a: 3, b: false, s: '0.5', r: false, m: 30, t: true } }))
    expect(Object.keys(twapCancelAction(3, 99))).toEqual(['type', 'a', 't'])
  })
  it('accepts whole minutes from 5 minutes to 7 days only', () => {
    expect(validateTwap(5, false)).toEqual({ kind: 'twap', minutes: 5, randomize: false })
    expect(validateTwap(10080, true).minutes).toBe(10080)
    for (const bad of [4, 10081, 12.5, NaN, '30']) expect(() => validateTwap(bad, false)).toThrow()
    expect(() => validateTwap(30, 'yes')).toThrow()
  })
  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(90)).toBe('1h 30m')
    expect(formatDuration(1500)).toBe('1d 1h')
  })
})

describe('TWAP responses', () => {
  it('reads the running twapId and documented errors', () => {
    expect(parseTwapPlace({ status: 'ok', response: { type: 'twapOrder', data: { status: { running: { twapId: 77738308 } } } } })).toEqual({ kind: 'running', twapId: 77738308 })
    expect(parseTwapPlace({ status: 'ok', response: { type: 'twapOrder', data: { status: { error: 'Invalid TWAP duration: 1 min(s)' } } } })).toEqual({ kind: 'rejected', error: 'Invalid TWAP duration: 1 min(s)' })
    expect(parseTwapPlace({ status: 'err', response: 'User or API Wallet does not exist.' }).kind).toBe('rejected')
    expect(parseTwapPlace({ status: 'ok', response: { data: {} } }).kind).toBe('unknown')
    expect(parseTwapPlace(null).kind).toBe('unknown')
  })
  it('treats an already finished TWAP as ended on cancel', () => {
    expect(parseTwapCancel({ status: 'ok', response: { type: 'twapCancel', data: { status: 'success' } } })).toEqual({ kind: 'canceled' })
    expect(parseTwapCancel({ status: 'ok', response: { type: 'twapCancel', data: { status: { error: 'TWAP was never placed, already canceled, or filled.' } } } }).kind).toBe('ended')
    expect(parseTwapCancel({ status: 'err', response: 'nope' }).kind).toBe('rejected')
    expect(parseTwapCancel({}).kind).toBe('unknown')
  })
})

describe('TWAP reconciliation', () => {
  it('stays running before the scheduled end and attributes fills by twapId', () => {
    const next = reconcileTwapRecord(record, [slice(7, 'BTC', 1, '0.004'), slice(99, 'BTC', 2, '1'), slice(8, 'ETH', 3, '0.2')], true, start + 120_000)
    expect(next.state).toBe('running')
    expect(next.legs.map(l => l.filled)).toEqual([0.004, 0.2])
  })
  it('does not block other trading while running', () => {
    expect(hasUnresolvedOperation([record], '0x1', 'mainnet')).toBe(false)
  })
  it('is filled once every leg reaches its target, even before the end', () => {
    const next = reconcileTwapRecord(record, [slice(7, 'BTC', 1, '0.01'), slice(8, 'ETH', 2, '1')], true, start + 300_000)
    expect(next.state).toBe('filled')
  })
  it('becomes partial after the end plus grace when a TWAP did not catch up', () => {
    const later = start + 600_000 + TWAP_SETTLE_GRACE_MS + 1
    const next = reconcileTwapRecord(record, [slice(7, 'BTC', 1, '0.01'), slice(8, 'ETH', 2, '0.9')], true, later)
    expect(next.state).toBe('partial')
    expect(next.legs[1].status).toBe('finished')
  })
  it('keeps the result unknown when slice history is incomplete after the end', () => {
    const later = start + 600_000 + TWAP_SETTLE_GRACE_MS + 1
    expect(reconcileTwapRecord(record, [], false, later).state).toBe('unknown')
  })
  it('stops counting a canceled leg as running', () => {
    const canceled: OperationRecord = { ...record, legs: record.legs.map(l => ({ ...l, status: 'canceled' })) }
    expect(reconcileTwapRecord(canceled, [slice(7, 'BTC', 1, '0.003')], true, start + 120_000).state).toBe('partial')
    expect(reconcileTwapRecord(canceled, [], true, start + 120_000).state).toBe('failed')
  })
  it('stays unknown when a leg submission result is unknown', () => {
    const lost: OperationRecord = { ...record, legs: [record.legs[0], { ...record.legs[1], twapId: undefined, status: 'unknown' }] }
    expect(reconcileTwapRecord(lost, [], true, start + 120_000).state).toBe('unknown')
  })
  it('recovers a TWAP whose place reply was lost from its slice fills', () => {
    const lost: OperationRecord = { ...record, legs: [record.legs[0], { ...record.legs[1], twapId: undefined, status: 'unknown' }] }
    const found = reconcileTwapRecord(lost, [slice(8, 'ETH', 3, '0.3'), slice(5, 'ETH', 4, '1', start - 10)], true, start + 120_000)
    expect(found.legs[1].twapId).toBe(8)
    expect(found.state).toBe('running')
    const never = reconcileTwapRecord(lost, [], true, start + 600_000 + TWAP_SETTLE_GRACE_MS + 1)
    expect(never.legs[1].status).toBe('not submitted')
    expect(never.state).toBe('failed')
  })
  it('deduplicates slice fills across reconciliations', () => {
    const once = reconcileTwapRecord(record, [slice(7, 'BTC', 1, '0.004')], true, start + 120_000)
    const twice = reconcileTwapRecord(once, [slice(7, 'BTC', 1, '0.004')], true, start + 130_000)
    expect(twice.legs[0].fills).toHaveLength(1)
  })
  it('only trusts a full page of slice fills when it reaches back past the start', () => {
    const page = Array.from({ length: 2000 }, (_, i) => slice(7, 'BTC', i, '0.0001', start + 1000 + i))
    expect(sliceFillsComplete(page, start)).toBe(false)
    expect(sliceFillsComplete([...page.slice(1), slice(7, 'BTC', 9999, '0.0001', start - 1)], start)).toBe(true)
    expect(sliceFillsComplete([], start)).toBe(true)
    expect(sliceFillsComplete(null, start)).toBe(false)
  })
})
