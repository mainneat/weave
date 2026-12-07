import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

class Element {
  id = ''
  className = ''
  textContent = ''
  parentElement = null
  children = []
  style = {}
  attributes = new Map()
  listeners = new Map()
  classList = {
    contains: (name) => this.className.split(' ').includes(name),
    add: (name) => this.classList.toggle(name, true),
    toggle: (name, force) => {
      const names = new Set(this.className.split(' ').filter(Boolean))
      if (force ?? !names.has(name)) names.add(name)
      else names.delete(name)
      this.className = [...names].join(' ')
    },
  }
  get firstElementChild() { return this.children[0] ?? null }
  querySelectorAll(selector) { return selector === '*' ? this.children.flatMap(child => [child, ...child.querySelectorAll('*')]) : [] }
  contains(element) { return this === element || this.children.some(child => child.contains(element)) }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; this.children.push(child) } }
  prepend(child) { child.remove(); child.parentElement = this; this.children.unshift(child) }
  replaceChildren(...children) { for (const child of this.children) child.parentElement = null; this.children = []; this.append(...children) }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null }
  setAttribute(name, value) { this.attributes.set(name, value) }
  getAttribute(name) { return this.attributes.get(name) ?? null }
  removeAttribute(name) { this.attributes.delete(name) }
  toggleAttribute(name, force) { if (force) this.setAttribute(name, ''); else this.removeAttribute(name) }
  addEventListener(name, callback) { this.listeners.set(name, callback) }
  attachShadow() { return new Element() }
  focus() {}
}

describe('Hyperliquid synthetic market header', () => {
  it('mounts in the native chart header and restores the native view when cleared', () => {
    const body = new Element(), head = new Element(), appRoot = new Element()
    const panelContent = new Element(), chartRoot = new Element(), nativeHeader = new Element(), chartBody = new Element()
    panelContent.className = 'panel-content'
    // Hyperliquid's DOM concatenates adjacent market and leverage nodes.
    nativeHeader.textContent = 'BTC-USDC40xMark 58,620'
    const marketSymbol = new Element()
    marketSymbol.textContent = 'BTC-USDC'
    nativeHeader.append(marketSymbol)
    chartRoot.append(nativeHeader, chartBody)
    panelContent.append(chartRoot)
    const listeners = new Map()
    const page = {
      innerWidth: 1440, location: { origin: 'https://app.hyperliquid.xyz' },
      addEventListener: (name, callback) => listeners.set(name, callback),
      postMessage: vi.fn(), setInterval: vi.fn(() => 1), clearInterval: vi.fn(),
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
    }
    const document = {
      body, head, createElement: () => new Element(), createElementNS: () => new Element(),
      getElementById: (id) => id === 'root' ? appRoot : null,
      querySelector: (selector) => selector === '#chart > * > .panel-content' ? panelContent : null,
      querySelectorAll: () => [],
    }
    const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: vi.fn() }, sendMessage: () => Promise.resolve() } }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    runInNewContext(source, { document, window: page, location: page.location, chrome, URL, Intl })
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: {
      id: 'pair-1', name: 'HYPE / BTC', mode: 'synthetic', value: 120, legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }],
    } } })
    expect(body.classList.contains('hypearliquid-synthetic-header')).toBe(true)
    expect(nativeHeader.getAttribute('data-hypearliquid-native-header')).toBe('')
    expect(nativeHeader.children[0].id).toBe('hypearliquid-market-header')
    expect(nativeHeader.children[0].children[0].children[0].textContent).toBe('HYPE / BTC')
    expect(nativeHeader.children[0].children[1].children[1].textContent).toBe('120.00')
    // Without 24h data the change and volume read as dashes.
    expect(nativeHeader.children[0].children[2].children[1].textContent).toBe('—')
    expect(nativeHeader.children[0].children[3].children[1].textContent).toBe('—')
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: {
      id: 'pair-1', name: 'HYPE / BTC', mode: 'synthetic', value: 120, change: -0.0412, volume: 1234567.8, legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }],
    } } })
    const [, mark, change, volume] = nativeHeader.children[0].children
    expect(mark.children[0].textContent).toBe('Synthetic Mark')
    expect(change.children[1].textContent).toBe('-4.12%')
    expect(change.children[1].getAttribute('data-trend')).toBe('down')
    expect(volume.children[1].textContent).toBe('$1,234,568')
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: null } })
    expect(body.classList.contains('hypearliquid-synthetic-header')).toBe(false)
    expect(nativeHeader.getAttribute('data-hypearliquid-native-header')).toBeNull()
    expect(nativeHeader.children.some(child => child.id === 'hypearliquid-market-header')).toBe(false)

    const mobileGrid = new Element()
    const mobileHeader = new Element(), mobileChartPane = new Element(), tvChart = new Element()
    mobileHeader.textContent = 'BTC-USDC 40x 58,620'
    const mobileSymbol = new Element()
    mobileSymbol.textContent = 'BTC-USDC'
    mobileHeader.append(mobileSymbol)
    mobileChartPane.append(tvChart)
    mobileGrid.append(new Element(), mobileHeader, new Element(), mobileChartPane)
    appRoot.append(mobileGrid)
    document.querySelector = () => null
    document.getElementById = (id) => id === 'root' ? appRoot : id === 'tv_chart_container' ? tvChart : null
    page.innerWidth = 700
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: {
      id: 'pair-1', name: 'HYPE / BTC', mode: 'synthetic', value: 120, legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }],
    } } })
    expect(mobileHeader.children[0].id).toBe('hypearliquid-market-header')
  })

  it('stops an orphaned copy from drawing a second header after the extension reloads', () => {
    const body = new Element(), head = new Element(), appRoot = new Element()
    const panelContent = new Element(), chartRoot = new Element(), nativeHeader = new Element(), chartBody = new Element()
    nativeHeader.textContent = 'BTC-USDC 40x 58,620'
    const marketSymbol = new Element()
    marketSymbol.textContent = 'BTC-USDC'
    nativeHeader.append(marketSymbol)
    chartRoot.append(nativeHeader, chartBody)
    panelContent.append(chartRoot)
    const document = {
      body, head, createElement: () => new Element(), createElementNS: () => new Element(),
      getElementById: (id) => id === 'root' ? appRoot : null,
      querySelector: (selector) => selector === '#chart > * > .panel-content' ? panelContent : null,
      querySelectorAll: (selector) => selector === '[id="hypearliquid-market-header"]' ? nativeHeader.children.filter(child => child.id === 'hypearliquid-market-header') : [],
    }
    const payload = { id: 'pair-1', name: 'BTC/ETH', mode: 'synthetic', value: 120, legs: [{ coin: 'BTC', side: 1, weight: 0.5 }, { coin: 'ETH', side: -1, weight: 0.5 }] }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    // Each copy runs in its own isolated world: separate globals, shared page and DOM.
    const copies = [0, 1].map(() => {
      const listeners = new Map()
      const page = { innerWidth: 1440, location: { origin: 'https://app.hyperliquid.xyz' }, addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: vi.fn(),
        postMessage: vi.fn(), setInterval: vi.fn(() => 1), clearInterval: vi.fn(), matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) }
      const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: vi.fn() }, sendMessage: () => Promise.resolve() } }
      return { listeners, page, chrome }
    })
    const send = copy => copy.listeners.get('message')({ source: copy.page, origin: copy.page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload } })
    runInNewContext(source, { document, window: copies[0].page, location: copies[0].page.location, chrome: copies[0].chrome, URL, Intl })
    send(copies[0])
    // The extension reloads: the first copy loses its runtime, a second copy is injected in a fresh world.
    delete copies[0].chrome.runtime.id
    runInNewContext(source, { document, window: copies[1].page, location: copies[1].page.location, chrome: copies[1].chrome, URL, Intl })
    send(copies[1])
    send(copies[0])
    expect(nativeHeader.children.filter(child => child.id === 'hypearliquid-market-header')).toHaveLength(1)
  })

  it('mounts in the market summary when the chart switches to a tabbed flex layout', () => {
    const body = new Element(), head = new Element(), appRoot = new Element()
    const chartShell = new Element(), favorites = new Element(), nativeHeader = new Element(), tabs = new Element(), chartBody = new Element(), tvChart = new Element()
    favorites.setAttribute('data-testid', 'favorites-bar')
    favorites.textContent = 'BTC-USDC ETH-USDC'
    nativeHeader.textContent = 'BTC-USDC 40x 58,620'
    const marketSymbol = new Element()
    marketSymbol.textContent = 'BTC-USDC'
    nativeHeader.append(marketSymbol)
    tabs.textContent = 'Chart Order Book Trades Funding'
    chartBody.append(tvChart)
    chartShell.append(favorites, nativeHeader, tabs, chartBody)
    appRoot.append(chartShell)
    const listeners = new Map()
    let remount
    const page = {
      innerWidth: 1440, location: { origin: 'https://app.hyperliquid.xyz' },
      addEventListener: (name, callback) => listeners.set(name, callback),
      postMessage: vi.fn(), setInterval: vi.fn(callback => { remount = callback; return 1 }), clearInterval: vi.fn(),
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
    }
    const document = {
      body, head, createElement: () => new Element(), createElementNS: () => new Element(),
      getElementById: (id) => id === 'root' ? appRoot : id === 'tv_chart_container' ? tvChart : null,
      querySelector: () => null, querySelectorAll: () => [],
    }
    const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: vi.fn() }, sendMessage: () => Promise.resolve() } }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    runInNewContext(source, { document, window: page, location: page.location, chrome, URL, Intl })
    const payload = { id: 'basket-1', name: 'Perp DEX', mode: 'synthetic', value: 166.8,
      legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'LIT', side: 1, weight: 0.5 }] }
    listeners.get('message')({ source: page, origin: page.location.origin,
      data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload } })
    expect(nativeHeader.getAttribute('data-hypearliquid-native-header')).toBe('')
    expect(nativeHeader.children[0].children[0].children[0].textContent).toBe('Perp DEX')
    expect(favorites.getAttribute('data-hypearliquid-native-header')).toBeNull()

    const resizedHeader = new Element()
    resizedHeader.textContent = 'BTC-USDC 40x 58,620'
    const resizedSymbol = new Element()
    resizedSymbol.textContent = 'BTC-USDC'
    resizedHeader.append(resizedSymbol)
    const narrowShell = new Element()
    narrowShell.append(favorites, tabs, chartBody, resizedHeader)
    appRoot.replaceChildren(narrowShell)
    page.innerWidth = 700
    remount()
    expect(nativeHeader.getAttribute('data-hypearliquid-native-header')).toBeNull()
    expect(resizedHeader.children[0].children[0].children[0].textContent).toBe('Perp DEX')
  })

  it('uses the visible market row when responsive chart content moves to a separate branch', () => {
    const body = new Element(), head = new Element(), appRoot = new Element()
    const chartSection = new Element(), nativeHeader = new Element(), tabs = new Element(), chartPane = new Element(), tvChart = new Element()
    chartSection.id = 'chart'
    chartSection.textContent = 'BTC-USDC 40x 58,620 Chart Order Book Trades Funding'
    chartSection.getBoundingClientRect = () => ({ width: 900, height: 500 })
    nativeHeader.textContent = 'BTC-USDC 40x 58,620'
    const marketSymbol = new Element()
    marketSymbol.textContent = 'BTC-USDC'
    nativeHeader.append(marketSymbol)
    nativeHeader.getBoundingClientRect = () => ({ width: 900, height: 90 })
    tabs.textContent = 'Chart Order Book Trades Funding'
    chartSection.append(nativeHeader, tabs)
    chartPane.append(tvChart)
    appRoot.append(chartSection, chartPane)
    const listeners = new Map()
    const page = { location: { origin: 'https://app.hyperliquid.xyz' },
      addEventListener: (name, callback) => listeners.set(name, callback), postMessage: vi.fn(),
      setInterval: vi.fn(() => 1), clearInterval: vi.fn(),
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }) }
    const document = { body, head, createElement: () => new Element(), createElementNS: () => new Element(),
      getElementById: (id) => id === 'root' ? appRoot : id === 'chart' ? chartSection : id === 'tv_chart_container' ? tvChart : null,
      querySelector: () => null, querySelectorAll: () => [] }
    const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: vi.fn() }, sendMessage: () => Promise.resolve() } }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    runInNewContext(source, { document, window: page, location: page.location, chrome, URL, Intl })
    listeners.get('message')({ source: page, origin: page.location.origin,
      data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: {
        id: 'basket-1', name: 'Perp DEX', mode: 'synthetic', value: 166.8,
        legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'LIT', side: 1, weight: 0.5 }],
      } } })
    expect(nativeHeader.children[0].id).toBe('hypearliquid-market-header')
    expect(tabs.parentElement).toBe(chartSection)
  })

  it('does not replace an unrelated announcement when no chart market row is visible', () => {
    const body = new Element(), head = new Element(), appRoot = new Element(), chartPane = new Element(), tvChart = new Element(), announcement = new Element()
    const symbol = new Element()
    symbol.textContent = 'BTC-USDC'
    announcement.textContent = 'BTC-USDC market update'
    announcement.append(symbol)
    chartPane.append(tvChart)
    appRoot.append(chartPane, announcement)
    const listeners = new Map()
    const page = { location: { origin: 'https://app.hyperliquid.xyz' },
      addEventListener: (name, callback) => listeners.set(name, callback), postMessage: vi.fn(),
      setInterval: vi.fn(() => 1), clearInterval: vi.fn(),
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }) }
    const document = { body, head, createElement: () => new Element(), createElementNS: () => new Element(),
      getElementById: (id) => id === 'root' ? appRoot : id === 'tv_chart_container' ? tvChart : null,
      querySelector: () => null, querySelectorAll: () => [] }
    const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: vi.fn() }, sendMessage: () => Promise.resolve() } }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    runInNewContext(source, { document, window: page, location: page.location, chrome, URL, Intl })
    listeners.get('message')({ source: page, origin: page.location.origin,
      data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: {
        id: 'basket-1', name: 'Perp DEX', mode: 'synthetic', value: 166.8,
        legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'LIT', side: 1, weight: 0.5 }],
      } } })
    expect(announcement.getAttribute('data-hypearliquid-native-header')).toBeNull()
    expect(announcement.children).toEqual([symbol])
  })
})

describe('native side panel bridge', () => {
  it('keeps the page layout intact and connects the chart only while the Chrome panel is open', () => {
    const body = new Element(), head = new Element(), listeners = new Map()
    const portMessages = []
    let connectListener
    let portMessageListener
    let disconnectListener
    const page = {
      innerWidth: 1440, location: { origin: 'https://app.hyperliquid.xyz' },
      addEventListener: (name, callback) => listeners.set(name, callback),
      postMessage: vi.fn(), setInterval: vi.fn(() => 1), clearInterval: vi.fn(),
      matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
    }
    const document = {
      body, head,
      createElement: () => new Element(),
      getElementById: () => null,
      querySelector: () => null, querySelectorAll: () => [],
    }
    const chrome = { runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onConnect: { addListener: callback => { connectListener = callback } }, sendMessage: () => Promise.resolve() } }
    const source = readFileSync(new URL('../src/extension/content.js', import.meta.url), 'utf8')
    runInNewContext(source, { document, window: page, location: page.location, chrome, URL, Intl })
    expect(body.children).toHaveLength(0)
    expect(body.style).toEqual({})
    const port = {
      name: 'HYPEARLIQUID_CHART',
      onMessage: { addListener: callback => { portMessageListener = callback } },
      onDisconnect: { addListener: callback => { disconnectListener = callback } },
      postMessage: message => portMessages.push(message),
    }
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_STATUS', status: 'error', detail: 'Chart unavailable' } })
    connectListener(port)
    expect(body.classList.contains('hypearliquid-panel-open')).toBe(true)
    // A stale error is not replayed to a new panel connection: it would cancel the panel's next request.
    expect(portMessages).toEqual([{ type: 'HYPEARLIQUID_BRIDGE_HELLO' }])
    portMessageListener({ type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'pair-1' } })
    expect(page.postMessage).toHaveBeenCalledWith({ source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id: 'pair-1' } }, page.location.origin)
    listeners.get('message')({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_STATUS', status: 'ready', detail: 'Pair', requestKey: 'request-1' } })
    expect(portMessages).toEqual([{ type: 'HYPEARLIQUID_BRIDGE_HELLO' }, { type: 'NATIVE_CHART_STATUS', status: 'ready', detail: 'Pair', requestKey: 'request-1' }])
    disconnectListener()
    connectListener(port)
    expect(portMessages.slice(-2)).toEqual([{ type: 'HYPEARLIQUID_BRIDGE_HELLO' }, { type: 'NATIVE_CHART_STATUS', status: 'ready', detail: 'Pair', requestKey: 'request-1' }])
    disconnectListener()
    expect(body.classList.contains('hypearliquid-panel-open')).toBe(false)
  })
})
