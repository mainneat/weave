import { describe, expect, it } from 'vitest'
import { EXECUTION_NETWORK, assertExecutionNetwork, executionNetworkAvailable } from '../src/core/tradingGate'

describe('execution network gate', () => {
  it('executes on mainnet', () => {
    expect(EXECUTION_NETWORK).toBe('mainnet')
    expect(executionNetworkAvailable('mainnet')).toBe(true)
    expect(() => assertExecutionNetwork('mainnet')).not.toThrow()
  })

  it('refuses testnet plans left over from earlier builds', () => {
    expect(executionNetworkAvailable('testnet')).toBe(false)
    expect(() => assertExecutionNetwork('testnet')).toThrow(/mainnet only/)
  })
})
