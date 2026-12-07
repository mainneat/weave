import type { Candle, Market } from './engine'

export const MAINNET = 'https://api.hyperliquid.xyz'
export const TESTNET = 'https://api.hyperliquid-testnet.xyz'
export type Network = 'mainnet' | 'testnet'
export const apiBase = (network: Network) => network === 'mainnet' ? MAINNET : TESTNET

export async function info<T>(network: Network, body: Record<string, unknown>, timeoutMs = 10_000): Promise<T> {
  const response = await fetch(`${apiBase(network)}/info`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new Error(`Hyperliquid info HTTP ${response.status}`)
  return response.json() as Promise<T>
}

type Meta = { universe?: { name: string; szDecimals: number; maxLeverage: number; isDelisted?: boolean; onlyIsolated?: boolean; marginMode?: string }[]; collateralToken?: number }
/** HIP-3 deployers can make an asset isolated-only: marginMode strictIsolated or noCross, or the older onlyIsolated flag. */
export function isolatedOnly(m: { onlyIsolated?: boolean; marginMode?: string }): boolean {
  return m.onlyIsolated === true || m.marginMode === 'strictIsolated' || m.marginMode === 'noCross'
}
type Ctx = { midPx?: string; markPx?: string; prevDayPx?: string; dayNtlVlm?: string }
export interface PerpDex { name: string; index: number }
export function parsePerpDexs(raw: unknown): PerpDex[] {
  if (!Array.isArray(raw) || raw[0] !== null) throw new Error('Invalid perp DEX list')
  return raw.flatMap((row, index) => index > 0 && row && typeof row.name === 'string' && row.name.trim()
    ? [{ name: row.name, index }] : [])
}
export function parseDexMarkets(raw: unknown, at: number, dex: PerpDex | null = null): Market[] {
  if (!Array.isArray(raw) || raw.length !== 2 || !raw[0] || !Array.isArray(raw[1])) throw new Error('Invalid market metadata')
  const meta = raw[0] as Meta
  if (!Array.isArray(meta.universe) || (meta.collateralToken !== undefined && (!Number.isInteger(meta.collateralToken) || meta.collateralToken < 0))) throw new Error('Invalid collateral token')
  return meta.universe.flatMap((m, assetId) => {
    const ctx = raw[1][assetId] as Ctx | undefined
    const mid = Number(ctx?.midPx)
    const mark = Number(ctx?.markPx)
    const price = mid > 0 ? mid : mark
    const prevDay = Number(ctx?.prevDayPx), dayVolume = Number(ctx?.dayNtlVlm)
    if (m.isDelisted || !m.name || (dex ? !m.name.startsWith(`${dex.name}:`) : m.name.includes(':')) || !Number.isInteger(m.szDecimals) || m.szDecimals < 0 || m.szDecimals > 6 || !(price > 0) || !(mark > 0)) return []
    return [{ name: m.name, assetId: dex ? 100_000 + dex.index * 10_000 + assetId : assetId, szDecimals: m.szDecimals, maxLeverage: m.maxLeverage, price, mark, at, dex: dex?.name ?? '', collateralToken: meta.collateralToken ?? 0, isolatedOnly: isolatedOnly(m),
      ...(prevDay > 0 ? { prevDay } : {}), ...(Number.isFinite(dayVolume) && dayVolume >= 0 ? { dayVolume } : {}) }]
  })
}
export function parseNativeMarkets(raw: unknown, at: number): Market[] {
  const markets = parseDexMarkets(raw, at)
  if (markets.some(market => market.collateralToken !== 0)) throw new Error('Unsupported native collateral')
  return markets
}

export async function loadNativeMarkets(network: Network): Promise<Market[]> {
  const raw = await info<unknown>(network, { type: 'metaAndAssetCtxs' })
  return parseNativeMarkets(raw, Date.now())
}
export async function loadAllPerpMarkets(network: Network): Promise<Market[]> {
  const [native, dexList] = await Promise.all([
    info<unknown>(network, { type: 'metaAndAssetCtxs' }),
    info<unknown>(network, { type: 'perpDexs' }),
  ])
  const dexs = parsePerpDexs(dexList)
  const rawDexs = await Promise.all(dexs.map(dex => info<unknown>(network, { type: 'metaAndAssetCtxs', dex: dex.name })))
  const at = Date.now()
  return [...parseNativeMarkets(native, at), ...dexs.flatMap((dex, index) => parseDexMarkets(rawDexs[index], at, dex))]
}

export function parseCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) throw new Error('Invalid candles')
  const map = new Map<number, number>()
  for (const row of raw) {
    const t = Number(row?.t), c = Number(row?.c)
    if (Number.isFinite(t) && t > 0 && Number.isFinite(c) && c > 0) map.set(t, c)
  }
  return [...map].sort((a, b) => a[0] - b[0]).map(([t, c]) => ({ t, c }))
}
export function mergeCandles(existing: Candle[], incoming: Candle[]): Candle[] {
  const map = new Map(existing.map(c => [c.t, c]))
  for (const candle of incoming) if (candle.t > 0 && candle.c > 0 && Number.isFinite(candle.c)) map.set(candle.t, candle)
  return [...map.values()].sort((a, b) => a.t - b.t).slice(-5000)
}

export async function loadCandles(network: Network, coin: string, interval: string, startTime: number, endTime: number): Promise<Candle[]> {
  const raw = await info<unknown>(network, { type: 'candleSnapshot', req: { coin, interval, startTime, endTime } }, 15_000)
  return parseCandles(raw).slice(-5000)
}

type AccountState = { assetPositions?: { position?: { coin?: string; szi?: string } }[] }
export interface PositionRisk { coin: string; size: number; entry: number; liquidation: number | null }
type OpenOrder = { coin?: string; sz?: string }
export function parseAccountConflicts(coins: string[], state: AccountState, orders: OpenOrder[]): string[] {
  const wanted = new Set(coins)
  const found: string[] = []
  for (const row of state.assetPositions ?? []) {
    const p = row.position
    if (p?.coin && wanted.has(p.coin) && Math.abs(Number(p.szi)) > 0) found.push(`${p.coin}: existing position`)
  }
  for (const order of orders) if (order.coin && wanted.has(order.coin) && Number(order.sz) > 0) found.push(`${order.coin}: open order`)
  return found
}

/** The perp DEX a coin trades on: '' for native perps, 'xyz' for 'xyz:NVDA'. */
export function dexOf(coin: string): string { return coin.includes(':') ? coin.split(':')[0] : '' }
export function dexesOf(coins: string[]): string[] { return [...new Set(['', ...coins.map(dexOf)])] }
/** HIP-3 DEXes report positions and orders in their own clearinghouse; names there may omit the prefix. */
export function prefixCoin(coin: string | undefined, dex: string): string | undefined {
  return coin && dex && !coin.includes(':') ? `${dex}:${coin}` : coin
}
/** Read-only exchange position levels. A missing liquidation price stays unavailable. */
export async function loadPositionRisks(network: Network, user: string, coins: string[]): Promise<PositionRisk[]> {
  const requested = new Set(coins)
  const rows = await Promise.all(dexesOf(coins).map(async dex => ({ dex, state: await info<{
    assetPositions?: { position?: { coin?: string; szi?: string; entryPx?: string; liquidationPx?: string | null } }[]
  }>(network, { type: 'clearinghouseState', user, ...(dex ? { dex } : {}) }) })))
  return rows.flatMap(({ dex, state }) => (state.assetPositions ?? []).flatMap(({ position }) => {
    const coin = prefixCoin(position?.coin, dex)
    const size = Number(position?.szi), entry = Number(position?.entryPx), liquidation = Number(position?.liquidationPx)
    if (!coin || !requested.has(coin) || !Number.isFinite(size) || size === 0 || !Number.isFinite(entry) || entry <= 0) return []
    return [{ coin, size, entry, liquidation: Number.isFinite(liquidation) && liquidation > 0 ? liquidation : null }]
  }))
}
type Clearinghouse = AccountState & { marginSummary?: { accountValue?: string; totalMarginUsed?: string; totalNtlPos?: string }; withdrawable?: string }
/**
 * Positions and open orders across the native perp DEX and every HIP-3 DEX the coins trade on,
 * merged with full coin names. Collateral figures (withdrawable, margin summary) are the native DEX's.
 */
export function mergeSnapshots(rows: { dex: string; state: Clearinghouse; orders: OpenOrder[] }[]) {
  const main = rows.find(r => r.dex === '')
  if (!main) throw new Error('Native account state missing')
  return {
    state: { ...main.state, assetPositions: rows.flatMap(r => (r.state.assetPositions ?? []).map(p => ({ ...p, position: p.position && { ...p.position, coin: prefixCoin(p.position.coin, r.dex) } }))) },
    orders: rows.flatMap(r => (Array.isArray(r.orders) ? r.orders : []).map(o => ({ ...o, coin: prefixCoin(o.coin, r.dex) }))),
  }
}
export async function loadAccountSnapshot(network: Network, user: string, coins: string[] = []) {
  const rows = await Promise.all(dexesOf(coins).map(async dex => {
    const extra = dex ? { dex } : {}
    const [state, orders] = await Promise.all([
      info<Clearinghouse>(network, { type: 'clearinghouseState', user, ...extra }),
      info<OpenOrder[]>(network, { type: 'openOrders', user, ...extra }),
    ])
    return { dex, state, orders }
  }))
  return { ...mergeSnapshots(rows), at: Date.now() }
}

/** Account abstraction: 'unifiedAccount', 'portfolioMargin', 'dexAbstraction', 'default' or 'disabled'. */
export async function loadUserAbstraction(network: Network, user: string): Promise<string> {
  const raw = await info<unknown>(network, { type: 'userAbstraction', user })
  if (typeof raw !== 'string') throw new Error('Account margin mode unavailable')
  return raw
}
/** Modes that let HIP-3 positions draw on the main USDC balance. */
export function sharesHip3Collateral(abstraction: string): boolean {
  return ['unifiedAccount', 'portfolioMargin', 'dexAbstraction'].includes(abstraction)
}
/** Hyperliquid only accepts agentSetAbstraction from an untouched default account. */
export function agentCanSetUnifiedMargin(abstraction: string): boolean {
  return abstraction === 'default'
}

export interface ActiveAssetData { leverage?: { type: string; value: number }; availableToTrade?: [string, string]; markPx?: string }
export async function loadActiveAssetData(network: Network, user: string, coin: string): Promise<ActiveAssetData> {
  return info<ActiveAssetData>(network, { type: 'activeAssetData', user, coin })
}
export interface Book { coin: string; time: number; levels: [{ px: string; sz: string }[], { px: string; sz: string }[]] }
export async function loadBook(network: Network, coin: string): Promise<Book> {
  const book = await info<Book>(network, { type: 'l2Book', coin })
  if (!book || !Array.isArray(book.levels) || book.levels.length !== 2) throw new Error(`${coin}: order book unavailable`)
  return book
}
export function referenceFromBook(book: Book, side: 1 | -1): number {
  if (Date.now() - book.time > 15_000) throw new Error(`${book.coin}: stale order book`)
  const px = Number(book.levels[side === 1 ? 1 : 0]?.[0]?.px)
  if (!(px > 0)) throw new Error(`${book.coin}: empty order book`)
  return px
}
