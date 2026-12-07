import type { Network } from './hyperliquid'

// The extension trades on Hyperliquid mainnet only. Records created by earlier
// builds may still carry `testnet`; they stay readable but can never be executed.
export const EXECUTION_NETWORK: Network = 'mainnet'

export function executionNetworkAvailable(network: Network): boolean {
  return network === EXECUTION_NETWORK
}

export function assertExecutionNetwork(network: Network): void {
  if (!executionNetworkAvailable(network)) throw new Error('This extension executes on Hyperliquid mainnet only.')
}
