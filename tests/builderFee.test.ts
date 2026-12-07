import { describe, expect, it } from 'vitest'
import { BUILDER_ADDRESS, BUILDER_FEE_UNITS, buildIocAction, builderFeeEstimate, hasBuilderApproval } from '../src/core/builderFee'

const legs = [{ assetId: 0, side: 1 as const, limitPrice: '100000', size: '0.01', cloid: '0x11111111111111111111111111111111' }]

describe('perpetual builder fees', () => {
  it.each(['open', 'complete', 'close'] as const)('attaches the same 0.033% builder fee to %s IOC orders', kind => {
    const action = buildIocAction(legs, kind)
    expect(action.builder).toEqual({ b: '0x514c71bb087b8c355232627f3992cabc79043eb6', f: 33 })
    expect(action.orders[0].r).toBe(kind === 'close')
    expect(action.orders[0].t).toEqual({ limit: { tif: 'Ioc' } })
  })

  it('uses tenths of a basis point, and accepts only an adequate approval', () => {
    expect(BUILDER_ADDRESS).toBe('0x514c71bb087b8c355232627f3992cabc79043eb6')
    expect(BUILDER_FEE_UNITS).toBe(33)
    expect(builderFeeEstimate(1_000_000)).toBe(330)
    expect(hasBuilderApproval(33)).toBe(true)
    expect(hasBuilderApproval('32')).toBe(false)
    expect(hasBuilderApproval(null)).toBe(false)
  })
})

describe('builder fee only when the builder can collect it', () => {
  it('needs 100 USDC of perps account value and standard account mode', async () => {
    const { builderEligible } = await import('../src/core/builderFee')
    expect(builderEligible('100.0', 'disabled')).toBe(true)
    expect(builderEligible('99.99', 'disabled')).toBe(false)
    expect(builderEligible('0.0', 'default')).toBe(false)
    expect(builderEligible('500', 'unifiedAccount')).toBe(false)
    expect(builderEligible(undefined, 'disabled')).toBe(false)
  })
  it('sends orders without a builder code until then', async () => {
    const { buildIocAction } = await import('../src/core/builderFee')
    const legs = [{ assetId: 0, side: 1 as const, limitPrice: '100', size: '1', cloid: '0x' + '1'.repeat(32) }]
    expect(buildIocAction(legs, 'open', false)).not.toHaveProperty('builder')
    expect(buildIocAction(legs, 'open', true).builder).toEqual({ b: '0x514c71bb087b8c355232627f3992cabc79043eb6', f: 33 })
  })
})
