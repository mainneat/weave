type ChartStatus = { type: 'NATIVE_CHART_STATUS'; status: string; detail?: string; requestKey?: string }
type ChartMessage = { type: string; payload?: unknown }

const RECONNECT_DELAYS_MS = [250, 1_000, 3_000]

let port: chrome.runtime.Port | null = null
let tabId: number | null = null
let connection = Promise.resolve()
let generation = 0
let reconnectAttempt = 0
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
/** Tabs where the content script was re-injected, so a page that still refuses is not injected in a loop. */
const injectedTabs = new Set<number>()
const listeners = new Set<(message: ChartStatus) => void>()
const chartState = new Map<string, ChartMessage>()

function disconnect() {
  const previous = port
  port = null
  tabId = null
  previous?.disconnect()
}

function emit(message: ChartStatus) {
  for (const listener of listeners) listener(message)
}

/**
 * A tab opened before the extension was installed, reloaded or updated has no live content script:
 * Chrome only injects manifest scripts on the next page load. Inject it now instead of asking for a reload.
 */
async function injectContentScript(id: number): Promise<boolean> {
  if (injectedTabs.has(id) || !chrome.scripting?.executeScript) return false
  injectedTabs.add(id)
  try {
    await chrome.scripting.executeScript({ target: { tabId: id }, files: ['content.js'] })
    return true
  } catch { return false }
}

function scheduleReconnect() {
  if (reconnectTimer !== null || !listeners.size || !chartState.size) return
  const delay = RECONNECT_DELAYS_MS[reconnectAttempt]
  if (delay === undefined) return
  reconnectAttempt += 1
  reconnectTimer = setTimeout(() => { reconnectTimer = null; void connect().catch(() => {}) }, delay)
}

function connect(): Promise<chrome.runtime.Port> {
  const requestedGeneration = generation
  const next = connection.then(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (requestedGeneration !== generation) throw new Error('Side panel closed')
    if (!tab?.id || !tab.url?.startsWith('https://app.hyperliquid.xyz/')) {
      disconnect()
      throw new Error('Open Hyperliquid in the active tab to show a chart')
    }
    if (port && tabId === tab.id) return port
    disconnect()
    const id = tab.id
    const connected = chrome.tabs.connect(id, { name: 'HYPEARLIQUID_CHART' })
    let answered = false
    port = connected
    tabId = id
    connected.onMessage.addListener((message: ChartStatus | { type: 'HYPEARLIQUID_BRIDGE_HELLO' }) => {
      if (message?.type === 'HYPEARLIQUID_BRIDGE_HELLO') {
        answered = true
        reconnectAttempt = 0
        injectedTabs.delete(id)
        return
      }
      if (message?.type !== 'NATIVE_CHART_STATUS') return
      answered = true
      // The page has left the basket: replaying it on the next connection would pull the chart back.
      if (message.status === 'restored' || message.status === 'error') chartState.delete('HYPEARLIQUID_SELECT_BASKET')
      emit(message)
    })
    connected.onDisconnect.addListener(() => {
      if (port !== connected) return
      port = null
      tabId = null
      if (requestedGeneration !== generation) return
      if (!answered) {
        // Nothing listened on the page: install the content script and replay the selection.
        void injectContentScript(id).then(injected => {
          if (injected) void connect().catch(() => {})
          else if (chartState.has('HYPEARLIQUID_SELECT_BASKET')) emit({ type: 'NATIVE_CHART_STATUS', status: 'error', detail: 'Hyperliquid is not responding. Reload the Hyperliquid tab.' })
        })
      } else scheduleReconnect()
    })
    for (const type of ['HYPEARLIQUID_SELECT_BASKET', 'HYPEARLIQUID_CHART_MARKS', 'HYPEARLIQUID_CHART_MARKERS']) {
      const message = chartState.get(type)
      if (message) connected.postMessage(message)
    }
    return connected
  })
  connection = next.then(() => {}, () => {})
  return next
}

export async function sendChartMessage(message: ChartMessage): Promise<void> {
  if (message.type === 'HYPEARLIQUID_SELECT_BASKET') reconnectAttempt = 0
  const target = await connect()
  target.postMessage(message)
  if (message.type === 'HYPEARLIQUID_RESTORE_MARKET') chartState.clear()
  else if (message.type === 'HYPEARLIQUID_SELECT_BASKET') {
    chartState.delete('HYPEARLIQUID_CHART_MARKS')
    chartState.delete('HYPEARLIQUID_CHART_MARKERS')
    chartState.set(message.type, message)
  } else if (message.type === 'HYPEARLIQUID_CHART_MARKS' || message.type === 'HYPEARLIQUID_CHART_MARKERS') chartState.set(message.type, message)
}

/** Reloads the Hyperliquid tab the panel is showing charts in. */
export async function reloadChartTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id && tab.url?.startsWith('https://app.hyperliquid.xyz/')) await chrome.tabs.reload(tab.id)
}

export function subscribeChartStatus(listener: (message: ChartStatus) => void): () => void {
  listeners.add(listener)
  const reconnect = () => { void connect().catch(() => {}) }
  const refreshed = (_id: number, change: { status?: string }, tab: chrome.tabs.Tab) => {
    if (change.status === 'complete' && tab.active) reconnect()
  }
  // The page's content script announces itself on load and after a back/forward cache restore.
  const announced = (message: { type?: string }, sender: chrome.runtime.MessageSender) => {
    if (message?.type !== 'HYPEARLIQUID_CONTENT_READY' || !sender.tab?.active) return
    if (sender.tab.id === tabId) disconnect()
    reconnect()
  }
  chrome.tabs.onActivated.addListener(reconnect)
  chrome.tabs.onUpdated.addListener(refreshed)
  chrome.runtime?.onMessage?.addListener(announced)
  reconnect()
  return () => {
    generation += 1
    listeners.delete(listener)
    chrome.tabs.onActivated.removeListener(reconnect)
    chrome.tabs.onUpdated.removeListener(refreshed)
    chrome.runtime?.onMessage?.removeListener(announced)
    if (reconnectTimer !== null) { clearTimeout(reconnectTimer); reconnectTimer = null }
    disconnect()
    chartState.clear()
  }
}
