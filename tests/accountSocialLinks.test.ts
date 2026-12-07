import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AccountSocialLinks } from '../src/ui/AccountSocialLinks'

describe('Account social links', () => {
  it('offers the supplied X and Telegram destinations as primary links in new tabs', () => {
    const markup = renderToStaticMarkup(createElement(AccountSocialLinks))
    expect(markup).toMatch(/<a[^>]*class="primary-button"[^>]*href="https:\/\/x\.com\/rightclcksaveas"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Follow on X<\/a>/)
    expect(markup).toMatch(/<a[^>]*class="primary-button"[^>]*href="https:\/\/t\.me\/hyperliquidtape"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Join Telegram group<\/a>/)
  })
})
