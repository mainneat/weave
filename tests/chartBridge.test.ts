import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('Chrome side panel chart bridge', () => {
  beforeEach(() => { vi.resetModules() })

  it('uses a port to the active Hyperliquid tab and releases it on panel close', async () => {
    let onMessage: (message: unknown) => void = () => {}
    let onDisconnect: () => void = () => {}
    const postMessage = vi.fn()
    const disconnect = vi.fn()
    const port = {
      postMessage, disconnect,
      onMessage: { addListener: (listener: typeof onMessage) => { onMessage = listener } },
      onDisconnect: { addListener: (listener: typeof onDisconnect) => { onDisconnect = listener } },
    }
    const query = vi.fn().mockResolvedValue([{ id: 42, url: 'https://app.hyperliquid.xyz/trade', active: true }])
    const connect = vi.fn().mockReturnValue(port)
    const removeActivated = vi.fn(), removeUpdated = vi.fn()
    vi.stubGlobal('chrome', { tabs: {
      query, connect,
      onActivated: { addListener: vi.fn(), removeListener: removeActivated },
      onUpdated: { addListener: vi.fn(), removeListener: removeUpdated },
    } })
    const bridge = await import('../src/ui/chartBridge')
    const status = vi.fn()
    const stop = bridge.subscribeChartStatus(status)
    await bridge.sendChartMessage({ type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'btc-eth' } })
    expect(connect).toHaveBeenCalledWith(42, { name: 'HYPEARLIQUID_CHART' })
    expect(postMessage).toHaveBeenCalledWith({ type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'btc-eth' } })
    onMessage({ type: 'NATIVE_CHART_STATUS', status: 'ready', detail: 'BTC/ETH', requestKey: 'request-1' })
    expect(status).toHaveBeenCalledWith({ type: 'NATIVE_CHART_STATUS', status: 'ready', detail: 'BTC/ETH', requestKey: 'request-1' })
    stop()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(removeActivated).toHaveBeenCalledOnce()
    expect(removeUpdated).toHaveBeenCalledOnce()
    onDisconnect()
  })

  it('does not send chart commands to a different site', async () => {
    const connect = vi.fn()
    vi.stubGlobal('chrome', { tabs: { query: vi.fn().mockResolvedValue([{ id: 43, url: 'https://example.com/' }]), connect } })
    const { sendChartMessage } = await import('../src/ui/chartBridge')
    await expect(sendChartMessage({ type: 'HYPEARLIQUID_SELECT_BASKET' })).rejects.toThrow('Open Hyperliquid')
    expect(connect).not.toHaveBeenCalled()
  })

  it('replays the selected synthetic chart after switching Hyperliquid tabs', async () => {
    let activeTab = 1
    let activate: () => void = () => {}
    const first = { postMessage: vi.fn(), disconnect: vi.fn(), onMessage: { addListener: vi.fn() }, onDisconnect: { addListener: vi.fn() } }
    const second = { postMessage: vi.fn(), disconnect: vi.fn(), onMessage: { addListener: vi.fn() }, onDisconnect: { addListener: vi.fn() } }
    const connect = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
    vi.stubGlobal('chrome', { tabs: {
      query: vi.fn().mockImplementation(async () => [{ id: activeTab, url: 'https://app.hyperliquid.xyz/trade' }]),
      connect,
      onActivated: { addListener: (listener: () => void) => { activate = listener }, removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    } })
    const bridge = await import('../src/ui/chartBridge')
    const stop = bridge.subscribeChartStatus(() => {})
    const selection = { type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'btc-eth' } }
    await bridge.sendChartMessage(selection)
    activeTab = 2
    activate()
    await vi.waitFor(() => expect(second.postMessage).toHaveBeenCalledWith(selection))
    expect(first.disconnect).toHaveBeenCalledOnce()
    stop()
  })

  it('injects the content script into a tab that has none, then replays the selection', async () => {
    const ports: { postMessage: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; message: (m: unknown) => void; drop: () => void }[] = []
    const connect = vi.fn().mockImplementation(() => {
      const entry = { postMessage: vi.fn(), disconnect: vi.fn(), message: (_: unknown) => {}, drop: () => {} }
      ports.push(entry)
      return { postMessage: entry.postMessage, disconnect: entry.disconnect,
        onMessage: { addListener: (f: (m: unknown) => void) => { entry.message = f } },
        onDisconnect: { addListener: (f: () => void) => { entry.drop = f } } }
    })
    const executeScript = vi.fn().mockResolvedValue([])
    vi.stubGlobal('chrome', {
      tabs: { query: vi.fn().mockResolvedValue([{ id: 7, url: 'https://app.hyperliquid.xyz/trade', active: true }]), connect,
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() }, onUpdated: { addListener: vi.fn(), removeListener: vi.fn() } },
      scripting: { executeScript },
    })
    const bridge = await import('../src/ui/chartBridge')
    const stop = bridge.subscribeChartStatus(() => {})
    const selection = { type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'btc-eth' } }
    await bridge.sendChartMessage(selection)
    ports[0].drop()
    await vi.waitFor(() => expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 7 }, files: ['content.js'] }))
    await vi.waitFor(() => expect(ports[1]?.postMessage).toHaveBeenCalledWith(selection))
    stop()
  })

  it('does not replay a basket the page has already left', async () => {
    const ports: { postMessage: ReturnType<typeof vi.fn>; message: (m: unknown) => void }[] = []
    let activate: () => void = () => {}
    const connect = vi.fn().mockImplementation(() => {
      const entry = { postMessage: vi.fn(), message: (_: unknown) => {} }
      ports.push(entry)
      return { postMessage: entry.postMessage, disconnect: vi.fn(),
        onMessage: { addListener: (f: (m: unknown) => void) => { entry.message = f } }, onDisconnect: { addListener: vi.fn() } }
    })
    let active = 1
    vi.stubGlobal('chrome', { tabs: {
      query: vi.fn().mockImplementation(async () => [{ id: active, url: 'https://app.hyperliquid.xyz/trade', active: true }]), connect,
      onActivated: { addListener: (f: () => void) => { activate = f }, removeListener: vi.fn() }, onUpdated: { addListener: vi.fn(), removeListener: vi.fn() } } })
    const bridge = await import('../src/ui/chartBridge')
    const stop = bridge.subscribeChartStatus(() => {})
    await bridge.sendChartMessage({ type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: 'btc-eth' } })
    ports[0].message({ type: 'NATIVE_CHART_STATUS', status: 'restored' })
    active = 2
    activate()
    await vi.waitFor(() => expect(ports).toHaveLength(2))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(ports[1].postMessage).not.toHaveBeenCalled()
    stop()
  })
})
