import { describe, expect, it } from 'vitest'
import { privateKeyToAccount } from 'viem/accounts'
import { approveAgentTypedData, approveBuilderFeeTypedData, signL1Action } from '../src/core/signing'
import { AGENT_NAME } from '../src/extension/agentName'
import { BUILDER_MAX_FEE_RATE } from '../src/core/builderFee'

describe('official Hyperliquid SDK signing vector', () => {
  it('signs builder approval with the documented wallet EIP-712 schema', async () => {
    const wallet = privateKeyToAccount('0x0123456789012345678901234567890123456789012345678901234567890123')
    const action = { type: 'approveBuilderFee' as const, hyperliquidChain: 'Mainnet' as const, signatureChainId: '0xa4b1', maxFeeRate: BUILDER_MAX_FEE_RATE, builder: '0x514c71bb087b8c355232627f3992cabc79043eb6' as const, nonce: 123 }
    const typed = approveBuilderFeeTypedData(action)
    expect(typed.message.maxFeeRate).toBe('0.033%')
    expect(typed.primaryType).toBe('HyperliquidTransaction:ApproveBuilderFee')
    expect(typed.types[typed.primaryType]).toEqual([
      { name: 'hyperliquidChain', type: 'string' }, { name: 'maxFeeRate', type: 'string' },
      { name: 'builder', type: 'address' }, { name: 'nonce', type: 'uint64' },
    ])
    const signable = { domain: typed.domain, types: { 'HyperliquidTransaction:ApproveBuilderFee': typed.types[typed.primaryType] }, primaryType: typed.primaryType, message: { ...typed.message, nonce: BigInt(typed.message.nonce) } }
    const signature = await wallet.signTypedData(signable)
    const { recoverTypedDataAddress } = await import('viem')
    expect((await recoverTypedDataAddress({ ...signable, signature })).toLowerCase()).toBe(wallet.address.toLowerCase())
  })
  it('rejects an agent name that Hyperliquid will refuse before wallet signing', () => {
    expect(() => approveAgentTypedData({ hyperliquidChain: 'Mainnet', signatureChainId: '0xa4b1',
      agentAddress: '0x1111111111111111111111111111111111111111', agentName: 'Hypearliquid Pairs', nonce: 1 }))
      .toThrow(/agent name.*16/i)
  })
  it('uses an approvable name for this extension agent', () => {
    const typed = approveAgentTypedData({ hyperliquidChain: 'Mainnet', signatureChainId: '0xa4b1',
      agentAddress: '0x1111111111111111111111111111111111111111', agentName: AGENT_NAME, nonce: 1 })
    expect(typed.message.agentName.length).toBeGreaterThan(0)
    expect(typed.message.agentName.length).toBeLessThanOrEqual(16)
  })
  it('matches scheduleCancel mainnet signature exactly', async () => {
    const wallet = privateKeyToAccount('0x0123456789012345678901234567890123456789012345678901234567890123')
    const sig = await signL1Action(wallet, { type: 'scheduleCancel' }, 0, true)
    expect(sig).toEqual({ r: '0x6cdfb286702f5917e76cd9b3b8bf678fcc49aec194c02a73e6d4f16891195df9', s: '0x6557ac307fa05d25b8d61f21fb8a938e703b3d9bf575f6717ba21ec61261b2a0', v: 27 })
  })
})
