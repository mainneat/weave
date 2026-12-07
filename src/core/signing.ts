import { encode } from '@msgpack/msgpack'
import { hexToBytes, keccak256, type Hex } from 'viem'
import type { PrivateKeyAccount } from 'viem/accounts'

export interface Signature { r: Hex; s: Hex; v: number }
const zero = '0x0000000000000000000000000000000000000000' as const
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0))
  let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  return out
}
function u64be(value: number): Uint8Array {
  const out = new Uint8Array(8)
  let n = BigInt(value)
  for (let i = 7; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n }
  return out
}
export function actionHash(action: unknown, nonce: number, expiresAfter?: number): Hex {
  const tail = expiresAfter === undefined ? [] : [new Uint8Array([0]), u64be(expiresAfter)]
  return keccak256(concat(new Uint8Array(encode(action)), u64be(nonce), new Uint8Array([0]), ...tail))
}
export function splitSignature(hex: Hex): Signature {
  const raw = hex.slice(2)
  const v = parseInt(raw.slice(128, 130), 16)
  return { r: `0x${raw.slice(0,64)}`, s: `0x${raw.slice(64,128)}`, v: v < 27 ? v + 27 : v }
}
export async function signL1Action(account: PrivateKeyAccount, action: unknown, nonce: number, mainnet: boolean, expiresAfter?: number): Promise<Signature> {
  const connectionId = actionHash(action, nonce, expiresAfter)
  const hex = await account.signTypedData({
    domain: { name: 'Exchange', version: '1', chainId: 1337, verifyingContract: zero },
    types: { Agent: [{ name: 'source', type: 'string' }, { name: 'connectionId', type: 'bytes32' }] },
    primaryType: 'Agent',
    message: { source: mainnet ? 'a' : 'b', connectionId },
  })
  return splitSignature(hex)
}
export const approveAgentTypes = {
  'HyperliquidTransaction:ApproveAgent': [
    { name: 'hyperliquidChain', type: 'string' },
    { name: 'agentAddress', type: 'address' },
    { name: 'agentName', type: 'string' },
    { name: 'nonce', type: 'uint64' },
  ],
} as const
export function approveAgentTypedData(action: { hyperliquidChain: 'Mainnet' | 'Testnet'; signatureChainId: string; agentAddress: Hex; agentName: string; nonce: number }) {
  if (action.agentName.length < 1 || action.agentName.length > 16) throw new Error('Agent name must be between 1 and 16 characters')
  return {
    domain: { name: 'HyperliquidSignTransaction', version: '1', chainId: 42161, verifyingContract: zero },
    types: { ...approveAgentTypes, EIP712Domain: [
      { name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' },
    ] },
    primaryType: 'HyperliquidTransaction:ApproveAgent',
    message: action,
  }
}

export const approveBuilderFeeTypes = {
  'HyperliquidTransaction:ApproveBuilderFee': [
    { name: 'hyperliquidChain', type: 'string' },
    { name: 'maxFeeRate', type: 'string' },
    { name: 'builder', type: 'address' },
    { name: 'nonce', type: 'uint64' },
  ],
} as const
export function approveBuilderFeeTypedData(action: { hyperliquidChain: 'Mainnet' | 'Testnet'; signatureChainId: string; maxFeeRate: string; builder: Hex; nonce: number }) {
  return {
    domain: { name: 'HyperliquidSignTransaction', version: '1', chainId: Number.parseInt(action.signatureChainId, 16), verifyingContract: zero },
    types: { ...approveBuilderFeeTypes, EIP712Domain: [
      { name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' },
    ] as const },
    primaryType: 'HyperliquidTransaction:ApproveBuilderFee' as const,
    message: action,
  }
}
