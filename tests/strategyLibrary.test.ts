import { describe, expect, it, vi } from 'vitest'
import { Children, Fragment, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LibraryFilters, StrategyLibrary, type LibrarySection } from '../src/ui/StrategyLibrary'
import type { Strategy } from '../src/core/engine'
import { retiredStarterStrategies, starterStrategies } from '../src/ui/starters'

const pair: Strategy = { id: 'p', version: 1, name: 'ETH/BTC', legs: [{ coin: 'ETH', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }] }
const basket: Strategy = { id: 'b', version: 1, name: '$MAJOR', legs: [{ coin: 'BTC', side: 1, weight: 0.4 }, { coin: 'ETH', side: 1, weight: 0.35 }, { coin: 'SOL', side: 1, weight: 0.25 }] }
const starters = starterStrategies(['BTC', 'ETH', 'SOL', 'HYPE', 'LIT', 'io:PRL', 'TAO', 'VVV', 'AAVE', 'UNI', 'xyz:AAPL', 'xyz:TSLA', 'xyz:NVDA', 'xyz:AMD'].map((name, assetId) => ({ name, assetId, szDecimals: 2, maxLeverage: 10, price: 1, mark: 1, at: 1 })))
const render = (chartedId: string | null, favorites: string[] = [], availableStarters = starters, activeSection: LibrarySection = 'all') => renderToStaticMarkup(createElement(Fragment, null,
  createElement(LibraryFilters, { value: activeSection, onChange: () => {} }),
  createElement(StrategyLibrary, { strategies: [pair, basket], activeSection, chartedId, prefs: { order: [], favorites }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters: availableStarters, onTradeStarter: () => {} })))

describe('Home strategy rows', () => {
  it('keeps the library filters in the header, outside scrollable strategy rows', () => {
    const content = renderToStaticMarkup(createElement(StrategyLibrary, { strategies: [pair, basket], activeSection: 'favorites',
      chartedId: null, prefs: { order: [], favorites: ['p'] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {},
      onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} }))
    expect(content).not.toContain('aria-label="Browse strategies"')
    expect(content).toContain('aria-label="Favorites"')
  })
  it('shows All as the selected view and offers every library filter', () => {
    const markup = render(null)
    expect(markup).toContain('class="tabkeys library-nav"')
    expect(markup).toMatch(/aria-current="page"><span class="tabkey-indicator"[^>]*><\/span><span class="tabkey-label">All<\/span><\/button>/)
    for (const label of ['Favorites', 'My pairs', 'My baskets', 'Pairs', 'Baskets']) {
      expect(markup).toContain(`<span class="tabkey-label">${label}</span></button>`)
    }
  })
  it('renders only favorites when the Favorites filter is selected', () => {
    const markup = render(null, ['p', 'starter-btc-eth'], starters, 'favorites')
    expect(markup).toMatch(/aria-current="page"><span class="tabkey-indicator"[^>]*><\/span><span class="tabkey-label">Favorites<\/span><\/button>/)
    expect(markup).toContain('aria-label="Favorites"')
    expect(markup).not.toContain('<span class="section-name">Favorites</span>')
    expect(markup).not.toContain('aria-label="My pairs"')
    expect(markup).not.toContain('aria-label="Pairs"')
    expect(markup).not.toContain('aria-label="Baskets"')
    expect(markup).toContain('Show ETH/BTC on the chart')
  })
  it('renders only its own category when a personal view is selected', () => {
    const markup = render(null, [], starters, 'my-pairs')
    expect(markup).toContain('aria-label="My pairs"')
    expect(markup).not.toContain('<span class="section-name">My pairs</span>')
    expect(markup).not.toContain('aria-label="My baskets"')
    expect(markup).not.toContain('aria-label="Favorites"')
    expect(markup).toContain('Show ETH/BTC on the chart')
    expect(markup).not.toContain('Show $MAJOR on the chart')
  })
  it('shows base pairs and basket themes in their own filters', () => {
    const pairsMarkup = render(null, [], starters, 'pairs')
    expect(pairsMarkup).toContain('aria-label="Pairs"')
    expect(pairsMarkup).not.toContain('<span class="section-name">Pairs</span>')
    expect(pairsMarkup).toContain('aria-label="Show BTC/ETH on the chart"')
    expect(pairsMarkup).not.toContain('aria-label="Crypto baskets"')
    expect(pairsMarkup).not.toContain('aria-label="My pairs"')
    const basketsMarkup = render(null, [], starters, 'baskets')
    expect(basketsMarkup).toContain('aria-label="Crypto baskets"')
    expect(basketsMarkup).toContain('aria-label="HIP-3 baskets"')
    expect(basketsMarkup).not.toContain('aria-label="Pairs"')
    expect(basketsMarkup).not.toContain('aria-label="My baskets"')
  })
  it('keeps base setups fixed and reserves Update for personal strategies', () => {
    const starterMarkup = render('starter-btc-eth')
    expect(starterMarkup).not.toContain('>Build</button>')
    expect(starterMarkup).not.toContain('aria-label="Customize BTC/ETH"')
    expect(starterMarkup).not.toContain('>Update<')
    expect(starterMarkup).toContain('aria-label="Trade BTC/ETH"')
    expect(render('p').match(/>Update</g)).toHaveLength(1)
  })
  it('does not list a preset saved for trade among personal strategies', () => {
    const presetCopy = { ...pair, id: 'starter-btc-eth', name: 'BTC/ETH', origin: 'preset' } as Strategy
    const markup = renderToStaticMarkup(createElement(StrategyLibrary, { strategies: [pair, basket, presetCopy], activeSection: 'my-pairs',
      chartedId: null, prefs: { order: [], favorites: [] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {},
      onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} }))
    expect(markup).toContain('Show ETH/BTC on the chart')
    expect(markup).not.toContain('Show BTC/ETH on the chart')
  })
  it('keeps every category expanded in All', () => {
    const markup = render(null)
    expect(markup).toContain('aria-label="Browse strategies"')
    expect(markup).toContain('<span class="section-name">Favorites</span>')
    expect(markup).toContain('<span class="section-name">My pairs</span>')
    for (const [, id] of [['Favorites', 'favorites'], ['My pairs', 'my-pairs'], ['My baskets', 'my-baskets'], ['Pairs', 'pairs'], ['Baskets', 'baskets']]) {
      expect(markup).toContain(`id="library-${id}"`)
    }
    expect(markup).toContain('aria-label="Favorites"')
    expect(markup).not.toContain('<details')
  })
  it('selects a filter and resets the library scroll position', () => {
    const onSectionChange = vi.fn()
    const scroller = { scrollTop: 320 }
    vi.stubGlobal('document', { getElementById: (id: string) => id === 'main-content' ? scroller : null })
    try {
      const tree = LibraryFilters({ value: 'all', onChange: onSectionChange })
      tree.props.onChange('my-pairs')
      expect(onSectionChange).toHaveBeenCalledWith('my-pairs')
      expect(scroller.scrollTop).toBe(0)
    } finally { vi.unstubAllGlobals() }
  })
  it('offers a chart toggle on every row and Update and Trade pills only on the charted one', () => {
    const markup = render(null)
    expect(markup).toContain('aria-label="Show ETH/BTC on the chart: long ETH, short BTC"')
    expect(markup).toContain('aria-label="Show $MAJOR on the chart: long BTC, long ETH, long SOL"')
    expect(markup).not.toContain('>Update<')
    expect(markup).not.toContain('>Trade<')
    const charted = render('p')
    expect(charted.match(/>Update</g)).toHaveLength(1)
    expect(charted.match(/>Trade</g)).toHaveLength(1)
    expect(charted).toContain('class="row-pill row-pill-trade" aria-label="Trade ETH/BTC"')
  })
  it('names pairs plainly and baskets in capitals with their tickers, without logos', () => {
    const markup = render(null)
    expect(markup).not.toContain('class="token')
    expect(markup).toContain('<strong class="strategy-name">ETH/BTC</strong>')
    expect(markup).toContain('<strong class="strategy-name">$MAJOR</strong><span class="strategy-tickers">($BTC $ETH $SOL)</span>')
    expect(markup).toContain('<strong class="strategy-name">AI CRYPTO / SEMIS</strong><span class="strategy-tickers">($VVV $TAO / $NVDA $AMD)</span>')
  })
  it('marks only the strategy drawn on the chart', () => {
    const markup = render('b')
    expect(markup).toContain('aria-pressed="true" aria-label="Show $MAJOR on the chart')
    expect(markup.match(/data-charted="true"/g)).toHaveLength(1)
    expect(markup).toContain('aria-label="Update $MAJOR"')
  })
  it('shows personal sections and every available base category without collapsed groups or setup copy', () => {
    const markup = render(null)
    expect(markup).not.toContain('Click one to show it on the chart.')
    expect(markup).not.toContain('>Strategies<')
    expect(markup).toContain('My baskets')
    expect(markup).toContain('My pairs')
    for (const category of ['Pairs', 'Crypto baskets', 'HIP-3 baskets', 'Mixed baskets', 'Relative baskets']) expect(markup).toContain(`aria-label="${category}"`)
    expect(markup).not.toContain('Starter setups')
    expect(markup).not.toContain('Examples from live markets')
    expect(markup).not.toContain('<details')
    expect(markup).not.toContain('<summary')
    expect(markup).not.toContain('aria-label="Customize BTC/ETH"')
    expect(markup).toContain('aria-label="Show BTC/ETH on the chart"')
  })
  it('offers persistent favorites for base pairs and baskets and displays selected ones in Favorites', () => {
    const markup = render(null, ['p', 'starter-btc-eth', 'starter-mixed-ai-crypto-semis'])
    expect(markup).toContain('aria-label="Favorites"')
    expect(markup).toContain('aria-label="My pairs"')
    expect(markup).toContain('aria-label="Remove BTC/ETH from favorites" aria-pressed="true"')
    expect(markup).toContain('aria-label="Remove AI crypto / semis from favorites" aria-pressed="true"')
    expect(markup).toContain('aria-label="Add BTC/SOL to favorites" aria-pressed="false"')
    // A starred row moves to Favorites and leaves its own list, so it shows once.
    expect(markup.match(/aria-label="Show BTC\/ETH on the chart"/g)).toHaveLength(1)
    expect(markup.match(/aria-label="Show ETH\/BTC on the chart: long ETH, short BTC"/g)).toHaveLength(1)
    expect(markup.match(/<section[^>]*aria-label="Favorites"[\s\S]*?<\/section>/)?.[0]).toContain('Show BTC/ETH on the chart')
  })
  it('keeps every base category visible while market data is unavailable', () => {
    const markup = render(null, [], [])
    for (const category of ['Pairs', 'Crypto baskets', 'HIP-3 baskets', 'Mixed baskets', 'Relative baskets']) expect(markup).toContain(`aria-label="${category}"`)
    expect(markup).not.toContain('<details')
  })
  it('shows a saved two-market same-side strategy in My baskets', () => {
    const thematic: Strategy = { id: 'privacy', version: 1, name: 'Privacy', legs: [
      { coin: 'ZEC', side: 1, weight: 0.5 }, { coin: 'XMR', side: 1, weight: 0.5 },
    ] }
    const markup = renderToStaticMarkup(createElement(StrategyLibrary, { strategies: [pair, thematic], chartedId: null,
      prefs: { order: [], favorites: [] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {}, onPreview: () => {},
      onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} }))
    const basketsSection = markup.match(/<section[^>]*aria-label="My baskets"[\s\S]*?<\/section>/)?.[0]
    const pairsSection = markup.match(/<section[^>]*aria-label="My pairs"[\s\S]*?<\/section>/)?.[0]
    expect(basketsSection).toContain('Privacy')
    expect(pairsSection).not.toContain('Privacy')
  })
  it('keeps every discontinued starter favorite visible without a Trade action', () => {
    const legacyIds = [
      'starter-tao-render', 'starter-nvda-tsla', 'starter-crypto-majors-beta', 'starter-crypto-ai-majors',
      'starter-hip3-equities-semis', 'starter-hip3-semis-equities', 'starter-mixed-ai', 'starter-mixed-pearl',
    ]
    expect(retiredStarterStrategies.map(starter => starter.id)).toEqual(legacyIds)
    const markup = render(null, legacyIds)
    expect(markup).toContain('Equities / semis')
    expect(markup).toContain('Pearl + HYPE / BTC + NVDA')
    expect(markup.match(/Retired preset/g)).toHaveLength(legacyIds.length)
    expect(markup).toContain('aria-label="Remove Pearl + HYPE / BTC + NVDA from favorites"')
    expect(markup).not.toContain('>Trade<')
    expect(render('starter-mixed-pearl', legacyIds)).not.toContain('>Trade<')
  })
  it('returns keyboard focus to the original row after removing a preset from Favorites', () => {
    const onFavorite = vi.fn()
    const focus = vi.fn()
    const original = { dataset: { libraryItem: 'starter-btc-eth' }, closest: () => null, querySelector: () => ({ focus }) }
    const shortcut = { dataset: { libraryItem: 'starter-btc-eth' }, closest: () => ({}), querySelector: () => null }
    vi.stubGlobal('document', { querySelectorAll: () => [shortcut, original] })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => callback())
    try {
      const tree = StrategyLibrary({ strategies: [pair, basket], chartedId: null, prefs: { order: [], favorites: ['starter-btc-eth'] }, onFavorite, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} })
      const find = (node: any): any => node?.props?.['aria-label'] === 'Remove BTC/ETH from favorites' ? node : Children.toArray(node?.props?.children).map(find).find(Boolean)
      const button = find(tree)
      expect(button).toBeTruthy()
      button.props.onClick()
      expect(onFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'starter-btc-eth' }))
      expect(focus).toHaveBeenCalledTimes(1)
      expect(focus).toHaveBeenCalledWith()
    } finally { vi.unstubAllGlobals() }
  })
  it('moves focus to the library when a retired favorite is removed', () => {
    const onFavorite = vi.fn()
    const focus = vi.fn()
    const retired = { dataset: { libraryItem: 'starter-mixed-pearl' }, closest: () => ({}), querySelector: () => null }
    vi.stubGlobal('document', { querySelectorAll: () => [retired], querySelector: () => ({ focus }) })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => callback())
    try {
      const tree = StrategyLibrary({ strategies: [pair, basket], chartedId: null, prefs: { order: [], favorites: ['starter-mixed-pearl'] }, onFavorite, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} })
      const find = (node: any): any => node?.props?.['aria-label'] === 'Remove Pearl + HYPE / BTC + NVDA from favorites' ? node : Children.toArray(node?.props?.children).map(find).find(Boolean)
      find(tree).props.onClick()
      expect(onFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'starter-mixed-pearl' }))
      expect(focus).toHaveBeenCalledTimes(1)
    } finally { vi.unstubAllGlobals() }
  })
  it('keeps a focus target when the retired favorite is the only row', () => {
    const focus = vi.fn()
    const retired = { dataset: { libraryItem: 'starter-mixed-pearl' }, closest: () => ({}), querySelector: () => null }
    vi.stubGlobal('document', { querySelectorAll: () => [retired], querySelector: (selector: string) => selector === '.home-view' ? { focus } : null })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => callback())
    try {
      const tree = StrategyLibrary({ strategies: [], chartedId: null, prefs: { order: [], favorites: ['starter-mixed-pearl'] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters: [], onTradeStarter: () => {} })
      const find = (node: any): any => node?.props?.['aria-label'] === 'Remove Pearl + HYPE / BTC + NVDA from favorites' ? node : Children.toArray(node?.props?.children).map(find).find(Boolean)
      expect(tree.props.tabIndex).toBe(-1)
      find(tree).props.onClick()
      expect(focus).toHaveBeenCalledTimes(1)
    } finally { vi.unstubAllGlobals() }
  })
  it('moves keyboard focus to the star of the row in Favorites when adding a base pair', () => {
    const onFavorite = vi.fn()
    const focus = vi.fn()
    const listed = { dataset: { libraryItem: 'starter-btc-sol' }, closest: () => null, querySelector: () => null }
    const moved = { dataset: { libraryItem: 'starter-btc-sol' }, closest: () => ({}), querySelector: (selector: string) => selector === '.market-favorite' ? { focus } : null }
    vi.stubGlobal('document', { querySelectorAll: () => [listed, moved], querySelector: () => null })
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => callback())
    try {
      const tree = StrategyLibrary({ strategies: [], chartedId: null, prefs: { order: [], favorites: [] }, onFavorite, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {} })
      const find = (node: any): any => node?.props?.['aria-label'] === 'Add BTC/SOL to favorites' ? node : Children.toArray(node?.props?.children).map(find).find(Boolean)
      find(tree).props.onClick()
      expect(onFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 'starter-btc-sol' }))
      expect(focus).toHaveBeenCalledTimes(1)
    } finally { vi.unstubAllGlobals() }
  })
  it('renders each section header as a row that folds its list', () => {
    const markup = render(null)
    expect(markup).toMatch(/<button type="button" class="section-line" aria-expanded="true" aria-controls="library-pairs-rows"><span class="section-name">Pairs<\/span>/)
    expect(markup).toContain('id="library-pairs-rows"')
  })
  it('says markets are loading, or unavailable, instead of saying none exist', () => {
    const base = { strategies: [], activeSection: 'pairs' as LibrarySection, chartedId: null, prefs: { order: [], favorites: [] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters: [], onTradeStarter: () => {} }
    expect(renderToStaticMarkup(createElement(StrategyLibrary, { ...base, marketStatus: 'loading' }))).toContain('Loading markets…')
    expect(renderToStaticMarkup(createElement(StrategyLibrary, { ...base, marketStatus: 'error' }))).toContain('Markets unavailable. Check your connection; retrying.')
    expect(renderToStaticMarkup(createElement(StrategyLibrary, { ...base, marketStatus: 'loading' }))).not.toContain('No markets')
  })
  it('offers to build a pair or basket from an empty list', () => {
    const markup = renderToStaticMarkup(createElement(StrategyLibrary, { strategies: [], activeSection: 'all', chartedId: null, prefs: { order: [], favorites: [] }, onFavorite: () => {}, onMove: () => {}, onDelete: () => {}, onPreview: () => {}, onUpdate: () => {}, onTrade: () => {}, starters, onTradeStarter: () => {}, onBuild: () => {} }))
    expect(markup).toContain('>Build a pair</button>')
    expect(markup).toContain('>Build a basket</button>')
  })
})
