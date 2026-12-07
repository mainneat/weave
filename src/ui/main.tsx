import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { springs } from './components/motion'
import { basketLeverageCeiling } from '../core/leverage'
import { draftFromSaved, normalizeLegs, sameDefinition, type Market, type Strategy, type StrategyLeg } from '../core/engine'
import { loadAllPerpMarkets, loadPositionRisks } from '../core/hyperliquid'
import type { OperationRecord } from '../core/execution'
import { EXECUTION_NETWORK } from '../core/tradingGate'
import { deleteStrategy, getAllRecords, getStrategies, getStrategyVersions, saveStrategy } from './storage'
import { EMPTY_PREFS, forget, move, readPrefs, toggleFavorite, type LibraryPrefs } from './library'
import { readMarketFavorites, toggleMarketFavorite } from './marketFavorites'
import { chartPositionMarkers } from './chartMarkers'
import { starterStrategies, type StarterStrategy } from './starters'
import { isDirectionalPair, withPairLong } from '../core/pairDirection'
import { basketChartStrategy, isDirectionalBasket, withBasketSide } from '../core/basketDirection'
import { OperationsPanel } from './OperationsPanel'
import { LibraryFilters, StrategyLibrary, type LibrarySection } from './StrategyLibrary'
import { AccountPanel } from './AccountPanel'
import { AccountSocialLinks } from './AccountSocialLinks'
import { ReviewDialog, type ReviewedPlan } from './ReviewDialog'
import { LegRow } from './LegRow'
import { Folder } from './components/Folder'
import { InputRow } from './components/Row'
import { TabKeys } from './components/TabKeys'
import { TradeDialog, type TradeMode } from './TradeDialog'
import { useConfirm } from './components/ConfirmDialog'
import { Button, PrimaryButton } from './components/Button'
import { Plus } from './components/Icons'
import { fixed } from './format'
import { usePlanExpired } from './usePlanExpired'
import { reloadChartTab, sendChartMessage, subscribeChartStatus } from './chartBridge'
import { parseSessionStatus } from './sessionStatus'
import { tradeableChartSelection } from './tradeSelection'
import { createPairDraft, draftNameAfterLegChange, longsFirst, needsDraftConfirmation, pairName } from './navigation'
import './style.css'

const network = EXECUTION_NETWORK
const now = () => Date.now()
type View = 'home' | 'build' | 'positions' | 'account'

/** A draft lists its long legs first. */
const ordered = (s: Strategy): Strategy => ({ ...s, legs: longsFirst(s.legs) })

/** Rescale weights so they total exactly 100 while keeping their proportions. */
/** Every leg already carries the same share (within rounding). */
function equalWeights(legs: StrategyLeg[]): boolean {
  const even = scaleTo100(legs.map(leg => ({ ...leg, weight: 1 })))
  return legs.every((leg, i) => Math.abs((Number(leg.weight) || 0) - even[i].weight) < 0.005)
}

function scaleTo100(legs: StrategyLeg[]): StrategyLeg[] {
  const total = legs.reduce((sum, leg) => sum + (Number(leg.weight) || 0), 0)
  if (!(total > 0)) return legs.map(leg => ({ ...leg, weight: Math.round(10000 / legs.length) / 100 }))
  const scaled = legs.map(leg => ({ ...leg, weight: Math.round((Number(leg.weight) || 0) / total * 10000) / 100 }))
  const drift = Math.round((100 - scaled.reduce((sum, leg) => sum + leg.weight, 0)) * 100) / 100
  const largest = scaled.reduce((best, leg, i) => leg.weight > scaled[best].weight ? i : best, 0)
  scaled[largest] = { ...scaled[largest], weight: Math.round((scaled[largest].weight + drift) * 100) / 100 }
  return scaled
}

function App() {
  const [markets, setMarkets] = useState<Market[]>([])
  const [marketFavorites, setMarketFavorites] = useState<string[]>([])
  const [marketError, setMarketError] = useState('')
  const [loading, setLoading] = useState(true)
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const starters = useMemo(() => starterStrategies(markets), [markets])
  const [strategy, setStrategy] = useState<Strategy | null>(null)
  const [chartError, setChartError] = useState('')
  const [exposure, setExposure] = useState(1000)
  const [leverage, setLeverage] = useState(5)
  const [slippage, setSlippage] = useState(0.5)
  const [notice, setNotice] = useState('')
  const [account, setAccount] = useState('')
  const [agent, setAgent] = useState('')
  const [tradingError, setTradingError] = useState('')
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<ReviewedPlan | null>(null)
  const [operations, setOperations] = useState<OperationRecord[]>([])
  const [activeView, setActiveView] = useState<View>('home')
  const activeViewRef = useRef(activeView)
  activeViewRef.current = activeView
  // Pages slide left or right depending on where the new section sits in the menu.
  const viewOrder: View[] = ['home', 'build', 'positions', 'account']
  const previousView = useRef<View>(activeView)
  const viewDirection = viewOrder.indexOf(activeView) >= viewOrder.indexOf(previousView.current) ? 1 : -1
  useEffect(() => { previousView.current = activeView }, [activeView])
  const [librarySection, setLibrarySection] = useState<LibrarySection>('all')
  const [tradeTarget, setTradeTarget] = useState<Strategy | null>(null)
  // Each leg's max leverage; the basket slider goes up to the largest and lower-max legs are capped.
  const legMaxLeverage = useMemo(() => Object.fromEntries((tradeTarget?.legs ?? []).map(leg => [leg.coin, markets.find(m => m.name === leg.coin)?.maxLeverage ?? 0])), [tradeTarget, markets])
  const legIsolated = useMemo(() => Object.fromEntries((tradeTarget?.legs ?? []).map(leg => [leg.coin, !!markets.find(m => m.name === leg.coin)?.isolatedOnly])), [tradeTarget, markets])
  const maxLeverage = useMemo(() => tradeTarget ? basketLeverageCeiling(tradeTarget.legs.map(leg => legMaxLeverage[leg.coin])) : null, [tradeTarget, legMaxLeverage])
  const [chartedId, setChartedId] = useState<string | null>(null)
  const [chartedStrategy, setChartedStrategy] = useState<Strategy | null>(null)
  const chartRequest = useRef<string | null>(null)
  const [chartReadyRequest, setChartReadyRequest] = useState<string | null>(null)
  const [chartStalled, setChartStalled] = useState(false)
  const homeTradeSelection = useMemo(() => tradeableChartSelection(chartedStrategy, strategies, starters,
    !!chartReadyRequest && chartReadyRequest === chartRequest.current), [chartedStrategy, strategies, starters, chartReadyRequest])
  const markerContext = useRef('')
  const markerOperations = useRef('')
  const [tradeMode, setTradeMode] = useState<TradeMode>('market')
  const [twapMinutes, setTwapMinutes] = useState(30)
  const [twapRandomize, setTwapRandomize] = useState(false)
  const [tradeReview, setTradeReview] = useState<ReviewedPlan | null>(null)
  // Re-render when a reviewed plan reaches its deadline, so Confirm is disabled at that moment rather than at the next click.
  usePlanExpired(review?.plan.expiresAt)
  usePlanExpired(tradeReview?.plan.expiresAt)
  const [tradeError, setTradeError] = useState('')
  const [ask, confirmDialog] = useConfirm()

  useEffect(() => { getStrategies().then(setStrategies).catch(e => setNotice(`Local library unavailable: ${e.message}`)) }, [])
  const [prefs, setPrefs] = useState<LibraryPrefs>(EMPTY_PREFS)
  useEffect(() => { chrome.storage.local.get('library').then(v => setPrefs(readPrefs(v.library))).catch(() => {}) }, [])
  useEffect(() => { chrome.storage.local.get('marketFavorites').then(v => setMarketFavorites(readMarketFavorites(v.marketFavorites))).catch(() => {}) }, [])
  useEffect(() => {
    let live = true
    void chrome.runtime.sendMessage({ type: 'KEEP_ALIVE' }).then(reply => {
      const status = parseSessionStatus(reply)
      if (live && status?.active) { setAccount(status.account); setAgent(status.agent) }
    }).catch(() => {})
    return () => { live = false }
  }, [])
  function updateMarketFavorites(coin: string) {
    const next = toggleMarketFavorite(marketFavorites, coin)
    setMarketFavorites(next)
    void chrome.storage.local.set({ marketFavorites: next }).catch(() => {})
  }
  function updatePrefs(next: LibraryPrefs) { setPrefs(next); void chrome.storage.local.set({ library: next }).catch(() => {}) }
  async function removeStrategy(target: Strategy) {
    const tracked = operations.some(op => op.strategyId === target.id)
    if (!(await ask({ title: `Delete ${target.name}?`, danger: true, confirm: 'Delete',
      body: tracked ? 'Only the saved definition is removed. Its positions and history stay in Positions.' : 'The saved definition is removed from your strategies.' }))) return
    try {
      await deleteStrategy(target.id)
      setStrategies(list => list.filter(x => x.id !== target.id))
      updatePrefs(forget(prefs, target.id))
      if (strategy?.id === target.id) setStrategy(null)
      if (chartedId === target.id) { chartRequest.current = null; setChartReadyRequest(null); setChartedId(null); setChartedStrategy(null) }
      if (tradeTarget?.id === target.id) closeTrade()
      setNotice(`Deleted ${target.name}`)
    } catch (e) { setNotice(`Delete failed: ${(e as Error).message}`) }
  }
  useEffect(() => {
    const selection = chartedStrategy && chartedId === chartedStrategy.id ? chartedStrategy : null
    const selectedMarkets = selection?.legs.map(leg => markets.find(market => market.name === leg.coin)) ?? []
    const marks = selection ? Object.fromEntries(selection.legs.map((leg, index) => [leg.coin, selectedMarkets[index]?.mark])) : null
    const current = now()
    const fresh = !marketError && selectedMarkets.length > 0 && selectedMarkets.every(market => market && current - market.at <= 30_000 && market.at <= current + 1_000)
    // Each leg's price 24h ago and its 24h notional volume, for the chart header's change and summed volume.
    const prevDay = selection && selectedMarkets.every(market => market?.prevDay) ? Object.fromEntries(selection.legs.map((leg, index) => [leg.coin, selectedMarkets[index]!.prevDay!])) : undefined
    const volume = selectedMarkets.length && selectedMarkets.every(market => market?.dayVolume !== undefined) ? selectedMarkets.reduce((sum, market) => sum + market!.dayVolume!, 0) : undefined
    const payload = selection && marks && fresh && Object.values(marks).every(mark => typeof mark === 'number' && Number.isFinite(mark) && mark > 0)
      ? { strategyId: selection.id, marks, ...(prevDay ? { prevDay } : {}), ...(volume !== undefined ? { volume } : {}) } : null
    void sendChartMessage({ type: 'HYPEARLIQUID_CHART_MARKS', payload }).catch(() => {})
  }, [chartedId, chartedStrategy, markets, marketError])

  useEffect(() => {
    let live = true
    async function refresh() {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'LIST_OPERATIONS' })
        if (!live || !res?.ok) return
        setOperations(res.operations)
        for (const op of (res.operations as OperationRecord[]).filter(o => o.state === 'running')) {
          const next = await chrome.runtime.sendMessage({ type: 'RECONCILE', id: op.id }).catch(() => null)
          if (live && next?.ok) setOperations(rows => rows.map(x => x.id === next.operation.id ? next.operation : x))
        }
      } catch { /* worker may restart; local records remain */ }
    }
    refresh()
    const timer = window.setInterval(refresh, 20_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [])

  useEffect(() => {
    let live = true
    const send = (payload: ReturnType<typeof chartPositionMarkers>) => void sendChartMessage({ type: 'HYPEARLIQUID_CHART_MARKERS', payload }).catch(() => {})
    const context = chartedStrategy && chartedId === chartedStrategy.id && account
      ? `${account}:${chartedId}:${JSON.stringify(chartedStrategy.legs)}` : ''
    const operationState = context ? JSON.stringify(operations.filter(op => op.strategyId === chartedId && op.account.toLowerCase() === account.toLowerCase())) : ''
    if (context !== markerContext.current || operationState !== markerOperations.current) {
      markerContext.current = context
      markerOperations.current = operationState
      send(null)
    }
    if (chartedStrategy && account && chartedId === chartedStrategy.id) {
      const marks = Object.fromEntries(markets.map(market => [market.name, market.mark]))
      loadPositionRisks(network, account, chartedStrategy.legs.map(leg => leg.coin))
        .then(risks => { if (live) send(chartPositionMarkers(chartedStrategy, operations, account, marks, risks)) })
        .catch(() => { if (live) send(null) })
    }
    return () => { live = false }
  }, [chartedId, chartedStrategy, account, operations, markets])
  useEffect(() => {
    if (!account) return
    let live = true
    const timer = window.setInterval(async () => {
      try {
        const status = parseSessionStatus(await chrome.runtime.sendMessage({ type: 'KEEP_ALIVE' }))
        if (!live) return
        if (status?.active) { setAccount(status.account); setAgent(status.agent) }
        else if (status?.active === false) { setAccount(''); setAgent(''); setTradingError('Trading session locked. Enable trading again.') }
      }
      catch { /* A transient status request failure must not discard a valid local session. */ }
    }, 20_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [account])
  useEffect(() => {
    let live = true
    async function refresh() {
      try { const rows = await loadAllPerpMarkets(network); if (live) { setMarkets(rows); setMarketError(''); setLoading(false) } }
      catch (e) { if (live) { setMarketError((e as Error).message); setLoading(false) } }
    }
    refresh()
    const timer = window.setInterval(refresh, 15_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [])

  useEffect(() => {
    if (activeView !== 'build' || strategy || markets.length < 2) return
    setStrategy(current => current ?? createPairDraft(markets, crypto.randomUUID()))
  }, [activeView, strategy, markets])

  const weightTotal = strategy?.legs.reduce((sum, leg) => sum + Number(leg.weight || 0), 0) ?? 0
  const weightsValid = Math.abs(weightTotal - 100) <= 0.01
  const savedMatches = !!strategy && weightsValid && strategies.some(s => sameDefinition(strategy, s))
  const isPair = !!strategy && isDirectionalPair(strategy)
  const autoName = strategy && isPair ? pairName(strategy.legs) : ''
  // A pair's name follows its legs; it becomes editable once a third market makes it a basket.
  useEffect(() => { if (strategy && isPair && strategy.name !== autoName) setStrategy(s => s ? { ...s, name: autoName } : s) }, [strategy, isPair, autoName])
  const takenCoins = useMemo(() => new Set(strategy?.legs.map(l => l.coin) ?? []), [strategy])

  useEffect(() => {
    return subscribeChartStatus(message => {
      if (message.requestKey && message.requestKey !== chartRequest.current) return
      if (message.status === 'error') { chartRequest.current = null; setChartReadyRequest(null); setChartError(String(message.detail || 'Native chart unavailable. Reload Hyperliquid.')); setChartedId(null); setChartedStrategy(null) }
      if (message.status === 'slow') setChartError(String(message.detail || 'Chart is still loading.'))
      if (message.status === 'restored') { chartRequest.current = null; setChartReadyRequest(null); setChartedId(null); setChartedStrategy(null) }
      if (message.status === 'ready' && message.requestKey === chartRequest.current) { setChartReadyRequest(message.requestKey); setChartError(''); setChartStalled(false) }
    })
  }, [])
  // A click must always visibly answer: if the page has not drawn the basket after a few seconds, say so and offer a reload.
  const chartLoadingId = chartedId && chartRequest.current && chartReadyRequest !== chartRequest.current ? chartedId : null
  useEffect(() => {
    setChartStalled(false)
    if (!chartLoadingId) return
    const timer = window.setTimeout(() => setChartStalled(true), 6_000)
    return () => window.clearTimeout(timer)
  }, [chartLoadingId, chartReadyRequest])
  function showOnChart(target: Strategy) {
    try {
      const chartTarget = basketChartStrategy(target)
      if (chartTarget.legs.length < 2 || chartTarget.legs.length > 8) {
        setChartError('A chart needs 2 to 8 markets.')
        return
      }
      if (!chartTarget.name.trim() || chartTarget.name.length > 60) {
        setChartError('Give this strategy a name of at most 60 characters to show it on the chart.')
        return
      }
      normalizeLegs(chartTarget.legs)
      const request = crypto.randomUUID()
      chartRequest.current = request
      setChartReadyRequest(null)
      setChartError('')
      setChartedId(chartTarget.id)
      setChartedStrategy(chartTarget)
      void sendChartMessage({ type: 'HYPEARLIQUID_SELECT_BASKET', payload: { id: chartTarget.id, name: chartTarget.name, network, mode: 'synthetic', legs: chartTarget.legs, requestKey: request } }).catch(e => {
        if (request !== chartRequest.current) return
        chartRequest.current = null
        setChartReadyRequest(null)
        setChartError((e as Error).message)
        setChartedId(current => current === chartTarget.id ? null : current)
        setChartedStrategy(current => current?.id === chartTarget.id ? null : current)
      })
    } catch (e) {
      // An incomplete draft in Build stays local until valid; a click in the library always answers.
      if (activeViewRef.current === 'home') setChartError((e as Error).message || 'This strategy cannot be charted.')
    }
  }
  useEffect(() => {
    if (!strategy) return
    const timer = window.setTimeout(() => showOnChart(strategy), 350)
    return () => window.clearTimeout(timer)
  }, [strategy])

  /** True when there is nothing unsaved, or the user agrees to drop it. */
  async function keepDraftCheck(): Promise<boolean> {
    if (!needsDraftConfirmation(strategy?.id ?? null, savedMatches)) return true
    return ask({ title: 'Discard unsaved changes?', body: `Your edits to ${strategy?.name || 'this strategy'} are not saved.`, confirm: 'Discard', cancel: 'Keep editing', danger: true })
  }
  async function newStrategy() {
    if (!(await keepDraftCheck())) return
    const draft = createPairDraft(markets, crypto.randomUUID())
    if (!draft) return
    setStrategy(draft)
    setActiveView('build')
    setChartError(''); setNotice('')
  }
  async function chooseSaved(s: Strategy) {
    if (!(await keepDraftCheck())) return
    setStrategy(ordered(draftFromSaved(s))); setActiveView('build'); setChartError(''); setNotice('Saving an edit creates a new version')
  }
  /** Pairs: the long leg becomes short and the short leg long. The name follows. */
  function reverseSides() { setStrategy(s => s ? { ...s, legs: longsFirst(s.legs.map(l => ({ ...l, side: (l.side * -1) as 1 | -1 }))) } : s) }
  function updateLeg(i: number, patch: Partial<StrategyLeg>) { setStrategy(s => {
    if (!s) return s
    const legs = longsFirst(s.legs.map((l, n) => n === i ? { ...l, ...patch } : l))
    return { ...s, name: draftNameAfterLegChange(s, legs), legs }
  }) }
  function addLeg() {
    if (!strategy) return
    const m = markets.find(m => !takenCoins.has(m.name))
    if (m) {
      const legs: StrategyLeg[] = longsFirst([...strategy.legs, { coin: m.name, side: 1 as const, weight: 1 }])
      setStrategy({ ...strategy, name: draftNameAfterLegChange(strategy, legs), legs })
    }
  }
  async function save() {
    if (!strategy) return
    try {
      if (strategy.legs.length < 2) throw new Error('Choose at least two markets')
      if (!weightsValid) throw new Error('Weights must total 100% before saving')
      const old = strategies.find(s => s.id === strategy.id)
      const next = { ...strategy, version: old ? old.version + 1 : 1, name: strategy.name.trim(), legs: normalizeLegs(strategy.legs) }
      if (!next.name) throw new Error('Name is required')
      await saveStrategy(next)
      setStrategies(s => [next, ...s.filter(x => x.id !== next.id)])
      setStrategy(draftFromSaved(next)); setNotice(`Saved ${next.name} · v${next.version}`); setActiveView('home')
    } catch (e) { setNotice((e as Error).message) }
  }
  async function discard() {
    if (!(await keepDraftCheck())) return
    setStrategy(null); setActiveView('home'); setNotice('')
  }
  function openTrade(target: Strategy) {
    setTradeTarget(basketChartStrategy(target)); setTradeReview(null); setTradeError(''); setNotice('')
    showOnChart(target)
  }
  async function tradeStarter(starter: StarterStrategy) {
    if (busy) return
    setBusy(true)
    try {
      const matching = strategies.find(saved => saved.origin === 'preset' && saved.legs.length === starter.legs.length && saved.legs.every((leg, index) =>
        leg.coin === starter.legs[index].coin && leg.side === starter.legs[index].side && Math.abs(leg.weight - starter.legs[index].weight) < 1e-8))
      if (matching) { openTrade(matching); return }
      const saved: Strategy = { id: crypto.randomUUID(), version: 1, name: starter.name, legs: starter.legs.map(leg => ({ ...leg })), origin: 'preset' }
      await saveStrategy(saved)
      setStrategies(rows => [saved, ...rows])
      openTrade(saved)
    } catch (error) { setNotice(`Could not prepare starter: ${(error as Error).message}`) }
    finally { setBusy(false) }
  }
  function closeTrade() { setTradeTarget(null); setTradeReview(null); setTradeError('') }
  function swapTradePair() {
    if (!tradeTarget || !isDirectionalPair(tradeTarget)) return
    const shortCoin = tradeTarget.legs.find(leg => leg.side === -1)?.coin
    if (!shortCoin) return
    const saved = strategies.find(row => row.id === tradeTarget.id) ?? tradeTarget
    const next = withPairLong(saved, shortCoin)
    setTradeTarget(next)
    setTradeReview(null)
    setTradeError('')
    showOnChart(next)
  }
  function setBasketTradeSide(side: 1 | -1) {
    if (!tradeTarget || !isDirectionalBasket(tradeTarget)) return
    const saved = strategies.find(row => row.id === tradeTarget.id) ?? tradeTarget
    const next = withBasketSide(saved, side)
    setTradeTarget(next)
    setTradeReview(null)
    setTradeError('')
  }
  async function enableFromTrade() {
    await enableTrading()
  }
  async function reviewTrade() {
    if (!tradeTarget) return
    setBusy(true); setTradeError('')
    try {
      const execution = tradeMode === 'twap' ? { kind: 'twap', minutes: twapMinutes, randomize: twapRandomize } : { kind: 'market', slippage: slippage / 100 }
      const res = await chrome.runtime.sendMessage({ type: 'PREPARE_OPEN', strategyId: tradeTarget.id, version: tradeTarget.version, exposure, execution, leverage: maxLeverage ? Math.min(leverage, maxLeverage) : leverage,
        ...(isDirectionalPair(tradeTarget) ? { longCoin: tradeTarget.legs.find(leg => leg.side === 1)?.coin } : {}),
        ...(isDirectionalBasket(tradeTarget) ? { basketSide: tradeTarget.legs[0].side } : {}) })
      if (!res?.ok) throw new Error(res?.error || 'Preview failed')
      setTradeReview(res.plan)
    } catch (e) { setTradeError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function confirmTrade() {
    if (!tradeReview) return
    setBusy(true); setTradeError('')
    try {
      const res = await chrome.runtime.sendMessage({ type: 'CONFIRM_PLAN', id: tradeReview.id })
      if (!res?.ok) throw new Error(res?.error || 'Submission failed')
      setOperations(rows => [res.operation, ...rows.filter(x => x.id !== res.operation.id)])
      setNotice(res.operation.state === 'running' ? `TWAP running for ${tradeReview.strategyName}. Follow it in Positions.` : `Operation ${res.operation.state}. Review each leg before further action.`)
      closeTrade()
      setActiveView('positions')
    } catch (e) { setTradeError((e as Error).message); setTradeReview(null) }
    finally { setBusy(false) }
  }
  async function exportRegister(recovery: boolean) {
    if (recovery && !(await ask({ title: 'Export recovery JSON?', body: 'It includes wallet addresses and order IDs, but no keys. Save it somewhere private.', confirm: 'Export' }))) return
    try {
      const [definitions, versions, operations, plans] = await Promise.all([getStrategies(), getStrategyVersions(), getAllRecords<unknown>('operations'), getAllRecords<unknown>('plans')])
      const document = { format: 'hypearliquid-register-v1', createdAt: new Date().toISOString(), definitions, versions, operations, plans }
      const json = JSON.stringify(document, (key, value) => !recovery && ['account','cloid','oid','agent'].includes(key) ? '[redacted]' : value, 2)
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const link = window.document.createElement('a')
      link.href = url; link.download = `WEAVE-${recovery ? 'recovery' : 'diagnostics'}-${new Date().toISOString().slice(0,10)}.json`
      link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice(`${recovery ? 'Recovery' : 'Redacted diagnostic'} JSON exported. No signing keys are included.`)
    } catch (e) { setNotice(`Export failed: ${(e as Error).message}`) }
  }
  async function enableTrading() {
    setBusy(true); setTradingError(''); setNotice('')
    try {
      const result = await chrome.runtime.sendMessage({ type: 'ENABLE_TRADING' })
      if (!result?.ok) throw new Error(result?.error || 'Wallet authorization failed')
      setAccount(result.account); setAgent(result.agent); setTradeError('')
      const margin = result.margin as { mode: string; changed: boolean; needsUserAction?: boolean; error?: string } | undefined
      if (margin?.changed) setNotice('Unified account is on. HIP-3 positions can use your shared collateral.')
      else if (margin?.needsUserAction) setNotice('Trading is connected. For HIP-3, select Unified account in Hyperliquid Settings → Account Unification Mode, then reconnect. Native perps are ready.')
      else if (margin?.error) setTradingError(`${margin.error}. Native perps are ready; HIP-3 needs Unified account.`)
    } catch (e) { setTradingError((e as Error).message); setTradeError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function revokeTrading() {
    if (!(await ask({ title: 'Revoke the trading agent?', body: 'Orders can no longer be placed from the panel until you approve again. Open positions stay open.', confirm: 'Revoke', danger: true }))) return
    setBusy(true); setTradingError('')
    try {
      const res = await chrome.runtime.sendMessage({ type: 'REVOKE_TRADING' })
      if (!res?.ok) throw new Error(res?.error || 'Revocation failed')
      setAccount(''); setAgent(''); setNotice(`Agent revoked for ${res.account}. Open positions remain on Hyperliquid.`)
    } catch (e) { setTradingError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function request(message: Record<string, unknown>, fallback: string, onOk: (res: any) => void) {
    setBusy(true); setTradingError('')
    try {
      const res = await chrome.runtime.sendMessage(message)
      if (!res?.ok) throw new Error(res?.error || fallback)
      onOk(res)
    } catch (e) { setTradingError((e as Error).message) }
    finally { setBusy(false) }
  }
  const reviewClose = (id: string) => request({ type: 'PREPARE_CLOSE', sourceOperationId: id, slippage: slippage / 100 }, 'Close preview failed', res => setReview(res.plan))
  const reviewComplete = (id: string) => request({ type: 'PREPARE_COMPLETE', sourceOperationId: id, slippage: slippage / 100 }, 'Completion preview failed', res => setReview(res.plan))
  const replaceOperation = (res: { operation: OperationRecord }) => setOperations(rows => rows.map(x => x.id === res.operation.id ? res.operation : x))
  const keepPartial = (id: string) => request({ type: 'KEEP_PARTIAL', id }, 'Could not verify current exposure', replaceOperation)
  const refreshFunding = (id: string) => request({ type: 'FUNDING_SUMMARY', id }, 'Funding lookup failed', replaceOperation)
  const reconcile = (id: string) => request({ type: 'RECONCILE', id }, 'Reconciliation failed', replaceOperation)
  const cancelTwap = async (id: string) => { if (await ask({ title: 'Cancel this TWAP?', body: 'Every running leg stops. Slices already filled stay open on Hyperliquid.', confirm: 'Cancel TWAP', cancel: 'Keep running', danger: true })) void request({ type: 'CANCEL_TWAP', id }, 'TWAP cancel failed', replaceOperation) }
  async function confirmReview() {
    if (!review) return
    setBusy(true); setTradingError('')
    try {
      const res = await chrome.runtime.sendMessage({ type: 'CONFIRM_PLAN', id: review.id })
      if (!res?.ok) throw new Error(res?.error || 'Submission failed')
      setOperations(rows => [res.operation, ...rows.filter(x => x.id !== res.operation.id)])
      setNotice(`Operation ${res.operation.state}. Review each leg before further action.`)
      setReview(null)
      setActiveView('positions')
    } catch (e) { setTradingError((e as Error).message); setReview(null) }
    finally { setBusy(false) }
  }

  return <MotionConfig reducedMotion="user">
    <div className="app">
      <a className="skip-link" href="#main-content">Skip to workspace</a>
      <header className="top">
        <TabKeys label="Sections" value={activeView} onChange={setActiveView} options={[{ value: 'home', label: 'Home' }, { value: 'build', label: 'Build' }, { value: 'positions', label: 'Positions' }, { value: 'account', label: 'Account' }]}/>
        {activeView === 'home' && <LibraryFilters value={librarySection} onChange={setLibrarySection}/>}
      </header>

      <main className="scroll" id="main-content" tabIndex={-1}>
        <AnimatePresence mode="popLayout" initial={false} custom={viewDirection}>
        <motion.div key={activeView} className="view-page" custom={viewDirection} variants={pageVariants} initial="enter" animate="center" exit="exit" transition={springs.page}>
        {activeView === 'home' ? <StrategyLibrary strategies={strategies} activeSection={librarySection} chartedId={homeTradeSelection?.strategy.id ?? null} loadingId={chartLoadingId} prefs={prefs} onFavorite={s => updatePrefs(toggleFavorite(prefs, s.id))} onMove={(s, shown, dir) => updatePrefs(move(prefs, shown, s.id, dir))} onDelete={s => void removeStrategy(s)} onPreview={showOnChart} onUpdate={chooseSaved} onTrade={openTrade} starters={starters} onTradeStarter={s => void tradeStarter(s)} marketStatus={markets.length ? 'ready' : loading ? 'loading' : marketError ? 'error' : 'ready'} onBuild={() => void newStrategy()}/> : activeView === 'build' ? strategy ? <div className="workspace-view editor-view">
          <div className="editor-heading"><div><p className="editor-type">{isPair ? 'PAIR' : 'BASKET'}</p><h2>{strategy.name || 'Untitled strategy'}</h2></div><Button onClick={newStrategy} disabled={markets.length < 2}>New strategy</Button></div>
          <p className={`draft-badge ${savedMatches ? 'is-saved' : ''}`}>{savedMatches ? `Saved · v${strategy.version}` : 'Unsaved draft'}</p>
            <Folder title="Composition" meta={<span className="mono">{strategy.legs.length} legs</span>}>
              <InputRow label="Name" mono={false} align="start" value={isPair ? autoName : strategy.name} maxLength={60} readOnly={isPair}
                aria-description={isPair ? 'Named after its legs, long first' : undefined} onChange={e => setStrategy({ ...strategy, name: e.target.value })}/>
              <div className="legs">
                {strategy.legs.map((leg, i) => <LegRow key={i} leg={leg} index={i} markets={markets} taken={takenCoins} favorites={marketFavorites} onFavorite={updateMarketFavorites} canRemove={strategy.legs.length > 2}
                  onChange={patch => updateLeg(i, patch)} onRemove={() => setStrategy({ ...strategy, legs: strategy.legs.filter((_, n) => n !== i) })}/>)}
              </div>
              <div className="leg-foot">
                <span className="leg-tools">
                  <Button onClick={addLeg} disabled={strategy.legs.length >= 8 || strategy.legs.length >= markets.length}><Plus/>Add market</Button>
                  {isPair && <Button onClick={reverseSides} aria-label={`Reverse sides: make ${strategy.legs.find(l => l.side === -1)?.coin ?? 'the short leg'} long`}>Reverse</Button>}
                  <Button onClick={() => setStrategy({ ...strategy, legs: scaleTo100(strategy.legs.map(leg => ({ ...leg, weight: 1 }))) })} disabled={equalWeights(strategy.legs)}>Equal size</Button>
                </span>
                <span className="leg-total">
                  {!weightsValid && <button type="button" className="mini-key mini-key-warn" onClick={() => setStrategy({ ...strategy, legs: scaleTo100(strategy.legs) })}>Scale to 100%</button>}
                  <span className={`total mono ${weightsValid ? '' : 'total-off'}`} role="status" aria-label={`Weights total ${fixed(weightTotal)} percent of 100`}>{fixed(weightTotal)}<span className="total-of"> / 100%</span></span>
                </span>
              </div>
            </Folder>


        </div> : <div className="build-start">{loading ? <p role="status">Loading markets…</p> : marketError ? <p className="alert" role="alert">Markets unavailable. Check your connection; retrying.</p> : <p role="status">{markets.length < 2 ? 'Waiting for two markets…' : 'Preparing pair…'}</p>}</div> : activeView === 'account' ? <AccountPanel account={account} agent={agent} busy={busy} onEnable={enableTrading} onRevoke={revokeTrading} onExport={exportRegister}/> : <OperationsPanel operations={operations} account={account} markets={markets} busy={busy} onReconcile={reconcile} onClose={reviewClose} onComplete={reviewComplete} onKeep={keepPartial} onFunding={refreshFunding} onCancelTwap={cancelTwap} onBrowse={() => setActiveView('home')}/>}
        </motion.div>
        </AnimatePresence>
      </main>

      {(activeView === 'account' || (activeView === 'build' && strategy) || notice || tradingError || chartError || chartStalled) && <footer className="dock">
        {(notice || tradingError || chartError || chartStalled) && <div className="feedback">
          {notice && <p className="notice" role="status">{notice}</p>}
          {tradingError && <p className="alert" role="alert">{tradingError}</p>}
          {(chartError || chartStalled) && <div className="alert alert-action" role="alert">
            <p>Chart: {chartError || 'Hyperliquid has not drawn this basket yet.'}</p>
            <button type="button" className="alert-button" onClick={() => { setChartStalled(false); setChartError(''); void reloadChartTab() }}>Reload Hyperliquid</button>
          </div>}
        </div>}
        {activeView === 'build' && strategy && <div className="dock-actions">
          <Button onClick={discard} disabled={busy}>Discard</Button>
          <PrimaryButton onClick={() => void save()} disabled={busy || !weightsValid || savedMatches}>{savedMatches ? 'Saved' : strategies.some(x => x.id === strategy.id) ? 'Save changes' : 'Save strategy'}</PrimaryButton>
        </div>}
        {activeView === 'account' && <AccountSocialLinks/>}
      </footer>}

      {confirmDialog}
      <ReviewDialog review={review} busy={busy} onCancel={() => setReview(null)} onConfirm={confirmReview}/>
      <TradeDialog strategy={tradeTarget} account={account} busy={busy} error={tradeError} review={tradeReview}
        mode={tradeMode} exposure={exposure} slippage={slippage} minutes={twapMinutes} randomize={twapRandomize}
        leverage={maxLeverage ? Math.min(leverage, maxLeverage) : leverage} maxLeverage={maxLeverage} legMaxLeverage={legMaxLeverage} legIsolated={legIsolated} onLeverage={setLeverage}
        onMode={setTradeMode} onExposure={setExposure} onSlippage={setSlippage} onMinutes={setTwapMinutes} onRandomize={setTwapRandomize}
        onSwapSides={swapTradePair} onBasketSide={setBasketTradeSide} onEnable={() => void enableFromTrade()} onReview={() => void reviewTrade()} onBack={() => { setTradeReview(null); setTradeError('') }} onConfirm={() => void confirmTrade()} onClose={closeTrade}/>
    </div>
  </MotionConfig>
}

const pageVariants = {
  enter: (direction: number) => ({ x: `${direction * 100}%`, opacity: 0.4 }),
  center: { x: '0%', opacity: 1 },
  exit: (direction: number) => ({ x: `${direction * -100}%`, opacity: 0.4 }),
}

createRoot(document.getElementById('root')!).render(<App />)
