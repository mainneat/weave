import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AccountPanel } from '../src/ui/AccountPanel'

const render = (account = '', agent = '') => renderToStaticMarkup(createElement(AccountPanel, {
  account, agent, busy: false, onEnable: () => {}, onRevoke: () => {}, onExport: () => {},
}))

describe('Account panel', () => {
  it('shows a compact trading action when no agent is enabled', () => {
    const markup = render()
    expect(markup).toContain('Enable trading')
    expect(markup).toContain('Trading access')
    expect(markup).not.toContain('Revoke agent')
    expect(markup).not.toContain('No wallet connected')
    expect(markup).not.toContain('Orders use real funds')
    expect(markup).not.toContain('The agent key lives')
    expect(markup).not.toContain('Recovery includes')
  })
  it('shows account actions and addresses only for an active session', () => {
    const markup = render('0x1234', '0xabcd')
    expect(markup).toContain('Reconnect wallet')
    expect(markup).toContain('Revoke agent')
    expect(markup).toContain('0x1234')
    expect(markup).toContain('0xabcd')
  })
})
