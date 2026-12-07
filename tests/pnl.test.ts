import { describe, expect, it } from 'vitest'
import { calculatePnl } from '../src/core/pnl'
import type { OperationRecord } from '../src/core/execution'
const open: OperationRecord = { id:'o',kind:'open',account:'0x1',network:'mainnet',state:'filled',createdAt:1,strategyId:'s',legs:[{coin:'BTC',side:1,size:'1',cloid:'0xa',status:'filled',fills:[{tid:1,oid:1,coin:'BTC',px:'100',sz:'1',fee:'0.1',time:1}],filled:1,averagePrice:100,fee:0.1}] }
const close: OperationRecord = { id:'c',kind:'close',account:'0x1',network:'mainnet',state:'partial',createdAt:2,strategyId:'s',sourceOperationId:'o',legs:[{coin:'BTC',side:-1,size:'1',cloid:'0xb',status:'canceled',fills:[{tid:2,oid:2,coin:'BTC',px:'110',sz:'0.4',fee:'0.05',time:2}],filled:0.4,averagePrice:110,fee:0.05}] }
describe('attributed P&L', () => {
  it('separates realized and unrealized price P&L from actual fees', () => {
    expect(calculatePnl(open,[close],{BTC:120})).toEqual({realized:4,unrealized:12,fees:0.15000000000000002,gross:72,net:72,remaining:{BTC:0.6},attribution:'ok'})
  })
  it('includes completion fills in cost basis', () => {
    const partial = { ...open, legs: [{ ...open.legs[0], filled: 0.5, averagePrice: 100, fee: 0.05 }] }
    const completion = { ...open, id:'x',kind:'complete' as const,sourceOperationId:'o',legs:[{...open.legs[0],filled:0.5,averagePrice:120,fee:0.05}] }
    expect(calculatePnl(partial,[],{BTC:130},[completion]).unrealized).toBe(20)
  })
  it('shows unavailable marks instead of a false zero', () => {
    expect(calculatePnl(open,[],{}).unrealized).toBeNull()
  })
  it('does not invent a zero cost basis when a fill price is missing', () => {
    const incomplete = { ...open, legs: [{ ...open.legs[0], averagePrice: undefined }] }
    const result = calculatePnl(incomplete, [close], {BTC:120})
    expect(result.realized).toBeNull()
    expect(result.unrealized).toBeNull()
  })
})
