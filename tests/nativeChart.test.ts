import { afterEach, describe, expect, it, vi } from 'vitest'
import { installNativeChartBridge, projectSyntheticMarkers, sampleIntervalFor, syntheticHeader, validSelection } from '../src/extension/native-chart'

const candles = {
  '1d': {
    HYPE: [{ t: 3_600_000, o: '20', c: '20' }, { t: 7_200_000, o: '20', c: '20' }],
    BTC: [{ t: 3_600_000, o: '100', c: '100' }, { t: 7_200_000, o: '100', c: '100' }],
  },
  '1h': {
    HYPE: [{ t: 3_600_000, o: '20', c: '20' }, { t: 7_200_000, o: '20', c: '20' }],
    BTC: [{ t: 3_600_000, o: '100', c: '100' }, { t: 7_200_000, o: '100', c: '100' }],
  },
  '1m': {
    HYPE: [{ t: 3_600_000, o: '20', c: '22' }, { t: 3_660_000, o: '22', c: '18' }, { t: 3_720_000, o: '18', c: '18' }, { t: 3_780_000, o: '18', c: '20' }, { t: 3_840_000, o: '20', c: '20' }, { t: 3_900_000, o: '20', c: '20' }],
    BTC: [0,1,2,3,4,5].map(i => ({ t: 3_600_000 + i * 60_000, o: '100', c: '100' })),
  },
}

describe('native Hyperliquid chart bridge', () => {
  afterEach(() => vi.restoreAllMocks())
  it('uses an interval that still has older candles when a daily chart scrolls back', () => {
    const now = 1_800_000_000_000
    const month = 30 * 86_400_000
    expect(sampleIntervalFor('1D', month, now - 2 * 365 * 86_400_000, now)).toBe('4h')
    expect(sampleIntervalFor('1D', month, now - 7 * 365 * 86_400_000, now)).toBe('1d')
    expect(sampleIntervalFor('1D', month, now - month, now)).toBe('1h')
  })
  it('uses the same Base 100 projection for the header as for the chart', () => {
    const basket = { id: 'basket-1', name: 'HYPE / BTC', mode: 'synthetic' as const, reference: { HYPE: 20, BTC: 100 }, legs: [
      { coin: 'HYPE', side: 1 as const, weight: 0.5 }, { coin: 'BTC', side: -1 as const, weight: 0.5 },
    ] }
    expect(syntheticHeader(basket, { HYPE: 24, BTC: 80 })).toEqual({
      id: 'basket-1', name: 'HYPE / BTC', mode: 'synthetic', value: 120, change: null, volume: null,
      legs: basket.legs,
    })
    // 24h ago both legs sat at the reference: the index was 100, so it is up 20%; volume is the legs' sum.
    expect(syntheticHeader(basket, { HYPE: 24, BTC: 80 }, { HYPE: 20, BTC: 100 }, 1_500_000)).toEqual(expect.objectContaining({ value: 120, change: expect.closeTo(0.2, 10), volume: 1_500_000 }))
    expect(syntheticHeader(basket, { HYPE: 24, BTC: 80 }, { HYPE: 20 })).toEqual(expect.objectContaining({ change: null }))
    expect(syntheticHeader(basket, { HYPE: 24 })).toEqual(expect.objectContaining({ value: null }))
    expect(syntheticHeader(basket, { HYPE: 20, BTC: 300 })).toEqual(expect.objectContaining({ value: 0 }))
  })
  it('projects actual leg levels into distinct synthetic entry and liquidation scenarios', () => {
    const basket = { id: 'basket-1', mode: 'synthetic' as const, reference: { HYPE: 20, BTC: 100 }, legs: [
      { coin: 'HYPE', side: 1 as const, weight: 0.5 }, { coin: 'BTC', side: -1 as const, weight: 0.5 },
    ] }
    const markers = { strategyId: 'basket-1', operationId: 'open-1', legs: [
      { coin: 'HYPE', entry: 22, mark: 24, liquidation: 15 },
      { coin: 'BTC', entry: 90, mark: 80, liquidation: 120 },
    ] }
    const lines = projectSyntheticMarkers(basket, markers)
    expect(lines.map(line => line.key)).toEqual(['entry', 'liquidation:HYPE', 'liquidation:BTC'])
    expect(lines[0].price).toBeCloseTo(110)
    expect(lines[1].price).toBeCloseTo(97.5)
    expect(lines[2].price).toBeCloseTo(100)
    expect(lines[1].text).toContain('HYPE LIQ SCENARIO')
    expect(projectSyntheticMarkers(basket, { ...markers, legs: [markers.legs[0], { ...markers.legs[1], liquidation: null }] })).toHaveLength(2)
  })
  it('accepts the full HIP-3 coin name for chart data', () => {
    expect(validSelection({ id: 'basket-1', name: 'HIP-3 pair', network: 'mainnet', mode: 'synthetic', legs: [{ coin: 'xyz:AAPL', side: 1, weight: 50 }, { coin: 'cash:NVDA', side: -1, weight: 50 }] })).toBe(true)
  })
  it('uses the existing TradingView widget and its datafeed for a synthetic basket', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(4_200_000)
    const listeners = new Map<string, (event: any) => void>()
    let currentSymbol = 'HYPERLIQUID:HYPE'
    let symbolChanged = () => {}
    const setSymbol = vi.fn(async (symbol: string) => { currentSymbol = symbol; return true })
    const setChartType = vi.fn(async (_type: number) => {})
    const setResolution = vi.fn(async (_resolution: string) => true)
    const setVisibleRange = vi.fn(async (_range: { from: number; to: number }) => {})
    const createShape = vi.fn(async (_point: { price: number }, _options: { text: string; shape: string; disableSave: boolean }) => `shape-${createShape.mock.calls.length}`)
    const removeEntity = vi.fn()
    const setPoints = vi.fn()
    const originalResolve = vi.fn()
    const sockets: any[] = []
    class FakeWebSocket {
      onopen?: () => void
      onmessage?: (event: { data: string }) => void
      onclose?: () => void
      onerror?: () => void
      send = vi.fn()
      close = vi.fn()
      constructor(_url: string) { sockets.push(this) }
    }
    let options: any
    class Widget {
      constructor(value: any) { options = value }
      activeChart() { return { symbol: () => currentSymbol.startsWith('HYPEARLIQUID_') ? 'Pair' : currentSymbol, symbolExt: () => ({ ticker: currentSymbol }), chartType: () => 2, resolution: () => '60', setSymbol, setChartType, setResolution, setVisibleRange, createShape, removeEntity, getShapeById: () => ({ setPoints }), onSymbolChanged: () => ({ subscribe: (_context: unknown, callback: () => void) => { symbolChanged = callback } }) } }
      onChartReady(callback: () => void) { callback() }
    }
    const page: any = {
      location: { origin: 'https://app.hyperliquid.xyz' },
      TradingView: { widget: Widget },
      WebSocket: FakeWebSocket,
      addEventListener: (type: string, callback: (event: any) => void) => listeners.set(type, callback),
      postMessage: vi.fn(),
      setInterval: vi.fn(() => 1), clearInterval: vi.fn(), setTimeout: vi.fn((callback: () => void) => { queueMicrotask(callback); return 1 }), clearTimeout: vi.fn(),
      fetch: vi.fn(async (_url: string, request: { body: string }) => {
        const { coin, interval } = JSON.parse(request.body).req as { coin: 'HYPE' | 'BTC'; interval: '1d' | '1h' | '1m' }
        return { ok: true, json: async () => candles[interval][coin] }
      }),
    }
    installNativeChartBridge(page)
    new page.TradingView.widget({ container: 'tv_chart_container', datafeed: { resolveSymbol: originalResolve, getBars: vi.fn(), subscribeBars: vi.fn(), unsubscribeBars: vi.fn() } })
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id: 'basket-1', name: 'Pair', network: 'mainnet', mode: 'synthetic', requestKey: 'request-1', legs: [{ coin: 'HYPE', side: 1, weight: 50 }, { coin: 'BTC', side: -1, weight: 50 }] } } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(1))
    expect(page.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'CHART_STATUS', status: 'ready', requestKey: 'request-1' }), page.location.origin)
    expect(setChartType).toHaveBeenCalledWith(1)
    expect(setResolution).not.toHaveBeenCalled()
    expect(setVisibleRange).not.toHaveBeenCalled()
    expect(JSON.parse(page.fetch.mock.calls[0][1].body).req).toEqual(expect.objectContaining({ interval: '1d', startTime: 0 }))
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'CHART_MARKS', payload: { strategyId: 'basket-1', marks: { HYPE: 24, BTC: 80 } } } })
    await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledWith(expect.objectContaining({ source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: expect.objectContaining({ id: 'basket-1', value: 120 }) }), page.location.origin))
    // A responsive TradingView rebuild may briefly report its native ticker while
    // the selected synthetic chart is still active. A mark tick must keep its header.
    const syntheticSymbol = currentSymbol
    currentSymbol = 'HYPERLIQUID:BTC'
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'CHART_MARKS', payload: { strategyId: 'basket-1', marks: { HYPE: 24, BTC: 80 } } } })
    expect(page.postMessage.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ type: 'CHART_HEADER', payload: expect.objectContaining({ id: 'basket-1' }) }))
    currentSymbol = syntheticSymbol
    symbolChanged()
    expect(page.postMessage.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({ type: 'CHART_HEADER', payload: expect.objectContaining({ id: 'basket-1' }) }))
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'CHART_MARKERS', payload: { strategyId: 'basket-1', operationId: 'open-1', legs: [
      { coin: 'HYPE', entry: 22, mark: 24, liquidation: 15 }, { coin: 'BTC', entry: 90, mark: 80, liquidation: 120 },
    ] } } })
    await vi.waitFor(() => expect(createShape).toHaveBeenCalledTimes(3))
    expect(createShape.mock.calls[0][1]).toEqual(expect.objectContaining({ shape: 'horizontal_line', text: 'ENTRY REF', disableSave: true }))
    expect(createShape.mock.calls[1][1].text).toContain('HYPE LIQ SCENARIO')
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'CHART_MARKERS', payload: { strategyId: 'basket-1', operationId: 'open-1', legs: [
      { coin: 'HYPE', entry: 22, mark: 26, liquidation: 15 }, { coin: 'BTC', entry: 90, mark: 80, liquidation: 120 },
    ] } } })
    await vi.waitFor(() => expect(setPoints).toHaveBeenCalledTimes(1))
    expect(createShape).toHaveBeenCalledTimes(3)
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'CHART_MARKERS', payload: null } })
    await vi.waitFor(() => expect(removeEntity).toHaveBeenCalledTimes(3))
    const symbol = setSymbol.mock.calls[0][0]
    expect(symbol).toMatch(/^HYPEARLIQUID_/)
    const symbolInfo = await new Promise<any>((resolve, reject) => options.datafeed.resolveSymbol(symbol, resolve, reject))
    expect(symbolInfo.visible_plots_set).toBe('ohlc')
    expect(symbolInfo.description).toBe('Pair')
    expect(symbolInfo.exchange).toBe('')
    expect(symbolInfo.name).toBe('Pair')
    const bars = await new Promise<any[]>((resolve, reject) => options.datafeed.getBars(symbolInfo, '3', { from: 0, to: 4_200, countBack: 100 }, resolve, reject))
    expect(bars).toEqual([
      { time: 3_600_000, open: 100, high: 105, low: 95, close: 95 },
      { time: 3_780_000, open: 95, high: 100, low: 95, close: 100 },
    ])
    expect(JSON.parse(page.fetch.mock.calls.at(-1)[1].body).req.interval).toBe('1m')
    const indicatorBars = await new Promise<any[]>((resolve, reject) => options.datafeed.getBars(symbolInfo, '3', { from: 3_780, to: 4_200, countBack: 3 }, resolve, reject))
    expect(indicatorBars.map(bar => bar.time)).toEqual([3_600_000, 3_780_000])
    let transientFailure = true
    page.fetch.mockImplementation(async (_url: string, request: { body: string }) => {
      const { coin, interval } = JSON.parse(request.body).req as { coin: 'HYPE' | 'BTC'; interval: '1m' }
      if (coin === 'HYPE' && transientFailure) { transientFailure = false; return { ok: false, status: 503 } }
      return { ok: true, json: async () => candles[interval][coin] }
    })
    const retriedBars = await new Promise<any[]>((resolve, reject) => options.datafeed.getBars(symbolInfo, '3', { from: 0, to: 4_200, countBack: 100 }, resolve, reject))
    expect(retriedBars).toHaveLength(2)
    expect(transientFailure).toBe(false)
    page.fetch.mockImplementation(async (_url: string, request: { body: string }) => {
      const { coin, interval } = JSON.parse(request.body).req as { coin: 'HYPE' | 'BTC'; interval: '1h' | '1m' }
      const rows = candles[interval][coin]
      return { ok: true, json: async () => interval === '1m' && coin === 'BTC' ? rows.filter(row => row.t !== 3_660_000) : rows }
    })
    const withGap = await new Promise<any[]>((resolve, reject) => options.datafeed.getBars(symbolInfo, '3', { from: 0, to: 4_200, countBack: 100 }, resolve, reject))
    expect(withGap.map(bar => bar.time)).toEqual([3_780_000])
    options.datafeed.resolveSymbol('HYPERLIQUID:HYPE', () => {}, () => {})
    expect(originalResolve).toHaveBeenCalledTimes(1)
    const onTick = vi.fn()
    options.datafeed.subscribeBars(symbolInfo, '3', onTick, 'subscriber-1', vi.fn())
    sockets[0].onopen()
    sockets[0].onmessage({ data: JSON.stringify({ channel: 'candle', data: { s: 'HYPE', i: '3m', t: 3_780_000, o: '18', c: '24' } }) })
    sockets[0].onmessage({ data: JSON.stringify({ channel: 'candle', data: { s: 'BTC', i: '3m', t: 3_780_000, o: '100', c: '100' } }) })
    expect(onTick).toHaveBeenCalledWith(expect.objectContaining({ time: 3_780_000, open: 95, low: 95 }))
    expect(onTick.mock.calls[0][0].high).toBeCloseTo(110)
    expect(onTick.mock.calls[0][0].close).toBeCloseTo(110)
    options.datafeed.unsubscribeBars('subscriber-1')
    expect(sockets[0].close).toHaveBeenCalled()
    currentSymbol = 'HYPERLIQUID:BTC'
    symbolChanged()
    expect(page.postMessage).toHaveBeenCalledWith({ source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: null }, page.location.origin)
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id: 'basket-1', name: 'Pair', network: 'mainnet', mode: 'synthetic', legs: [{ coin: 'HYPE', side: 1, weight: 50 }, { coin: 'BTC', side: -1, weight: 50 }] } } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(2))
    expect(page.fetch.mock.calls.filter(([, request]: any[]) => JSON.parse(request.body).req.interval === '1d')).toHaveLength(2)
    vi.spyOn(Date, 'now').mockReturnValue(4_801_000)
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id: 'basket-1', name: 'Pair', network: 'mainnet', mode: 'synthetic', legs: [{ coin: 'HYPE', side: 1, weight: 50 }, { coin: 'BTC', side: -1, weight: 50 }] } } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(3))
    expect(page.fetch.mock.calls.filter(([, request]: any[]) => JSON.parse(request.body).req.interval === '1d')).toHaveLength(4)
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'RESTORE_MARKET' } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenLastCalledWith('HYPERLIQUID:BTC'))
    expect(setChartType).toHaveBeenCalledWith(2)
    expect(setResolution).not.toHaveBeenCalled()
    expect(page.postMessage).toHaveBeenCalledWith({ source: 'HYPEARLIQUID_NATIVE_HOOK', type: 'CHART_HEADER', payload: null }, page.location.origin)
    setSymbol.mockResolvedValueOnce(false)
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id: 'basket-1', name: 'Pair', network: 'mainnet', mode: 'synthetic', requestKey: 'rejected-request', legs: [{ coin: 'HYPE', side: 1, weight: 50 }, { coin: 'BTC', side: -1, weight: 50 }] } } })
    await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'CHART_STATUS', status: 'error', requestKey: 'rejected-request' }), page.location.origin))
  })
  it('preserves the native market across overlapping basket selections', async () => {
    const listeners = new Map<string, (event: any) => void>()
    let currentSymbol = 'HYPERLIQUID:HYPE'
    let finishFirstType: () => void = () => {}
    const firstType = new Promise<void>(resolve => { finishFirstType = resolve })
    const setChartType = vi.fn().mockImplementationOnce(() => firstType).mockResolvedValue(undefined)
    const setSymbol = vi.fn(async (symbol: string) => { currentSymbol = symbol })
    const chart = { symbol: () => currentSymbol, symbolExt: () => ({ ticker: currentSymbol }), chartType: () => 2,
      resolution: () => '60', setSymbol, setChartType, setResolution: vi.fn(async () => true), setVisibleRange: vi.fn(),
      onSymbolChanged: () => ({ subscribe: vi.fn() }) }
    class Widget { activeChart() { return chart } onChartReady(callback: () => void) { callback() } }
    const page: any = { location: { origin: 'https://app.hyperliquid.xyz' }, TradingView: { widget: Widget },
      addEventListener: (type: string, callback: (event: any) => void) => listeners.set(type, callback), postMessage: vi.fn(),
      fetch: vi.fn(async () => ({ ok: true, json: async () => [{ t: 86_400_000, o: '10', c: '10' }] })) }
    installNativeChartBridge(page)
    new page.TradingView.widget({ container: 'tv_chart_container', datafeed: { resolveSymbol: vi.fn(), getBars: vi.fn(), subscribeBars: vi.fn(), unsubscribeBars: vi.fn() } })
    const select = (id: string) => listeners.get('message')!({ source: page, origin: page.location.origin, data: {
      source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id, name: id, network: 'mainnet', mode: 'synthetic',
        legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }] },
    } })
    select('first')
    await vi.waitFor(() => expect(setChartType).toHaveBeenCalledTimes(1))
    select('second')
    expect(setChartType).toHaveBeenCalledTimes(1)
    finishFirstType()
    await vi.waitFor(() => expect(setChartType).toHaveBeenCalledTimes(2))
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'RESTORE_MARKET' } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenLastCalledWith('HYPERLIQUID:HYPE'))
    expect(chart.setResolution).not.toHaveBeenCalled()
    expect(chart.setVisibleRange).not.toHaveBeenCalled()
  })
  it('keeps the latest basket when an earlier symbol change finishes late', async () => {
    const listeners = new Map<string, (event: any) => void>()
    let currentSymbol = 'HYPERLIQUID:HYPE'
    let finishFirst: () => void = () => {}
    const setSymbol = vi.fn((symbol: string) => symbol.includes('_first_')
      ? new Promise<void>(resolve => { finishFirst = () => { currentSymbol = symbol; resolve() } })
      : Promise.resolve().then(() => { currentSymbol = symbol }))
    const chart = { symbol: () => currentSymbol, symbolExt: () => ({ ticker: currentSymbol }), chartType: () => 2,
      setSymbol, setChartType: vi.fn(async () => {}), onSymbolChanged: () => ({ subscribe: vi.fn() }) }
    class Widget { activeChart() { return chart } onChartReady(callback: () => void) { callback() } }
    const page: any = { location: { origin: 'https://app.hyperliquid.xyz' }, TradingView: { widget: Widget },
      addEventListener: (type: string, callback: (event: any) => void) => listeners.set(type, callback), postMessage: vi.fn(),
      fetch: vi.fn(async () => ({ ok: true, json: async () => [{ t: 86_400_000, o: '10', c: '10' }] })) }
    installNativeChartBridge(page)
    new page.TradingView.widget({ container: 'tv_chart_container', datafeed: { resolveSymbol: vi.fn(), getBars: vi.fn(), subscribeBars: vi.fn(), unsubscribeBars: vi.fn() } })
    const select = (id: string) => listeners.get('message')!({ source: page, origin: page.location.origin, data: {
      source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id, name: id, network: 'mainnet', mode: 'synthetic',
        legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }] },
    } })
    select('first')
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(1))
    select('second')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(setSymbol).toHaveBeenCalledTimes(1)
    finishFirst()
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(2))
    expect(currentSymbol).toContain('_second_')
  })
  it('unblocks later selections if a chart action never settles', async () => {
    const listeners = new Map<string, (event: any) => void>()
    const realTimeout = globalThis.setTimeout
    let expire: () => void = () => {}
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void, delay: number) => {
      if (delay === 15_000) { expire = handler; return 999999 as any }
      return realTimeout(handler, delay)
    }) as typeof setTimeout)
    let currentSymbol = 'HYPERLIQUID:HYPE'
    const setSymbol = vi.fn((symbol: string) => symbol.includes('_first_')
      ? new Promise<void>(() => {}) : Promise.resolve().then(() => { currentSymbol = symbol }))
    const chart = { symbol: () => currentSymbol, symbolExt: () => ({ ticker: currentSymbol }), chartType: () => 2,
      setSymbol, setChartType: vi.fn(async () => {}), onSymbolChanged: () => ({ subscribe: vi.fn() }) }
    class Widget { activeChart() { return chart } onChartReady(callback: () => void) { callback() } }
    const page: any = { location: { origin: 'https://app.hyperliquid.xyz' }, TradingView: { widget: Widget },
      addEventListener: (type: string, callback: (event: any) => void) => listeners.set(type, callback), postMessage: vi.fn(),
      fetch: vi.fn(async () => ({ ok: true, json: async () => [{ t: 86_400_000, o: '10', c: '10' }] })) }
    installNativeChartBridge(page)
    new page.TradingView.widget({ container: 'tv_chart_container', datafeed: { resolveSymbol: vi.fn(), getBars: vi.fn(), subscribeBars: vi.fn(), unsubscribeBars: vi.fn() } })
    const select = (id: string) => listeners.get('message')!({ source: page, origin: page.location.origin, data: {
      source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: { id, name: id, network: 'mainnet', mode: 'synthetic',
        legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }] },
    } })
    select('first')
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(1))
    select('second')
    await new Promise(resolve => realTimeout(resolve, 0))
    expect(setSymbol).toHaveBeenCalledTimes(1)
    expire()
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(2))
    expect(currentSymbol).toContain('_second_')
  })
  it('accepts a chart that finishes loading after the action timeout', async () => {
    const listeners = new Map<string, (event: any) => void>()
    const realTimeout = globalThis.setTimeout
    let expire: () => void = () => {}, finish: () => void = () => {}
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void, delay: number) => {
      if (delay === 15_000) { expire = handler; return 999999 as any }
      return realTimeout(handler, delay)
    }) as typeof setTimeout)
    let currentSymbol = 'HYPERLIQUID:HYPE'
    const setSymbol = vi.fn((symbol: string) => new Promise<void>(resolve => { finish = () => { currentSymbol = symbol; resolve() } }))
    const chart = { symbol: () => currentSymbol, symbolExt: () => ({ ticker: currentSymbol }), chartType: () => 2,
      setSymbol, setChartType: vi.fn(async () => {}), onSymbolChanged: () => ({ subscribe: vi.fn() }) }
    class Widget { activeChart() { return chart } onChartReady(callback: () => void) { callback() } }
    const page: any = { location: { origin: 'https://app.hyperliquid.xyz' }, TradingView: { widget: Widget },
      addEventListener: (type: string, callback: (event: any) => void) => listeners.set(type, callback), postMessage: vi.fn(),
      fetch: vi.fn(async () => ({ ok: true, json: async () => [{ t: 86_400_000, o: '10', c: '10' }] })) }
    installNativeChartBridge(page)
    new page.TradingView.widget({ container: 'tv_chart_container', datafeed: { resolveSymbol: vi.fn(), getBars: vi.fn(), subscribeBars: vi.fn(), unsubscribeBars: vi.fn() } })
    listeners.get('message')!({ source: page, origin: page.location.origin, data: { source: 'HYPEARLIQUID_EXTENSION', type: 'SELECT_BASKET', payload: {
      id: 'basket-1', name: 'Pair', network: 'mainnet', mode: 'synthetic', requestKey: 'slow-request',
      legs: [{ coin: 'HYPE', side: 1, weight: 0.5 }, { coin: 'BTC', side: -1, weight: 0.5 }],
    } } })
    await vi.waitFor(() => expect(setSymbol).toHaveBeenCalledTimes(1))
    expire()
    await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'CHART_STATUS', status: 'slow', requestKey: 'slow-request' }), page.location.origin))
    finish()
    await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'CHART_STATUS', status: 'ready', requestKey: 'slow-request' }), page.location.origin))
  })
})
