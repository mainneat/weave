type Side = 1 | -1
const API = 'https://api.hyperliquid.xyz'
interface Leg { coin: string; side: Side; weight: number }
interface Selection { id: string; name: string; network: 'mainnet'; mode: 'synthetic' | 'ratio'; legs: Leg[]; requestKey?: string }
interface Basket extends Selection { symbol: string; reference: Record<string, number>; legs: Leg[] }
interface MarketMarks { strategyId: string; marks: Record<string, number>; prevDay?: Record<string, number>; volume?: number }
interface PositionMarkers { strategyId: string; operationId: string; legs: { coin: string; entry: number; mark: number; liquidation: number | null }[] }
interface SyntheticMarkerLine { key: string; price: number; text: string; color: string; style: number }
interface Candle { t: number; o: number; c: number }
interface Bar { time: number; open: number; high: number; low: number; close: number }
interface CapturedWidget { widget: any; container: unknown }

const RESOLUTIONS: Record<string, string> = { '1':'1m','3':'3m','5':'5m','15':'15m','30':'30m','60':'1h','120':'2h','240':'4h','480':'8h','720':'12h','1D':'1d','3D':'3d','1W':'1w' }
const intervalMs: Record<string, number> = { '1m':60_000,'3m':180_000,'5m':300_000,'15m':900_000,'30m':1_800_000,'1h':3_600_000,'2h':7_200_000,'4h':14_400_000,'8h':28_800_000,'12h':43_200_000,'1d':86_400_000,'3d':259_200_000,'1w':604_800_000 }
const sampleIntervals = ['1m','3m','5m','15m','30m','1h','2h','4h','8h','12h','1d','3d','1w']
const CHART_ACTION_TIMEOUT_MS = 15_000
const REFERENCE_CACHE_MS = 10 * 60_000
const CHART_READY_TIMEOUT_MS = 12_000
/** Use only candle intervals whose most recent 5000 bars still cover the requested window. */
export function sampleIntervalFor(resolution: string, rangeMs: number, fromMs: number, nowMs = Date.now()): string {
  const target = intervalMs[RESOLUTIONS[resolution]]
  return sampleIntervals.find(item => intervalMs[item] <= target && target % intervalMs[item] === 0
    && target / intervalMs[item] <= 24 && rangeMs / intervalMs[item] <= 4_500
    && (nowMs - fromMs) / intervalMs[item] <= 4_500) ?? RESOLUTIONS[resolution]
}
function bucketStart(time: number, size: number): number {
  const weekOffset = size === 604_800_000 ? 259_200_000 : 0
  return Math.floor((time + weekOffset) / size) * size - weekOffset
}
const normalize = (legs: Leg[]): Leg[] => { const total = legs.reduce((sum, leg) => sum + leg.weight, 0); return legs.map(leg => ({ ...leg, weight: leg.weight / total })) }

export function validSelection(value: unknown): value is Selection {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<Selection>
  if (typeof row.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(row.id) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 60) return false
  if (row.requestKey !== undefined && (typeof row.requestKey !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(row.requestKey))) return false
  if (row.network !== 'mainnet') return false
  if (row.mode !== 'synthetic' && row.mode !== 'ratio') return false
  if (!Array.isArray(row.legs) || row.legs.length < 2 || row.legs.length > 8 || (row.mode === 'ratio' && row.legs.length !== 2)) return false
  const names = new Set<string>()
  for (const leg of row.legs) {
    if (!leg || typeof leg.coin !== 'string' || !/^[a-zA-Z0-9._-]+(?::[a-zA-Z0-9._-]+)?$/.test(leg.coin) || leg.coin.length > 30 || names.has(leg.coin) || (leg.side !== 1 && leg.side !== -1) || !(leg.weight > 0) || !Number.isFinite(leg.weight)) return false
    names.add(leg.coin)
  }
  return true
}

function validMarkers(value: unknown): value is PositionMarkers {
  if (!value || typeof value !== 'object') return false
  const row = value as PositionMarkers
  if (typeof row.strategyId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(row.strategyId) || typeof row.operationId !== 'string' || row.operationId.length > 100 || !Array.isArray(row.legs) || row.legs.length < 2 || row.legs.length > 8) return false
  const names = new Set<string>()
  for (const leg of row.legs) {
    if (!leg || typeof leg.coin !== 'string' || !/^[a-zA-Z0-9._-]+(?::[a-zA-Z0-9._-]+)?$/.test(leg.coin) || names.has(leg.coin)
      || !Number.isFinite(leg.entry) || leg.entry <= 0 || !Number.isFinite(leg.mark) || leg.mark <= 0
      || (leg.liquidation !== null && (!Number.isFinite(leg.liquidation) || leg.liquidation <= 0))) return false
    names.add(leg.coin)
  }
  return true
}

function validMarketMarks(value: unknown): value is MarketMarks {
  if (!value || typeof value !== 'object') return false
  const row = value as MarketMarks
  if (typeof row.strategyId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(row.strategyId) || !row.marks || typeof row.marks !== 'object' || Array.isArray(row.marks)) return false
  const prices = (record: Record<string, number>) => {
    const entries = Object.entries(record)
    return entries.length >= 2 && entries.length <= 8 && entries.every(([coin, mark]) => /^[a-zA-Z0-9._-]+(?::[a-zA-Z0-9._-]+)?$/.test(coin) && coin.length <= 30 && Number.isFinite(mark) && mark > 0)
  }
  if (row.prevDay !== undefined && (!row.prevDay || typeof row.prevDay !== 'object' || Array.isArray(row.prevDay) || !prices(row.prevDay))) return false
  if (row.volume !== undefined && !(Number.isFinite(row.volume) && row.volume >= 0)) return false
  return prices(row.marks)
}

function commonRows(legs: Leg[], data: Record<string, Candle[]>): { t: number; open: Record<string, number>; close: Record<string, number> }[] {
  const maps = legs.map(leg => new Map((data[leg.coin] ?? []).map(row => [row.t, row])))
  if (!maps.length) return []
  return [...maps[0].keys()].filter(t => maps.every(map => map.has(t))).sort((a,b) => a-b).map(t => ({ t, open:Object.fromEntries(legs.map((leg,i) => [leg.coin, maps[i].get(t)!.o])), close:Object.fromEntries(legs.map((leg,i) => [leg.coin, maps[i].get(t)!.c])) }))
}

function valueAt(basket: Basket, prices: Record<string, number>): number {
  if (basket.mode === 'ratio') return prices[basket.legs[0].coin] / prices[basket.legs[1].coin]
  return 100 * (1 + basket.legs.reduce((sum, leg) => sum + leg.side * leg.weight * (prices[leg.coin] / basket.reference[leg.coin] - 1), 0))
}

/** The basket's value at given leg prices, or null if a leg is missing. */
function projectedValue(basket: Pick<Basket, 'mode' | 'legs' | 'reference'>, prices: Record<string, number> | null | undefined): number | null {
  if (!prices || !basket.legs.every(leg => Number.isFinite(prices[leg.coin]) && prices[leg.coin] > 0)) return null
  const value = valueAt(basket as Basket, prices)
  return Number.isFinite(value) ? value : null
}

/** Header figures: the synthetic mark, its change from the legs' prices 24h ago, and the legs' summed 24h volume. */
export function syntheticHeader(basket: Pick<Basket, 'id' | 'name' | 'mode' | 'legs' | 'reference'>, marks: Record<string, number> | null, prevDay?: Record<string, number>, volume?: number) {
  const value = projectedValue(basket, marks)
  const before = projectedValue(basket, prevDay)
  const change = value !== null && before !== null && before > 0 ? value / before - 1 : null
  return { id: basket.id, name: basket.name, mode: basket.mode, value, change, volume: volume ?? null, legs: basket.legs }
}

/** A liquidation scenario moves one leg to its exchange liquidation price and holds every other leg at its current mark. */
export function projectSyntheticMarkers(basket: Pick<Basket, 'id' | 'mode' | 'legs' | 'reference'>, markers: PositionMarkers): SyntheticMarkerLine[] {
  if (basket.mode !== 'synthetic' || basket.id !== markers.strategyId || basket.legs.length !== markers.legs.length) return []
  const byCoin = new Map(markers.legs.map(leg => [leg.coin, leg]))
  if (basket.legs.some(leg => !byCoin.has(leg.coin))) return []
  const entries = Object.fromEntries(markers.legs.map(leg => [leg.coin, leg.entry]))
  const marks = Object.fromEntries(markers.legs.map(leg => [leg.coin, leg.mark]))
  const entryPrice = valueAt(basket as Basket, entries)
  const lines: SyntheticMarkerLine[] = Number.isFinite(entryPrice) ? [{ key: 'entry', price: entryPrice, text: 'ENTRY REF', color: '#f3ecdf', style: 0 }] : []
  for (const leg of markers.legs) {
    if (!(leg.liquidation && Number.isFinite(leg.liquidation))) continue
    const price = valueAt(basket as Basket, { ...marks, [leg.coin]: leg.liquidation })
    if (Number.isFinite(price)) lines.push({ key: `liquidation:${leg.coin}`, price, text: `${leg.coin} LIQ SCENARIO`, color: '#ed7088', style: 2 })
  }
  return lines
}

function sampledBars(basket: Basket, rows: ReturnType<typeof commonRows>, resolution: string, sampleInterval: string): Bar[] {
  const size = intervalMs[RESOLUTIONS[resolution]], sampleSize = intervalMs[sampleInterval]
  const grouped = new Map<number, { lastSample: number; bar: Bar; complete: boolean }>()
  for (const row of rows) {
    const time = bucketStart(row.t,size), open = valueAt(basket,row.open), close = valueAt(basket,row.close)
    if (!Number.isFinite(open) || !Number.isFinite(close)) continue
    const current = grouped.get(time)
    if (!current) grouped.set(time,{ lastSample:row.t, complete:row.t === time, bar:{time,open,high:Math.max(open,close),low:Math.min(open,close),close} })
    else {
      if (row.t !== current.lastSample + sampleSize) current.complete = false
      current.lastSample = row.t
      current.bar.high = Math.max(current.bar.high,open,close)
      current.bar.low = Math.min(current.bar.low,open,close)
      current.bar.close = close
    }
  }
  return [...grouped.values()].filter(group => group.complete && (group.lastSample + sampleSize >= group.bar.time + size || group.bar.time + size > Date.now())).map(group => group.bar).sort((a,b) => a.time-b.time)
}

export function installNativeChartBridge(host: any): void {
  const captured: CapturedWidget[] = []
  const observedWidgets = new WeakSet<object>()
  const baskets = new Map<string, Basket>()
  const subscriptions = new Map<string, { close: () => void }>()
  const lastBars = new Map<string, Bar>()
  const referenceCandles = new Map<string, { request: Promise<Candle[]>; expires: number }>()
  let pending: Selection | null = null
  let requestNumber = 0
  let priorSymbol: string | null = null
  let priorChartType: number | null = null
  let nativeBaselineCaptured = false
  let restoringMarket = false
  let activeSynthetic: string | null = null
  let lastSelectionSignature = ''
  let markerInput: PositionMarkers | null = null
  let marketMarks: MarketMarks | null = null
  const shapes = new Map<string, { id: string | number; price: number; chart: any; widget: any }>()
  let drawingQueue = Promise.resolve()
  let chartActionQueue = Promise.resolve()
  const notify = (status: string, detail = '', requestKey?: string) => host.postMessage({ source:'HYPEARLIQUID_NATIVE_HOOK', type:'CHART_STATUS', status, detail, ...(requestKey ? { requestKey } : {}) }, host.location.origin)
  const headerMessage = (payload: ReturnType<typeof syntheticHeader> | null) => host.postMessage({ source:'HYPEARLIQUID_NATIVE_HOOK', type:'CHART_HEADER', payload }, host.location.origin)
  const queueChartAction = (sequence: number, action: () => Promise<void>, requestKey?: string) => {
    chartActionQueue = chartActionQueue.then(async () => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([action(), new Promise<void>((_, reject) => {
          timer = globalThis.setTimeout(() => reject(new Error('Chart action timed out')), CHART_ACTION_TIMEOUT_MS)
        })])
      } finally { if (timer !== undefined) globalThis.clearTimeout(timer) }
    }).catch(error => {
      if (sequence !== requestNumber) return
      if (requestKey && (error as Error).message === 'Chart action timed out') notify('slow', 'Chart is still loading. Select it again if it does not appear.', requestKey)
      else notify('error', `Native chart unavailable: ${(error as Error).message}`, requestKey)
    })
  }

  function chartMatchesBasket(chart: any, basket: Basket): boolean {
    const ticker = chart.symbolExt?.()?.ticker
    if (typeof ticker === 'string' && ticker) return ticker === basket.symbol
    const symbol = chart.symbol?.()
    return symbol === basket.symbol || symbol === basket.name
  }

  function publishHeader(): void {
    const basket = activeSynthetic ? baskets.get(activeSynthetic) : null
    if (!basket) { headerMessage(null); return }
    // The selection state is cleared by onSymbolChanged when the user leaves the basket.
    // A ticker read here can briefly reflect the native market during a responsive rebuild.
    const marks = marketMarks?.strategyId === basket.id ? marketMarks : null
    headerMessage(syntheticHeader(basket, marks?.marks ?? null, marks?.prevDay, marks?.volume))
  }

  function observeSymbol(widget: any): void {
    if (observedWidgets.has(widget)) return
    observedWidgets.add(widget)
    widget.onChartReady(() => {
      const chart = widget.activeChart()
      chart.onSymbolChanged?.().subscribe?.(null, () => {
        const target = [...captured].reverse().find(item => item.container === 'tv_chart_container') ?? captured.at(-1)
        if (target?.widget !== widget) return
        const symbol = chart.symbolExt?.()?.ticker ?? chart.symbol?.()
        if (restoringMarket || baskets.has(symbol) || (activeSynthetic && chartMatchesBasket(chart, baskets.get(activeSynthetic)!)) || (!activeSynthetic && !nativeBaselineCaptured)) return
        ++requestNumber
        activeSynthetic = null
        nativeBaselineCaptured = false
        priorSymbol = null
        priorChartType = null
        markerInput = null
        queueDrawings()
        headerMessage(null)
        notify('restored', 'Native market chart selected')
      })
    })
  }

  function queueDrawings(): void {
    drawingQueue = drawingQueue.then(async () => {
      const target = [...captured].reverse().find(item => item.container === 'tv_chart_container') ?? captured.at(-1)
      const chart = target?.widget.activeChart()
      const basket = activeSynthetic ? baskets.get(activeSynthetic) : null
      const lines = chart && basket && chartMatchesBasket(chart, basket) && markerInput
        ? projectSyntheticMarkers(basket, markerInput) : []
      const desired = new Map(lines.map(line => [line.key, line]))
      for (const [key, shape] of shapes) {
        if (shape.widget === target?.widget && desired.has(key)) continue
        try { shape.chart.removeEntity(shape.id) } catch { /* chart may have been replaced */ }
        shapes.delete(key)
      }
      if (!chart || !basket || !lines.length) return
      for (const line of lines) {
        const previous = shapes.get(line.key)
        if (previous?.price === line.price) continue
        if (previous) {
          try { chart.getShapeById(previous.id).setPoints([{ price: line.price }]); previous.price = line.price; continue }
          catch { try { chart.removeEntity(previous.id) } catch { /* stale drawing */ }; shapes.delete(line.key) }
        }
        try {
          const id = await chart.createShape({ price: line.price }, { shape: 'horizontal_line', text: line.text,
            lock: true, disableSave: true, disableSelection: true, disableUndo: true, showInObjectsTree: false,
            overrides: { linecolor: line.color, linewidth: line.key === 'entry' ? 2 : 1, linestyle: line.style, showPrice: true, textcolor: line.color } })
          shapes.set(line.key, { id, price: line.price, chart, widget: target!.widget })
        } catch (error) { notify('marker-error', `Chart marker unavailable: ${(error as Error).message}`) }
      }
    }).catch(error => notify('marker-error', `Chart marker unavailable: ${(error as Error).message}`))
  }

  async function fetchCandles(coin: string, interval: string, startTime: number, endTime: number): Promise<Candle[]> {
    let response: any
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await host.fetch(`${API}/info`, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ type:'candleSnapshot', req:{ coin, interval, startTime, endTime } }), signal:AbortSignal.timeout(15_000) })
      } catch (error) {
        if (attempt) throw error
        await new Promise(resolve => host.setTimeout(resolve, 400))
        continue
      }
      if (response.ok) break
      if (!attempt && (response.status === 429 || response.status >= 500)) {
        await new Promise(resolve => host.setTimeout(resolve, 400))
        continue
      }
      throw new Error(`${coin}: history HTTP ${response.status}`)
    }
    const raw = await response.json()
    if (!Array.isArray(raw)) throw new Error(`${coin}: invalid history`)
    const rows = new Map<number, Candle>()
    for (const row of raw) {
      const t = Number(row?.t), o = Number(row?.o), c = Number(row?.c)
      if (Number.isFinite(t) && t > 0 && Number.isFinite(o) && o > 0 && Number.isFinite(c) && c > 0) rows.set(t,{t,o,c})
    }
    return [...rows.values()].sort((a,b) => a.t-b.t)
  }

  function loadReferenceCandles(coin: string, endTime: number): Promise<Candle[]> {
    const cached = referenceCandles.get(coin)
    if (cached && cached.expires > Date.now()) return cached.request
    const request = fetchCandles(coin, '1d', 0, endTime)
    // Daily history only fixes the basket's base date, so it can be reused for a while.
    const entry = { request, expires: Date.now() + REFERENCE_CACHE_MS }
    referenceCandles.set(coin, entry)
    void request.then(rows => { if (referenceCandles.get(coin) === entry) entry.expires = Date.now() + (rows.length ? REFERENCE_CACHE_MS : 5_000) },
      () => { if (referenceCandles.get(coin) === entry) referenceCandles.delete(coin) })
    if (referenceCandles.size > 32) referenceCandles.delete(referenceCandles.keys().next().value!)
    return request
  }

  async function selectBasket(selection: Selection): Promise<void> {
    const sequence = ++requestNumber
    pending = selection
    const target = [...captured].reverse().find(item => item.container === 'tv_chart_container') ?? captured.at(-1)
    if (!target) { notify('pending', 'Waiting for the native Hyperliquid chart', selection.requestKey); return }
    notify('loading', 'Resolving basket reference prices', selection.requestKey)
    try {
      const legs = normalize(selection.legs)
      const end = Date.now()
      const histories = await Promise.all(legs.map(async leg => [leg.coin, await loadReferenceCandles(leg.coin, end)] as const))
      if (sequence !== requestNumber) return
      const rows = commonRows(legs, Object.fromEntries(histories))
      if (!rows.length) throw new Error('No common positive candle closes for the basket')
      const reference = rows[0].close
      const symbol = `HYPEARLIQUID_${selection.id.replaceAll('-','')}_${sequence}`
      const basket: Basket = { ...selection, legs, reference, symbol }
      baskets.set(symbol, basket)
      // onChartReady never fires for a widget Hyperliquid has already replaced, so watch the wait too.
      const watchdog = globalThis.setTimeout(() => {
        if (sequence === requestNumber) notify('slow', 'Chart is still loading. Select it again if it does not appear.', selection.requestKey)
      }, CHART_READY_TIMEOUT_MS)
      target.widget.onChartReady(() => queueChartAction(sequence, async () => {
        globalThis.clearTimeout(watchdog)
        if (sequence !== requestNumber) return
        try {
          const chart = target.widget.activeChart()
          if (!nativeBaselineCaptured) {
            priorSymbol = chart.symbolExt?.()?.ticker ?? chart.symbol?.() ?? null
            priorChartType = typeof chart.chartType === 'function' ? chart.chartType() : null
            nativeBaselineCaptured = true
          }
          if (await Promise.resolve(chart.setSymbol(symbol)) === false) throw new Error('Selected basket could not load')
          if (sequence !== requestNumber) return
          if (typeof chart.setChartType !== 'function') throw new Error('Native chart candle style is unavailable')
          await Promise.resolve(chart.setChartType(1))
          if (sequence !== requestNumber) return
          activeSynthetic = symbol
          queueDrawings()
          publishHeader()
          notify('ready', `Native chart: ${selection.name}`, selection.requestKey)
        } catch (error) { if (sequence === requestNumber) notify('error', `Native chart rejected basket: ${(error as Error).message}`, selection.requestKey) }
      }, selection.requestKey))
    } catch (error) { if (sequence === requestNumber) notify('error', (error as Error).message, selection.requestKey) }
  }

  function syntheticInfo(basket: Basket) {
    return { ticker:basket.symbol, name:basket.name, description:basket.name, type:'index', session:'24x7', timezone:'Etc/UTC', exchange:'', listed_exchange:'', minmov:1, pricescale:basket.mode === 'ratio' ? 1_000_000 : 10_000, has_intraday:true, has_daily:true, has_weekly_and_monthly:true, supported_resolutions:Object.keys(RESOLUTIONS), visible_plots_set:'ohlc', format:'price', data_status:'streaming', volume_precision:0 }
  }

  function wrapDatafeed(original: any): any {
    const datafeed = Object.create(original)
    datafeed.resolveSymbol = (name: string, resolved: (info: any) => void, failed: (reason: string) => void, ...rest: unknown[]) => {
      const basket = baskets.get(name)
      if (!basket) return original.resolveSymbol(name, resolved, failed, ...rest)
      host.setTimeout(() => resolved(syntheticInfo(basket)), 0)
    }
    datafeed.getBars = (info: any, resolution: string, period: { from:number; to:number; countBack?:number }, complete: (bars:any[], meta:{noData:boolean}) => void, failed: (reason:string) => void) => {
      const basket = baskets.get(info?.ticker)
      if (!basket) return original.getBars(info,resolution,period,complete,failed)
      const interval = RESOLUTIONS[resolution]
      if (!interval) { failed(`Unsupported basket interval ${resolution}`); return }
      const from = Math.max(0,period.from*1000), to = period.to*1000
      const countBack = typeof period.countBack === 'number' && Number.isFinite(period.countBack)
        ? Math.min(4_500, Math.max(0, Math.ceil(period.countBack))) : 0
      const lookback = countBack ? Math.ceil(countBack * 1.2 + 8) * intervalMs[interval] : 0
      const start = Math.max(0,bucketStart(Math.min(from, to - lookback),intervalMs[interval]))
      const sampleInterval = sampleIntervalFor(resolution,to-start,start)
      Promise.all(basket.legs.map(async leg => [leg.coin, await fetchCandles(leg.coin, sampleInterval, start, to)] as const)).then(histories => {
        const rows = commonRows(basket.legs, Object.fromEntries(histories))
        const bars = sampledBars(basket,rows,resolution,sampleInterval).filter(row => row.time < to)
        if (bars.length) {
          const key = `${basket.symbol}:${resolution}`, previous = lastBars.get(key)
          if (!previous || bars[bars.length-1].time >= previous.time) lastBars.set(key,bars[bars.length-1])
        }
        complete(bars,{noData:bars.length===0})
      }).catch(error => failed((error as Error).message))
    }
    datafeed.subscribeBars = (info: any, resolution: string, onTick: (bar:any) => void, uid: string, onReset: () => void) => {
      const basket = baskets.get(info?.ticker)
      if (!basket) return original.subscribeBars(info,resolution,onTick,uid,onReset)
      const interval = RESOLUTIONS[resolution]
      if (!interval || !host.WebSocket) { onReset(); return }
      let socket: WebSocket | null = null, retry: ReturnType<typeof setTimeout> | null = null, stopped = false, lastTime = 0, opened = false
      const latest = new Map<string,Candle>()
      const connect = () => {
        if (stopped) return
        socket = new host.WebSocket(`${API.replace(/^http/,'ws')}/ws`)
        socket!.onopen = () => {
          for (const leg of basket.legs) socket?.send(JSON.stringify({method:'subscribe',subscription:{type:'candle',coin:leg.coin,interval}}))
          if (opened) { onReset(); try { captured.at(-1)?.widget.activeChart().resetData() } catch { /* chart may have changed */ } }
          opened = true
        }
        socket!.onmessage = event => {
          try {
            const message = JSON.parse(String(event.data))
            if (message.channel !== 'candle') return
            const items = Array.isArray(message.data) ? message.data : [message.data]
            for (const item of items) {
              if (!basket.legs.some(leg => leg.coin === item?.s) || item?.i !== interval) continue
              const t = Number(item.t), o = Number(item.o), c = Number(item.c)
              if (Number.isFinite(t) && t > 0 && Number.isFinite(o) && o > 0 && Number.isFinite(c) && c > 0) latest.set(item.s,{t,o,c})
            }
            if (latest.size !== basket.legs.length) return
            const times = [...latest.values()].map(row => row.t)
            if (!times.every(t => t === times[0]) || times[0] < lastTime) return
            const open = valueAt(basket,Object.fromEntries([...latest].map(([coin,row]) => [coin,row.o])))
            const close = valueAt(basket,Object.fromEntries([...latest].map(([coin,row]) => [coin,row.c])))
            if (Number.isFinite(open) && Number.isFinite(close)) {
              if (lastTime && times[0] > lastTime + intervalMs[interval]) onReset()
              lastTime = times[0]
              const key = `${basket.symbol}:${resolution}`, previous = lastBars.get(key)
              const bar = previous?.time === lastTime ? {time:lastTime,open:previous.open,high:Math.max(previous.high,open,close),low:Math.min(previous.low,open,close),close} : {time:lastTime,open,high:Math.max(open,close),low:Math.min(open,close),close}
              lastBars.set(key,bar)
              onTick(bar)
            }
          } catch { /* malformed public market update */ }
        }
        socket!.onclose = () => { if (!stopped) retry = host.setTimeout(connect,2_000) }
        socket!.onerror = () => socket?.close()
      }
      connect()
      subscriptions.set(uid,{close:() => {stopped=true;if(retry)host.clearTimeout(retry);socket?.close()}})
    }
    datafeed.unsubscribeBars = (uid: string) => {
      const subscription = subscriptions.get(uid)
      if (subscription) { subscription.close(); subscriptions.delete(uid) }
      else original.unsubscribeBars(uid)
    }
    if (typeof original.getMarks === 'function') datafeed.getMarks = (info:any, from:number, to:number, callback:(marks:any[])=>void, resolution:string) => baskets.has(info?.ticker) ? callback([]) : original.getMarks(info,from,to,callback,resolution)
    return datafeed
  }

  function install(): boolean {
    const tv = host.TradingView
    if (!tv || typeof tv.widget !== 'function' || tv.widget.__hypearliquidWrapped) return !!tv?.widget?.__hypearliquidWrapped
    const Original = tv.widget
    const Wrapped = new Proxy(Original, { construct(target,args,newTarget) {
      const options = args[0]
      if (!options?.datafeed || typeof options.datafeed.resolveSymbol !== 'function') return Reflect.construct(target,args,newTarget)
      const next = { ...options, datafeed:wrapDatafeed(options.datafeed) }
      if (options.custom_formatters?.priceFormatterFactory) {
        const oldFactory = options.custom_formatters.priceFormatterFactory
        next.custom_formatters = { ...options.custom_formatters, priceFormatterFactory:(info:any) => baskets.has(info?.ticker) || baskets.has(info?.name) ? { format:(value:number) => Number(value).toLocaleString('en-US',{maximumFractionDigits:4}) } : oldFactory(info) }
      }
      const widget = Reflect.construct(target,[next,...args.slice(1)],newTarget)
      const entry = {widget,container:options.container}
      captured.push(entry)
      // Forget widgets Hyperliquid destroys on route or layout changes, so commands go to the live one.
      if (typeof widget.remove === 'function') {
        const remove = widget.remove
        widget.remove = function (...args: unknown[]) {
          const index = captured.indexOf(entry)
          if (index >= 0) captured.splice(index, 1)
          return remove.apply(this, args)
        }
      }
      observeSymbol(widget)
      if (pending) void selectBasket(pending)
      return widget
    } })
    Object.defineProperty(Wrapped,'__hypearliquidWrapped',{value:true})
    tv.widget = Wrapped
    notify('hooked', 'Native TradingView widget detected')
    return true
  }

  host.addEventListener('message',(event:MessageEvent) => {
    if (event.source !== host || event.origin !== host.location.origin || event.data?.source !== 'HYPEARLIQUID_EXTENSION') return
    if (event.data.type === 'SELECT_BASKET') {
      if (!validSelection(event.data.payload)) { notify('error','Invalid basket definition'); return }
      headerMessage(null)
      const signature = JSON.stringify({ id: event.data.payload.id, legs: event.data.payload.legs })
      if (signature !== lastSelectionSignature) markerInput = null
      lastSelectionSignature = signature
      queueDrawings()
      void selectBasket(event.data.payload)
    } else if (event.data.type === 'CHART_MARKERS') {
      if (event.data.payload !== null && !validMarkers(event.data.payload)) return
      markerInput = event.data.payload
      queueDrawings()
    } else if (event.data.type === 'CHART_MARKS') {
      if (event.data.payload !== null && !validMarketMarks(event.data.payload)) return
      marketMarks = event.data.payload
      publishHeader()
    } else if (event.data.type === 'RESTORE_MARKET') {
      const sequence = ++requestNumber
      pending = null
      headerMessage(null)
      markerInput = null
      queueDrawings()
      const target = [...captured].reverse().find(item => item.container === 'tv_chart_container') ?? captured.at(-1)
      const symbol = priorSymbol, chartType = priorChartType
      if (target && symbol) target.widget.onChartReady(() => queueChartAction(sequence, async () => {
        if (sequence !== requestNumber) return
        const chart = target.widget.activeChart()
        restoringMarket = true
        try {
          if (await Promise.resolve(chart.setSymbol(symbol)) === false) throw new Error('Native market could not load')
          if (sequence !== requestNumber) return
          if (chartType !== null && typeof chart.setChartType === 'function') await Promise.resolve(chart.setChartType(chartType))
          if (sequence !== requestNumber) return
          activeSynthetic = null
          nativeBaselineCaptured = false
          priorSymbol = null
          priorChartType = null
          notify('restored', 'Native market chart restored')
        } catch (error) { if (sequence === requestNumber) notify('error', (error as Error).message) }
        finally { restoringMarket = false }
      }))
    }
  })
  if (!install()) {
    // TradingView can load late (another route first, or a throttled background tab): keep watching,
    // quickly at first and then gently, rather than reporting a false error that needs a reload.
    const fast = host.setInterval(() => { if (install()) host.clearInterval(fast) },10)
    host.setTimeout(() => {
      host.clearInterval(fast)
      if (install()) return
      const slow = host.setInterval(() => { if (install()) host.clearInterval(slow) },500)
    },60_000)
  }
}

if (typeof window !== 'undefined') installNativeChartBridge(window)
