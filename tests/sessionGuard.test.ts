import { describe, expect, it } from 'vitest'
import { assertWalletMatchesSession } from '../src/extension/sessionGuard'

describe('agent revocation target', () => {
  it('accepts the wallet that owns the current session, regardless of address case', () => {
    expect(() => assertWalletMatchesSession('0xABcd', '0xabCD')).not.toThrow()
  })
  it('stops revocation when the selected wallet differs from the displayed session', () => {
    expect(() => assertWalletMatchesSession('0x1111', '0x2222')).toThrow('Switch back to the wallet shown in Account')
  })
})
