import { describe, expect, it } from 'vitest'
import { allocateFunding } from '../src/core/funding'
import type { OperationRecord } from '../src/core/execution'
const open: OperationRecord = {id:'o',kind:'open',account:'x',network:'mainnet',state:'filled',createdAt:1,strategyId:'s',legs:[{coin:'BTC',side:1,size:'1',cloid:'c',status:'filled',fills:[{tid:1,oid:1,coin:'BTC',px:'100',sz:'1',fee:'0',time:10}],filled:1}]}
describe('funding attribution', () => {
  it('sums only events whose exchange size matches attributed holdings', () => {
    expect(allocateFunding(open,[],[{time:20,delta:{coin:'BTC',szi:'1',usdc:'-0.2'}},{time:30,delta:{coin:'BTC',szi:'1',usdc:'0.1'}}])).toEqual({value:-0.1,status:'actual'})
  })
  it('refuses an event after an untracked manual position change', () => {
    expect(allocateFunding(open,[],[{time:20,delta:{coin:'BTC',szi:'2',usdc:'-0.2'}}]).status).toBe('unavailable')
  })
})
