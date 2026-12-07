(() => {
  // A copy left behind by an extension reload or update keeps its globals in this world but has lost
  // its chrome APIs. It is replaced: the panel re-injects this script when nothing answers its port.
  const alive = () => { try { return !!chrome.runtime?.id } catch { return false } }
  const previous = window.__hypearliquidContentBridge
  if (!document.body || (typeof previous === 'object' && previous?.alive?.())) return
  try { previous?.teardown?.() } catch { /* the orphaned copy may already be half gone */ }
  for (const name of ['hypearliquid-synthetic-header', 'hypearliquid-panel-open']) document.body.classList.toggle(name, false)
  const cleanup = []
  const appRoot = document.getElementById('root')
  const nativeLayoutStyle = document.createElement('style')
  nativeLayoutStyle.textContent = `
    @media (min-width:901px) {
      body.hypearliquid-panel-open #marketData,
      body.hypearliquid-panel-open #tradingInterface { display:none !important; }
      body.hypearliquid-panel-open #chart { width:calc(100% - 6px) !important; }
    }
  `
  document.head.append(nativeLayoutStyle)
  cleanup.push(() => nativeLayoutStyle.remove())
  const syntheticHeaderStyle = document.createElement('style')
  syntheticHeaderStyle.textContent = `
    @font-face { font-family:'Hypearliquid Geist'; src:url('${chrome.runtime.getURL('fonts/Geist-Variable.woff2')}') format('woff2'); font-weight:100 900; font-display:swap; }
    @font-face { font-family:'Hypearliquid Geist Mono'; src:url('${chrome.runtime.getURL('fonts/GeistMono-Variable.woff2')}') format('woff2'); font-weight:100 900; font-display:swap; }
    #hypearliquid-market-header { display:none; }
    body.hypearliquid-synthetic-header [data-hypearliquid-native-header] { font-size:0 !important; }
    body.hypearliquid-synthetic-header [data-hypearliquid-native-header] > :not(#hypearliquid-market-header) { display:none !important; }
    body.hypearliquid-synthetic-header #hypearliquid-market-header {
      display:flex; align-items:center; justify-content:flex-start; gap:28px; width:100%; min-height:48px; padding:0 12px;
      box-sizing:border-box; overflow:hidden; color:#f3ecdf; font:500 12px/1.25 'Hypearliquid Geist',system-ui,sans-serif;
    }
    #hypearliquid-market-header .hl-summary-identity { min-width:0; flex:0 1 auto; }
    #hypearliquid-market-header .hl-summary-name { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:16px; font-weight:650; letter-spacing:.01em; text-transform:uppercase; }
    #hypearliquid-market-header .hl-summary-meta { display:block; margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#aeb9bc; font-size:10px; letter-spacing:.08em; text-transform:uppercase; }
    #hypearliquid-market-header .hl-summary-stat { flex:none; display:flex; flex-direction:column; gap:3px; white-space:nowrap; }
    #hypearliquid-market-header .hl-summary-stat > span { color:#aeb9bc; font-size:11px; }
    #hypearliquid-market-header .hl-summary-stat > strong { font:500 12px/1.2 'Hypearliquid Geist Mono',ui-monospace,monospace; font-variant-numeric:tabular-nums; }
    #hypearliquid-market-header .hl-summary-stat.is-mark > strong { font-size:15px; font-weight:600; }
    #hypearliquid-market-header [data-trend="up"] { color:#1fa67d; }
    #hypearliquid-market-header [data-trend="down"] { color:#ed7088; }
    @media (max-width:900px) { #hypearliquid-market-header { gap:18px; } #hypearliquid-market-header .hl-summary-name { font-size:14px; } }
  `
  document.head.append(syntheticHeaderStyle)
  cleanup.push(() => syntheticHeaderStyle.remove())
  let headerData = null
  let nativeHeader = null
  let headerTimer = null
  const customHeader = document.createElement('div')
  customHeader.id = 'hypearliquid-market-header'
  customHeader.setAttribute('role', 'region')
  customHeader.setAttribute('aria-label', 'Synthetic market')
  const number = (value, digits) => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits[0], maximumFractionDigits: digits[1] }).format(value)
  function stat(label, text, className = '', trend, hint) {
    const box = document.createElement('div')
    box.className = `hl-summary-stat ${className}`.trim()
    const caption = document.createElement('span')
    caption.textContent = label
    if (hint) caption.title = hint
    const value = document.createElement('strong')
    value.textContent = text
    if (trend) value.setAttribute('data-trend', trend)
    box.append(caption, value)
    return box
  }
  function renderHeader() {
    if (!headerData) return
    const identity = document.createElement('div')
    identity.className = 'hl-summary-identity'
    const name = document.createElement('strong')
    name.className = 'hl-summary-name'
    name.textContent = headerData.name
    const composition = document.createElement('span')
    composition.className = 'hl-summary-meta'
    const legs = headerData.legs.map(leg => `${leg.side === 1 ? 'LONG' : 'SHORT'} ${leg.coin} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(leg.weight * 100)}%`).join(' · ')
    composition.textContent = `${headerData.mode === 'ratio' ? 'RATIO' : 'BASE 100'} · ${legs}`
    identity.append(name, composition)
    const change = typeof headerData.change === 'number' ? headerData.change : null
    const volume = typeof headerData.volume === 'number' ? headerData.volume : null
    customHeader.replaceChildren(identity,
      stat(headerData.mode === 'ratio' ? 'Ratio' : 'Synthetic Mark', headerData.value === null ? '—' : number(headerData.value, [2, 4]), 'is-mark'),
      stat('24h Change', change === null ? '—' : `${change > 0 ? '+' : ''}${number(change * 100, [2, 2])}%`, '', change === null || change === 0 ? undefined : change > 0 ? 'up' : 'down'),
      stat('24h Volume', volume === null ? '—' : `$${number(volume, [0, 0])}`, '', undefined, "Sum of each leg's 24h volume"))
  }
  // Only one header may exist: a copy of this script left by an earlier extension version can run in
  // another isolated world, where the global handshake above cannot reach it. The DOM is shared, so clear it there.
  function clearStrayHeaders(native) {
    for (const node of document.querySelectorAll('[id="hypearliquid-market-header"]')) if (node !== customHeader) node.remove()
    for (const node of document.querySelectorAll('[data-hypearliquid-native-header]')) if (node !== native) node.removeAttribute('data-hypearliquid-native-header')
  }
  function mountHeader() {
    if (!alive()) { window.__hypearliquidContentBridge?.teardown?.(); return }
    if (!headerData) return
    const marketSymbol = /^[A-Z0-9.:&+]+-(?:USDC|USDH|USDT|USDE|USD)$/i
    const hasNativeMarket = element => {
      if (!element || element.getAttribute('data-testid') === 'favorites-bar'
        || (element.getClientRects && element.getClientRects().length === 0)) return false
      const rect = element.getBoundingClientRect?.()
      if (rect && (rect.height < 32 || rect.height > 220 || rect.width < 120)) return false
      return marketSymbol.test(element.textContent?.trim() || '')
        || [...(element.querySelectorAll?.('*') ?? [])].some(child => child.children.length === 0 && marketSymbol.test(child.textContent?.trim() || ''))
    }
    const root = document.querySelector('#chart > * > .panel-content')?.firstElementChild
    let native = root?.children[root.firstElementChild?.getAttribute('data-testid') === 'favorites-bar' ? 1 : 0]
    const desktopChart = document.getElementById('tv_chart_container')
    if (!root || root.children.length < 2 || native?.contains(desktopChart) || !hasNativeMarket(native)) native = null
    if (!native) {
      // The tabbed chart layout uses different wrappers and may be flex rather than grid.
      for (let node = desktopChart; node?.parentElement && node.parentElement !== appRoot; node = node.parentElement) {
        const siblings = [...node.parentElement.children]
        const chartIndex = siblings.findIndex(child => child.contains(desktopChart))
        if (chartIndex < 0) continue
        native = [...siblings.slice(0, chartIndex).reverse(), ...siblings.slice(chartIndex + 1)].find(hasNativeMarket)
        if (native) break
      }
    }
    if (!native) {
      // Responsive layouts can put the market row and TradingView in separate branches.
      // Search the chart section itself, then prefer the full-width market row over its ticker text.
      const chartSection = document.getElementById('chart')
      const candidates = [...(chartSection?.querySelectorAll('*') ?? [])].filter(element =>
        element !== customHeader && !element.contains(desktopChart) && !element.closest?.('[data-testid="favorites-bar"]') && hasNativeMarket(element))
      native = candidates.sort((a, b) => {
        const width = (b.getBoundingClientRect?.().width ?? 0) - (a.getBoundingClientRect?.().width ?? 0)
        return width || (a.contains(b) ? 1 : b.contains(a) ? -1 : 0)
      })[0]
    }
    if (!native) return
    clearStrayHeaders(native)
    if (nativeHeader !== native || customHeader.parentElement !== native) {
      nativeHeader?.removeAttribute('data-hypearliquid-native-header')
      nativeHeader = native
      nativeHeader.setAttribute('data-hypearliquid-native-header', '')
      native.prepend(customHeader)
    }
  }
  function setHeader(payload) {
    const valid = payload && typeof payload.id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(payload.id) && typeof payload.name === 'string' && !!payload.name.trim() && payload.name.length <= 60
      && (payload.mode === 'synthetic' || payload.mode === 'ratio') && (payload.value === null || Number.isFinite(payload.value))
      && (payload.change == null || Number.isFinite(payload.change)) && (payload.volume == null || (Number.isFinite(payload.volume) && payload.volume >= 0))
      && Array.isArray(payload.legs) && payload.legs.length >= 2 && payload.legs.length <= 8
      && payload.legs.every(leg => typeof leg.coin === 'string' && leg.coin.length <= 30 && (leg.side === 1 || leg.side === -1) && Number.isFinite(leg.weight) && leg.weight > 0)
    headerData = valid ? payload : null
    document.body.classList.toggle('hypearliquid-synthetic-header', !!headerData)
    if (!headerData) {
      if (headerTimer !== null) { window.clearInterval(headerTimer); headerTimer = null }
      customHeader.remove()
      nativeHeader?.removeAttribute('data-hypearliquid-native-header')
      nativeHeader = null
      return
    }
    renderHeader()
    mountHeader()
    if (headerTimer === null) headerTimer = window.setInterval(mountHeader, 1000)
  }
  const chartPorts = new Set()
  let lastChartStatus = null
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'HYPEARLIQUID_CHART') return
    chartPorts.add(port)
    document.body.classList.add('hypearliquid-panel-open')
    port.postMessage({ type: 'HYPEARLIQUID_BRIDGE_HELLO' })
    // Only a keyed success is worth replaying; an old error or restore would cancel the panel's new request.
    if (lastChartStatus?.status === 'ready' && lastChartStatus.requestKey) port.postMessage(lastChartStatus)
    port.onMessage.addListener(message => {
      const types = {
        HYPEARLIQUID_SELECT_BASKET: 'SELECT_BASKET',
        HYPEARLIQUID_CHART_MARKERS: 'CHART_MARKERS',
        HYPEARLIQUID_CHART_MARKS: 'CHART_MARKS',
        HYPEARLIQUID_RESTORE_MARKET: 'RESTORE_MARKET',
      }
      const type = types[message?.type]
      if (type) window.postMessage({ source: 'HYPEARLIQUID_EXTENSION', type, payload: message.payload }, location.origin)
    })
    port.onDisconnect.addListener(() => {
      chartPorts.delete(port)
      document.body.classList.toggle('hypearliquid-panel-open', chartPorts.size > 0)
    })
  })
  const onPageMessage = event => {
    // An orphaned copy (its extension was reloaded) stops drawing instead of stacking a second header.
    if (!alive()) { teardown(); return }
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'HYPEARLIQUID_NATIVE_HOOK') return
    if (event.data.type === 'CHART_STATUS') {
      lastChartStatus = { type: 'NATIVE_CHART_STATUS', status: event.data.status, detail: event.data.detail,
        ...(typeof event.data.requestKey === 'string' ? { requestKey: event.data.requestKey } : {}) }
      for (const port of chartPorts) {
        try { port.postMessage(lastChartStatus) }
        catch { /* The panel may have closed between the event and delivery. */ }
      }
    } else if (event.data.type === 'CHART_HEADER') {
      setHeader(event.data.payload)
    }
  }
  window.addEventListener('message', onPageMessage)
  cleanup.push(() => window.removeEventListener('message', onPageMessage))
  // Tell an open panel that this page can take chart commands, also after a back/forward cache restore.
  const announce = () => { if (alive()) chrome.runtime.sendMessage({ type: 'HYPEARLIQUID_CONTENT_READY' }).catch(() => {}) }
  const onPageShow = event => { if (event.persisted) announce() }
  window.addEventListener('pageshow', onPageShow)
  cleanup.push(() => window.removeEventListener('pageshow', onPageShow))
  // The toolbar icon follows Chrome's light or dark mode.
  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
  const reportScheme = () => chrome.runtime.sendMessage({ type: 'COLOR_SCHEME', dark: colorScheme.matches }).catch(() => {})
  reportScheme()
  colorScheme.addEventListener('change', reportScheme)
  cleanup.push(() => colorScheme.removeEventListener('change', reportScheme))
  function teardown() {
    for (const step of cleanup.splice(0)) step()
    if (headerTimer !== null) { window.clearInterval(headerTimer); headerTimer = null }
    customHeader.remove()
    nativeHeader?.removeAttribute('data-hypearliquid-native-header')
    nativeHeader = null
    headerData = null
    // The body classes are left alone: a newer live copy owns them and resets them when it starts.
  }
  window.__hypearliquidContentBridge = { alive, teardown }
  announce()
})()
