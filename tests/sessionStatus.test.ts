import { describe, expect, it } from 'vitest'
import { parseSessionStatus } from '../src/ui/sessionStatus'

describe('trading session status', () => {
  it('restores an active wallet and agent after the panel reopens', () => {
    expect(parseSessionStatus({ ok: true, active: true,
      account: '0x1111111111111111111111111111111111111111',
      agent: '0x2222222222222222222222222222222222222222' })).toEqual({
      active: true, account: '0x1111111111111111111111111111111111111111',
      agent: '0x2222222222222222222222222222222222222222',
    })
  })
  it('does not present a failed or incomplete reply as a live session', () => {
    expect(parseSessionStatus({ ok: true, active: false })).toEqual({ active: false })
    expect(parseSessionStatus({ ok: false, active: true })).toBeNull()
    expect(parseSessionStatus({ ok: true, active: true, account: '0x1234' })).toBeNull()
  })
})
