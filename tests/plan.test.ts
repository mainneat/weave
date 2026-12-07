import { describe, expect, it } from 'vitest'
import { fingerprintPlan } from '../src/core/plan'
describe('plan fingerprint', () => {
  it('changes when any signed quantity or account changes', () => {
    const plan = {kind:'open',network:'mainnet',account:'0x1',strategyVersion:1,legs:[{coin:'BTC',size:'0.01',limitPrice:'100'}]}
    const first = fingerprintPlan(plan)
    expect(fingerprintPlan({...plan,account:'0x2'})).not.toBe(first)
    expect(fingerprintPlan({...plan,legs:[{...plan.legs[0],size:'0.02'}]})).not.toBe(first)
  })
})
