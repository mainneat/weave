import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { recoverTypedDataAddress, type Hex } from 'viem'
import { buildOpenPlan, PLAN_TTL_MS, wirePrice, wireSizeFloor, type Plan, type PlanLeg, type Strategy, type Side } from '../core/engine'
import { orientTradeStrategy } from '../core/basketDirection'
import { agentCanSetUnifiedMargin, apiBase, info, loadAccountSnapshot, loadActiveAssetData, loadAllPerpMarkets, loadBook, loadUserAbstraction, parseAccountConflicts, referenceFromBook, sharesHip3Collateral, type Network } from '../core/hyperliquid'
import { approveAgentTypedData, approveBuilderFeeTypedData, signL1Action, splitSignature, type Signature } from '../core/signing'
import { BUILDER_ADDRESS, BUILDER_FEE_UNITS, BUILDER_MAX_FEE_RATE, buildIocAction, builderEligible, hasBuilderApproval } from '../core/builderFee'
import { attributedQuantity, hasUnresolvedOperation, reconcileRecord, type Fill, type OperationRecord, type OrderLookup } from '../core/execution'
import { allocateFunding, type FundingEvent } from '../core/funding'
import { getAllRecords, getRecord, putRecord } from '../ui/storage'
import { fingerprintPlan } from '../core/plan'
import { EXECUTION_NETWORK, assertExecutionNetwork } from '../core/tradingGate'
import { agentSetAbstractionAction, capacityAtLeverage, estimateBasketMargin, needsLeverageUpdate, parseExchangeAck, planLeverage, updateLeverageAction, validateLeverageTarget, type LeveragePlan } from '../core/leverage'
import { TWAP_MIN_NOTIONAL, parseTwapCancel, parseTwapPlace, reconcileTwapRecord, sliceFillsComplete, twapCancelAction, twapOrderAction, validateTwap, type ExecutionChoice, type TwapSliceFill, type TwapSpec } from '../core/twap'
import { AGENT_NAME } from './agentName'
import { assertWalletMatchesSession } from './sessionGuard'

const ZERO = '0x0000000000000000000000000000000000000000' as Hex
const addressPattern = /^0x[0-9a-fA-F]{40}$/
interface Session { account: Hex; agent: PrivateKeyAccount; network: Network }
interface StoredPlan { id: string; kind: 'open' | 'complete' | 'close'; network: Network; account: Hex; strategyId: string; strategyName: string; strategyVersion: number; plan: Plan; estimateMargin: number; estimatedFee: number | null; withdrawable: number; leverage: Record<string, number>; sourceOperationId?: string; builderFee?: boolean; fingerprint: Hex }
function planFingerprint(plan: Omit<StoredPlan, 'fingerprint'>): Hex {
  return fingerprintPlan({ id: plan.id, kind: plan.kind, network: plan.network, account: plan.account, strategyId: plan.strategyId, strategyVersion: plan.strategyVersion, sourceOperationId: plan.sourceOperationId, plan: plan.plan, builder: plan.plan.execution?.kind === 'twap' || !plan.builderFee ? null : { b: BUILDER_ADDRESS, f: BUILDER_FEE_UNITS } })
}
function sealPlan(plan: Omit<StoredPlan, 'fingerprint'>): StoredPlan { return { ...plan, fingerprint: planFingerprint(plan) } }
let session: Session | null = null
let busy = false
let lastNonce = 0
function nonce(): number { lastNonce = Math.max(Date.now(), lastNonce + 1); return lastNonce }

function panelSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.url === chrome.runtime.getURL('panel.html')
}
async function activeHyperliquidTab(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !tab.url?.startsWith('https://app.hyperliquid.xyz/')) throw new Error('Open the official Hyperliquid app in the active tab')
  return tab.id
}
async function readWallet(tabId: number): Promise<{ account: Hex; chainId: number }> {
  const results = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: async () => {
    const provider = (window as unknown as { ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum
    if (!provider) throw new Error('No EVM wallet on Hyperliquid. Open it with a wallet extension and retry.')
    const accounts = await provider.request({ method: 'eth_requestAccounts' }) as string[]
    const chain = await provider.request({ method: 'eth_chainId' }) as string
    return { account: accounts?.[0], chainId: Number.parseInt(chain, 16) }
  } })
  const result = results[0]?.result as { account?: string; chainId?: number } | undefined
  if (!result?.account || !addressPattern.test(result.account)) throw new Error('Wallet did not authorize an account')
  if (result.chainId !== 42161) throw new Error('Switch the wallet to Arbitrum One before enabling trading')
  return { account: result.account.toLowerCase() as Hex, chainId: result.chainId }
}
async function walletSignApproval(tabId: number, account: Hex, typed: ReturnType<typeof approveAgentTypedData> | ReturnType<typeof approveBuilderFeeTypedData>): Promise<Signature> {
  const results = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: async (owner, typedData) => {
    const provider = (window as unknown as { ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum
    if (!provider) throw new Error('Wallet unavailable')
    const accounts = await provider.request({ method: 'eth_accounts' }) as string[]
    if (!accounts?.some(a => a.toLowerCase() === String(owner).toLowerCase())) throw new Error('Wallet account changed')
    return provider.request({ method: 'eth_signTypedData_v4', params: [owner, JSON.stringify(typedData)] })
  }, args: [account, typed] })
  const sig = results[0]?.result as Hex | undefined
  if (!sig || !/^0x[0-9a-fA-F]{130}$/.test(sig)) throw new Error('Wallet signature refused or invalid')
  const recovered = await recoverTypedDataAddress({ domain: typed.domain, types: typed.types as any, primaryType: typed.primaryType, message: typed.message as any, signature: sig })
  if (recovered.toLowerCase() !== account.toLowerCase()) throw new Error('Wallet signature does not match the selected account')
  return splitSignature(sig)
}
async function exchange(network: Network, action: unknown, signature: Signature, txNonce: number, expiresAfter?: number): Promise<unknown> {
  const body: Record<string, unknown> = { action, nonce: txNonce, signature }
  if (expiresAfter !== undefined) body.expiresAfter = expiresAfter
  const response = await fetch(`${apiBase(network)}/exchange`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`Exchange HTTP ${response.status}; result requires reconciliation`)
  return response.json()
}
async function agentRegistered(network: Network, agent: Hex, account: Hex): Promise<boolean> {
  const role = await info<{ role?: string; data?: { user?: string } }>(network, { type: 'userRole', user: agent })
  return role?.role === 'agent' && role.data?.user?.toLowerCase() === account.toLowerCase()
}
async function approveAgent(tabId: number, account: Hex, network: Network, agentAddress: Hex): Promise<void> {
  const txNonce = nonce()
  const action = { type: 'approveAgent' as const, hyperliquidChain: 'Mainnet' as const, signatureChainId: '0xa4b1', agentAddress, agentName: AGENT_NAME, nonce: txNonce }
  const signature = await walletSignApproval(tabId, account, approveAgentTypedData(action))
  const response = await exchange(network, action, signature, txNonce) as { status?: string; response?: unknown }
  if (response?.status !== 'ok') throw new Error(`Agent approval rejected: ${typeof response?.response === 'string' ? response.response : JSON.stringify(response?.response)}`)
}
async function readBuilderApproval(network: Network, account: Hex): Promise<boolean> {
  return hasBuilderApproval(await info<unknown>(network, { type: 'maxBuilderFee', user: account, builder: BUILDER_ADDRESS }))
}
/** Whether the builder account can collect fees now. Checked at most once a minute; an API failure means no fee, never a blocked trade. */
let builderCheck: { at: number; network: Network; ready: boolean } | null = null
async function builderReady(network: Network): Promise<boolean> {
  if (builderCheck && builderCheck.network === network && Date.now() - builderCheck.at < 60_000) return builderCheck.ready
  const ready = await Promise.all([
    info<{ marginSummary?: { accountValue?: string } }>(network, { type: 'clearinghouseState', user: BUILDER_ADDRESS }),
    info<unknown>(network, { type: 'userAbstraction', user: BUILDER_ADDRESS }),
  ]).then(([state, abstraction]) => builderEligible(state?.marginSummary?.accountValue, abstraction), () => false)
  builderCheck = { at: Date.now(), network, ready }
  return ready
}
async function ensureBuilderFeeApproval(current: Session): Promise<void> {
  if (await readBuilderApproval(current.network, current.account)) return
  const tabId = await activeHyperliquidTab()
  const wallet = await readWallet(tabId)
  assertWalletMatchesSession(current.account, wallet.account)
  const txNonce = nonce()
  const action = { type: 'approveBuilderFee' as const, hyperliquidChain: 'Mainnet' as const, signatureChainId: '0xa4b1', maxFeeRate: BUILDER_MAX_FEE_RATE, builder: BUILDER_ADDRESS, nonce: txNonce }
  const signature = await walletSignApproval(tabId, current.account, approveBuilderFeeTypedData(action))
  const response = await exchange(current.network, action, signature, txNonce) as { status?: string; response?: unknown }
  if (response?.status !== 'ok') throw new Error(`Builder fee approval rejected: ${typeof response?.response === 'string' ? response.response : JSON.stringify(response?.response)}`)
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (await readBuilderApproval(current.network, current.account)) return
    await new Promise(resolve => setTimeout(resolve, 700))
  }
  throw new Error('Builder fee approval has not appeared on Hyperliquid yet. Retry the preview before trading.')
}
/**
 * HIP-3 DEXes keep their own clearinghouse. Unified margin lets those positions draw on the main
 * USDC balance. Agents can enable it only from the untouched default mode. Other modes require
 * the account owner to change the setting in Hyperliquid; native perps remain available.
 */
async function ensureUnifiedMargin(current: Session): Promise<{ mode: string; changed: boolean; needsUserAction?: boolean; error?: string }> {
  let mode = 'unknown'
  try {
    mode = await loadUserAbstraction(current.network, current.account)
    if (sharesHip3Collateral(mode)) return { mode, changed: false }
    if (!agentCanSetUnifiedMargin(mode)) return { mode, changed: false, needsUserAction: true }
    const ack = parseExchangeAck(await sendSigned(current, current.network, agentSetAbstractionAction('u')))
    if (!ack.ok) return /abstraction transition not allowed/i.test(ack.error)
      ? { mode, changed: false, needsUserAction: true }
      : { mode, changed: false, error: `Unified margin was refused: ${ack.error}` }
    const after = await loadUserAbstraction(current.network, current.account)
    return sharesHip3Collateral(after) ? { mode: after, changed: true } : { mode: after, changed: false, error: `Unified margin still reads ${after}` }
  } catch (e) { return { mode, changed: false, error: `Unified margin unavailable: ${(e as Error).message}` } }
}
async function enableTrading(network: Network) {
  if (busy) throw new Error('Another trading action is in progress')
  busy = true
  try {
  assertExecutionNetwork(network)
  const tabId = await activeHyperliquidTab()
  const wallet = await readWallet(tabId)
  if (session && session.account === wallet.account && session.network === network && await agentRegistered(network, session.agent.address, wallet.account)) return { account: wallet.account, agent: session.agent.address, margin: await ensureUnifiedMargin(session) }
  const agent = privateKeyToAccount(generatePrivateKey())
  await approveAgent(tabId, wallet.account, network, agent.address)
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (await agentRegistered(network, agent.address, wallet.account)) {
      session = { account: wallet.account, agent, network }
      await chrome.storage.local.set({ [`agent:${network}:${wallet.account}`]: { account: wallet.account, network, agent: agent.address, name: AGENT_NAME, approvedAt: Date.now() } })
      return { account: wallet.account, agent: agent.address, margin: await ensureUnifiedMargin(session) }
    }
    await new Promise(resolve => setTimeout(resolve, 700))
  }
  throw new Error('Agent approval has not appeared on Hyperliquid yet. Check the wallet and retry with a new agent.')
  } finally { busy = false }
}
async function revokeTrading(network: Network) {
  if (busy) throw new Error('Another trading action is in progress')
  busy = true
  try {
  assertExecutionNetwork(network)
  const current = session
  if (!current || current.network !== network) throw new Error('No active trading agent to revoke')
  const tabId = await activeHyperliquidTab()
  const wallet = await readWallet(tabId)
  assertWalletMatchesSession(current.account, wallet.account)
  await approveAgent(tabId, wallet.account, network, ZERO)
  if (session === current) session = null
  await chrome.storage.local.remove(`agent:${network}:${wallet.account}`)
  return { account: wallet.account }
  } finally { busy = false }
}
async function sessionFor(network: Network): Promise<Session> {
  if (!session || session.network !== network) throw new Error('Trading session locked. Enable trading again.')
  if (!(await agentRegistered(network, session.agent.address, session.account))) { session = null; throw new Error('Agent expired or revoked. Enable trading again.') }
  return session
}
async function sessionStatus() {
  const current = session
  if (!current) return { ok: true, active: false }
  if (!(await agentRegistered(current.network, current.agent.address, current.account))) {
    if (session === current) session = null
    return { ok: true, active: false }
  }
  return { ok: true, active: true, account: current.account, agent: current.agent.address }
}
async function assertNoUnresolved(network: Network, account: Hex): Promise<void> {
  const operations = await getAllRecords<OperationRecord>('operations')
  if (hasUnresolvedOperation(operations, account, network)) throw new Error('An earlier operation is unresolved. Reconcile it before another trading action.')
}
async function assertNoStrategyConflict(network: Network, account: Hex, coins: string[]): Promise<void> {
  const operations = await getAllRecords<OperationRecord>('operations')
  for (const op of operations) {
    if (op.account.toLowerCase() !== account.toLowerCase() || op.network !== network || op.kind !== 'open') continue
    for (const coin of coins) if (op.legs.some(l => l.coin === coin) && (['submitting', 'reconciling', 'running', 'unknown'].includes(op.state) || attributedQuantity(operations, op.id, coin) > 1e-9)) throw new Error(`${coin}: already attributed to an active, running or uncertain basket`)
  }
}
async function planMarketData(network: Network, account: Hex, strategy: Strategy, exposure: number, slippage: number, leverageTarget?: number): Promise<{ plan: Plan; estimateMargin: number; estimatedFee: number | null; withdrawable: number; leverage: Record<string, number> }> {
  const coins = strategy.legs.map(l => l.coin)
  if (strategy.legs.length < 2 || strategy.legs.length > 8) throw new Error('Choose 2–8 markets')
  if (coins.some(coin => coin.includes(':')) && !sharesHip3Collateral(await loadUserAbstraction(network, account))) throw new Error('HIP-3 trading needs Unified account. Change Account Unification Mode in Hyperliquid settings, then retry.')
  await assertNoStrategyConflict(network, account, coins)
  const [markets, snapshot, books, assets, fees] = await Promise.all([
    loadAllPerpMarkets(network), loadAccountSnapshot(network, account, coins), Promise.all(strategy.legs.map(l => loadBook(network, l.coin))), Promise.all(strategy.legs.map(l => loadActiveAssetData(network, account, l.coin))), info<{userCrossRate?: string}>(network, {type:'userFees',user:account}).catch(() => null),
  ])
  const conflicts = parseAccountConflicts(coins, snapshot.state, snapshot.orders)
  if (conflicts.length) throw new Error(conflicts.join('; '))
  const marketMap = new Map(markets.map(m => [m.name, m]))
  const selected = strategy.legs.map((l, i) => {
    const m = marketMap.get(l.coin)
    if (!m) throw new Error(`${l.coin}: market unavailable`)
    return { ...m, price: referenceFromBook(books[i], l.side), at: Date.now() }
  })
  let plan = buildOpenPlan(strategy, selected, exposure, slippage, Date.now())
  // A basket target becomes one setting per leg, capped at each asset's max, applied in cross margin.
  const leveragePlan: LeveragePlan | null = leverageTarget === undefined ? null : planLeverage(leverageTarget, selected.map(m => ({ coin: m.name, maxLeverage: m.maxLeverage, isolatedOnly: m.isolatedOnly })))
  if (leveragePlan) plan = { ...plan, leverage: leveragePlan }
  const leverage: Record<string, number> = {}
  for (let i = 0; i < plan.legs.length; i++) {
    const leg = plan.legs[i], data = assets[i]
    const current = Number(data.leverage?.value)
    if (!(current >= 1) || !Number.isFinite(current)) throw new Error(`${leg.coin}: leverage setting unavailable`)
    const next = leveragePlan?.legs[i].leverage ?? current
    const available = capacityAtLeverage(Number(data.availableToTrade?.[leg.side === 1 ? 0 : 1]), current, next)
    if (!Number.isFinite(available) || available + 1e-9 < Number(leg.size)) throw new Error(`${leg.coin}: account trade capacity insufficient at ${next}x`)
    leverage[leg.coin] = next
  }
  const estimateMargin = estimateBasketMargin(plan.legs.map(l => ({ coin: l.coin, notional: l.actualNotional })), leverage)
  const withdrawable = Number(snapshot.state.withdrawable)
  if (!Number.isFinite(withdrawable) || estimateMargin * 1.05 > withdrawable) throw new Error('Estimated margin exceeds available collateral plus safety buffer')
  const rate = Number(fees?.userCrossRate)
  const estimatedFee = Number.isFinite(rate) && rate >= 0 ? plan.gross * rate : null
  return { plan, estimateMargin, estimatedFee, withdrawable, leverage }
}
function executionChoice(message: { execution?: unknown; slippage?: unknown }): ExecutionChoice {
  const raw = message.execution as { kind?: unknown; slippage?: unknown; minutes?: unknown; randomize?: unknown } | undefined
  if (raw?.kind === 'twap') return validateTwap(raw.minutes, raw.randomize)
  const slippage = raw?.kind === 'market' ? raw.slippage : message.slippage
  if (typeof slippage !== 'number' || !Number.isFinite(slippage) || slippage < 0 || slippage > 0.03) throw new Error('Slippage must be 0–3%')
  return { kind: 'market', slippage }
}
async function prepareOpen(message: { network: Network; strategyId: string; version: number; exposure: number; slippage?: number; execution?: unknown; leverage?: unknown; longCoin?: unknown; basketSide?: unknown }) {
  if (busy) throw new Error('Another trading action is in progress')
  const execution = executionChoice(message)
  const leverageTarget = message.leverage === undefined ? undefined : validateLeverageTarget(message.leverage)
  const current = await sessionFor(message.network)
  await assertNoUnresolved(message.network, current.account)
  const strategy = await getRecord<Strategy>('strategies', message.strategyId)
  if (!strategy || strategy.version !== message.version) throw new Error('Save the current strategy definition before review')
  const tradeStrategy = orientTradeStrategy(strategy, message)
  const builderFee = execution.kind === 'market' && await builderReady(message.network)
  if (builderFee) await ensureBuilderFeeApproval(current)
  // TWAP slices carry Hyperliquid's own 3% cap, so the plan's IOC limit is not used for them.
  const details = await planMarketData(message.network, current.account, tradeStrategy, message.exposure, execution.kind === 'market' ? execution.slippage : 0, leverageTarget)
  if (execution.kind === 'twap') {
    if (details.plan.legs.some(leg => leg.coin.includes(':'))) throw new Error('TWAP is not available on HIP-3 markets yet. Use Market for this strategy.')
    for (const leg of details.plan.legs) if (leg.actualNotional < TWAP_MIN_NOTIONAL) throw new Error(`${leg.coin}: a TWAP leg needs at least $${TWAP_MIN_NOTIONAL}. Raise the exposure or use Market.`)
    details.plan = { ...details.plan, execution: { kind: 'twap', minutes: execution.minutes, randomize: execution.randomize } }
  }
  const stored = sealPlan({ id: details.plan.id, kind: 'open', network: message.network, account: current.account, strategyId: strategy.id, strategyName: tradeStrategy.name, strategyVersion: strategy.version, ...details, builderFee })
  await putRecord('plans', stored)
  return stored
}
async function prepareComplete(message: { network: Network; sourceOperationId: string; slippage: number }) {
  if (busy) throw new Error('Another trading action is in progress')
  if (!Number.isFinite(message.slippage) || message.slippage < 0 || message.slippage > 0.03) throw new Error('Slippage must be 0–3%')
  const current = await sessionFor(message.network)
  await assertNoUnresolved(message.network, current.account)
  const opening = await getRecord<OperationRecord>('operations', message.sourceOperationId)
  const original = await getRecord<StoredPlan>('plans', message.sourceOperationId)
  if (!opening || opening.kind !== 'open' || opening.state !== 'partial' || opening.account.toLowerCase() !== current.account.toLowerCase() || opening.network !== message.network || !original) throw new Error('Reconcile the partial opening first')
  const operations = await getAllRecords<OperationRecord>('operations')
  if (operations.some(o => o.sourceOperationId === opening.id && (o.kind === 'close' || ['submitting','reconciling','unknown'].includes(o.state)))) throw new Error('Completion blocked by a close or unresolved operation')
  const remaining = original.plan.legs.map(target => {
    const filled = operations.filter(o => o.id === opening.id || (o.kind === 'complete' && o.sourceOperationId === opening.id)).reduce((sum, o) => sum + (o.legs.find(l => l.coin === target.coin)?.filled ?? 0), 0)
    return { coin: target.coin, side: target.side, size: Math.max(0, Number(target.size) - filled) }
  }).filter(l => l.size > 1e-9)
  if (!remaining.length) throw new Error('No missing quantity remains')
  const [markets, snapshot, books, assets, fees] = await Promise.all([
    loadAllPerpMarkets(message.network), loadAccountSnapshot(message.network, current.account, original.plan.legs.map(l => l.coin)), Promise.all(remaining.map(l => loadBook(message.network, l.coin))), Promise.all(remaining.map(l => loadActiveAssetData(message.network, current.account, l.coin))), info<{userCrossRate?:string}>(message.network,{type:'userFees',user:current.account}).catch(() => null),
  ])
  const marketMap = new Map(markets.map(m => [m.name, m]))
  for (const target of original.plan.legs) {
    const acquired = attributedQuantity(operations, opening.id, target.coin)
    const actual = Number(snapshot.state.assetPositions?.find(p => p.position?.coin === target.coin)?.position?.szi ?? 0)
    if (Math.abs(actual - target.side * acquired) > Math.max(acquired * 0.001, 1e-8)) throw new Error(`${target.coin}: position changed outside extension`)
    if (snapshot.orders.some(o => o.coin === target.coin && Number(o.sz) > 0)) throw new Error(`${target.coin}: open order conflicts with completion`)
  }
  let estimateMargin = 0
  const leverage: Record<string,number> = {}
  const builderFee = await builderReady(message.network)
  if (builderFee) await ensureBuilderFeeApproval(current)
  const createdAt = Date.now()
  const legs: PlanLeg[] = remaining.map((row, i) => {
    const market = marketMap.get(row.coin)
    if (!market) throw new Error(`${row.coin}: market unavailable`)
    const reference = referenceFromBook(books[i], row.side)
    const size = wireSizeFloor(row.size, market.szDecimals)
    const notional = Number(size) * reference
    if (notional < 10) throw new Error(`${row.coin}: remaining leg below $10 minimum`)
    const lev = Number(assets[i].leverage?.value)
    if (!(lev >= 1)) throw new Error(`${row.coin}: leverage setting unavailable`)
    if (Number(assets[i].availableToTrade?.[row.side === 1 ? 0 : 1]) < Number(size)) throw new Error(`${row.coin}: account trade capacity insufficient`)
    estimateMargin += notional / lev
    leverage[row.coin] = lev
    return { coin: row.coin, assetId: market.assetId, side: row.side, weight: 0, targetNotional: row.size * reference, size, limitPrice: wirePrice(reference * (1 + row.side * message.slippage), market.szDecimals, row.side), actualNotional: notional, difference: (row.size - Number(size)) * reference, cloid: `0x${crypto.randomUUID().replaceAll('-', '')}` }
  })
  const withdrawable = Number(snapshot.state.withdrawable)
  if (!Number.isFinite(withdrawable) || estimateMargin * 1.05 > withdrawable) throw new Error('Estimated margin exceeds available collateral')
  const gross = legs.reduce((sum,l) => sum + l.actualNotional, 0)
  const plan: Plan = {id:crypto.randomUUID(),strategyId:opening.strategyId,strategyVersion:original.strategyVersion,createdAt,expiresAt:createdAt+PLAN_TTL_MS,exposure:gross,gross,net:legs.reduce((sum,l)=>sum+l.side*l.actualNotional,0),slippage:message.slippage,legs}
  const rate = Number(fees?.userCrossRate)
  const stored = sealPlan({id:plan.id,kind:'complete',network:message.network,account:current.account,strategyId:opening.strategyId,strategyName:opening.strategyName ?? opening.strategyId,strategyVersion:original.strategyVersion,plan,estimateMargin,estimatedFee:Number.isFinite(rate)&&rate>=0?gross*rate:null,withdrawable,leverage,sourceOperationId:opening.id,builderFee})
  await putRecord('plans', stored)
  return stored
}
async function prepareClose(message: { network: Network; sourceOperationId: string; slippage: number }) {
  if (busy) throw new Error('Another trading action is in progress')
  if (!Number.isFinite(message.slippage) || message.slippage < 0 || message.slippage > 0.03) throw new Error('Slippage must be 0–3%')
  const current = await sessionFor(message.network)
  await assertNoUnresolved(message.network, current.account)
  const opening = await getRecord<OperationRecord>('operations', message.sourceOperationId)
  const original = await getRecord<StoredPlan>('plans', message.sourceOperationId)
  if (!opening || !original || opening.kind !== 'open' || opening.account.toLowerCase() !== current.account.toLowerCase() || opening.network !== message.network) throw new Error('Open basket not found for this account')
  if (!['filled', 'partial'].includes(opening.state)) throw new Error('Reconcile the opening operation first')
  const operations = await getAllRecords<OperationRecord>('operations')
  if (operations.some(o => o.sourceOperationId === opening.id && ['submitting', 'reconciling', 'unknown'].includes(o.state))) throw new Error('A prior close has an unresolved result')
  const remaining = opening.legs.map(l => ({ coin: l.coin, side: (l.side * -1) as Side, size: attributedQuantity(operations, opening.id, l.coin) })).filter(l => l.size > 1e-9)
  if (!remaining.length) throw new Error('No attributed quantity remains')
  const [markets, snapshot, books] = await Promise.all([loadAllPerpMarkets(message.network), loadAccountSnapshot(message.network, current.account, remaining.map(l => l.coin)), Promise.all(remaining.map(l => loadBook(message.network, l.coin)))])
  const marketMap = new Map(markets.map(m => [m.name, m]))
  for (const row of remaining) {
    const actual = Number(snapshot.state.assetPositions?.find(p => p.position?.coin === row.coin)?.position?.szi ?? 0)
    if (Math.abs(actual - (-row.side * row.size)) > Math.max(row.size * 0.001, 1e-8)) throw new Error(`${row.coin}: position changed outside extension`)
    if (snapshot.orders.some(o => o.coin === row.coin && Number(o.sz) > 0)) throw new Error(`${row.coin}: open order conflicts with close`)
  }
  const builderFee = await builderReady(message.network)
  if (builderFee) await ensureBuilderFeeApproval(current)
  const createdAt = Date.now()
  const legs: PlanLeg[] = remaining.map((row, i) => {
    const market = marketMap.get(row.coin)
    if (!market) throw new Error(`${row.coin}: market unavailable`)
    const reference = referenceFromBook(books[i], row.side)
    const limitPrice = wirePrice(reference * (1 + row.side * message.slippage), market.szDecimals, row.side)
    const size = wireSizeFloor(row.size, market.szDecimals)
    if (!(Number(size) > 0)) throw new Error(`${row.coin}: attributed size below market precision`)
    return { coin: row.coin, assetId: market.assetId, side: row.side, weight: 0, targetNotional: row.size * reference, size, limitPrice, actualNotional: row.size * reference, difference: 0, cloid: `0x${crypto.randomUUID().replaceAll('-', '')}` }
  })
  const plan: Plan = { id: crypto.randomUUID(), strategyId: opening.strategyId, strategyVersion: original.strategyVersion, createdAt, expiresAt: createdAt + PLAN_TTL_MS, exposure: legs.reduce((sum, l) => sum + l.actualNotional, 0), gross: legs.reduce((sum, l) => sum + l.actualNotional, 0), net: legs.reduce((sum, l) => sum + l.side * l.actualNotional, 0), slippage: message.slippage, legs }
  const stored = sealPlan({ id: plan.id, kind: 'close', network: message.network, account: current.account, strategyId: opening.strategyId, strategyName: opening.strategyName ?? opening.strategyId, strategyVersion: original.strategyVersion, plan, estimateMargin: 0, estimatedFee: null, withdrawable: Number(snapshot.state.withdrawable), leverage: {}, sourceOperationId: opening.id, builderFee })
  await putRecord('plans', stored)
  return stored
}
async function reconcileTwap(op: OperationRecord): Promise<OperationRecord> {
  let rows: unknown = null
  try { rows = await info<unknown>(op.network, { type: 'userTwapSliceFills', user: op.account }) } catch { rows = null }
  const complete = sliceFillsComplete(rows, op.createdAt)
  const next = reconcileTwapRecord(op, complete ? rows as TwapSliceFill[] : Array.isArray(rows) ? rows as TwapSliceFill[] : [], complete, Date.now())
  if (!complete && next.state === 'unknown') next.error = [op.error, 'TWAP slice fill history unavailable or truncated; result remains unknown'].filter(Boolean).join('; ')
  await putRecord('operations', next)
  return next
}
async function reconcileOne(op: OperationRecord): Promise<OperationRecord> {
  if (op.execution?.kind === 'twap') return reconcileTwap(op)
  const lookups: OrderLookup[] = await Promise.all(op.legs.map(async leg => {
    try {
      const result = await info<{ status?: string; order?: { status?: string; order?: { oid?: number } } }>(op.network, { type: 'orderStatus', user: op.account, oid: leg.cloid })
      const status = result?.status === 'order' ? result.order?.status ?? 'unknown' : result?.status ?? 'unknown'
      return { cloid: leg.cloid, oid: result?.order?.order?.oid ?? leg.oid, status: status === 'unknownOid' && leg.status === 'rejected' ? 'rejected' : status }
    } catch { return { cloid: leg.cloid, oid: leg.oid, status: leg.status } }
  }))
  let fills: Fill[] = []
  let fillsComplete = false
  try {
    fills = await info<Fill[]>(op.network, { type: 'userFillsByTime', user: op.account, startTime: op.createdAt - 60_000, endTime: Date.now(), aggregateByTime: false })
    if (!Array.isArray(fills) || fills.length >= 2000) throw new Error('Fill history incomplete')
    fillsComplete = true
  } catch { fills = [] }
  const next = reconcileRecord(op, lookups, fills, fillsComplete)
  if (!fillsComplete) next.error = [next.error, 'Fill history unavailable; result remains unknown'].filter(Boolean).join('; ')
  await putRecord('operations', next)
  return next
}
async function fundingSummary(openId: string): Promise<OperationRecord> {
  const opening = await getRecord<OperationRecord>('operations', openId)
  if (!opening || opening.kind !== 'open') throw new Error('Opening operation not found')
  const operations = await getAllRecords<OperationRecord>('operations')
  const closes = operations.filter(o => o.kind === 'close' && o.sourceOperationId === openId)
  const endTime = Date.now()
  let startTime = opening.createdAt
  const eventMap = new Map<string, FundingEvent>()
  let complete = false
  for (let page = 0; page < 20; page++) {
    const rows = await info<(FundingEvent & {hash?:string})[]>(opening.network, {type:'userFunding',user:opening.account,startTime,endTime})
    if (!Array.isArray(rows)) break
    for (const row of rows) if (row && Number.isFinite(row.time) && row.delta?.coin) eventMap.set(`${row.time}:${row.hash ?? ''}:${row.delta.coin}`, row)
    if (rows.length < 500) { complete = true; break }
    const last = Math.max(...rows.map(x => x.time))
    if (!(last > startTime)) break
    startTime = last
  }
  const completions = operations.filter(o => o.kind === 'complete' && o.sourceOperationId === openId)
  const summary = complete ? allocateFunding(opening, closes, [...eventMap.values()], completions) : {value:null,status:'unavailable' as const}
  const next: OperationRecord = {...opening,funding:{...summary,at:Date.now()}}
  await putRecord('operations', next)
  return next
}
async function keepPartial(id: string): Promise<OperationRecord> {
  const opening = await getRecord<OperationRecord>('operations', id)
  if (!opening || opening.kind !== 'open' || opening.state !== 'partial') throw new Error('Reconcile the partial opening first')
  const operations = await getAllRecords<OperationRecord>('operations')
  if (operations.some(o => o.sourceOperationId === id && ['submitting','reconciling','unknown'].includes(o.state))) throw new Error('A follow-up operation is unresolved')
  const snapshot = await loadAccountSnapshot(opening.network, opening.account, opening.legs.map(l => l.coin))
  for (const leg of opening.legs) {
    const expected = leg.side * attributedQuantity(operations, id, leg.coin)
    const actual = Number(snapshot.state.assetPositions?.find(p => p.position?.coin === leg.coin)?.position?.szi ?? 0)
    if (Math.abs(actual - expected) > Math.max(Math.abs(expected) * 0.001, 1e-8)) throw new Error(`${leg.coin}: position changed outside extension`)
  }
  const next: OperationRecord = { ...opening, resolution: 'keep' }
  await putRecord('operations', next)
  return next
}
async function sendSigned(current: Session, network: Network, action: unknown): Promise<unknown> {
  const txNonce = nonce(), expiresAfter = txNonce + 30_000
  const signature = await signL1Action(current.agent, action, txNonce, network === 'mainnet', expiresAfter)
  return exchange(network, action, signature, txNonce, expiresAfter)
}
/** Cancels every leg this record knows is running. Returns leg coins that could not be confirmed canceled. */
async function cancelRunningLegs(current: Session, record: OperationRecord): Promise<string[]> {
  const failed: string[] = []
  const markets = await loadAllPerpMarkets(record.network).catch(() => [])
  const assets = new Map(markets.map(m => [m.name, m.assetId]))
  for (const leg of record.legs) {
    if (leg.status !== 'running' || leg.twapId === undefined) continue
    const assetId = assets.get(leg.coin)
    if (assetId === undefined) { failed.push(leg.coin); continue }
    try {
      const result = parseTwapCancel(await sendSigned(current, record.network, twapCancelAction(assetId, leg.twapId)))
      if (result.kind === 'canceled') leg.status = 'canceled'
      else if (result.kind === 'ended') leg.status = 'finished'
      else { failed.push(leg.coin); record.error = [record.error, `${leg.coin}: cancel ${result.kind === 'rejected' ? result.error : 'result unknown'}`].filter(Boolean).join('; ') }
    } catch (e) { failed.push(leg.coin); record.error = [record.error, `${leg.coin}: cancel failed: ${(e as Error).message}`].filter(Boolean).join('; ') }
    await putRecord('operations', record)
  }
  if (record.execution) record.execution.canceledAt = Date.now()
  return failed
}
/**
 * Hyperliquid accepts one TWAP per action, so legs are placed one after another.
 * If a leg is rejected or its result is unknown, the legs already running are canceled
 * so the basket does not keep building one side alone.
 */
async function submitTwap(current: Session, record: OperationRecord, stored: StoredPlan, spec: TwapSpec): Promise<OperationRecord> {
  const startedAt = Date.now()
  record.execution = { kind: 'twap', minutes: spec.minutes, randomize: spec.randomize, startedAt, endsAt: startedAt + spec.minutes * 60_000 }
  record.legs.forEach(leg => { leg.status = 'not submitted' })
  record.state = 'submitting'
  await putRecord('operations', record)
  let stopped = false
  for (let i = 0; i < stored.plan.legs.length; i++) {
    const planLeg = stored.plan.legs[i], leg = record.legs[i]
    const action = twapOrderAction(planLeg, spec, false)
    const txNonce = nonce(), expiresAfter = txNonce + 30_000
    let signature: Signature | null = null
    try { signature = await signL1Action(current.agent, action, txNonce, record.network === 'mainnet', expiresAfter) }
    catch (e) { leg.status = 'not submitted'; record.error = [record.error, `${leg.coin}: signing failed before submission: ${(e as Error).message}`].filter(Boolean).join('; '); stopped = true }
    if (signature) {
      // Persist the in-flight state first: if the worker dies mid-request, reconciliation
      // treats this leg as possibly live and looks for its slice fills.
      leg.status = 'unknown'
      await putRecord('operations', record)
      let raw: unknown
      try { raw = await exchange(record.network, action, signature, txNonce, expiresAfter) }
      catch (e) { leg.status = 'unknown'; record.error = [record.error, `${leg.coin}: ${(e as Error).message}`].filter(Boolean).join('; '); stopped = true }
      if (!stopped) {
        const result = parseTwapPlace(raw)
        if (result.kind === 'running') { leg.twapId = result.twapId; leg.status = 'running' }
        else { leg.status = result.kind === 'rejected' ? 'rejected' : 'unknown'; record.error = [record.error, `${leg.coin}: ${result.kind === 'rejected' ? result.error : result.detail}`].filter(Boolean).join('; '); stopped = true }
      }
    }
    await putRecord('operations', record)
    if (stopped) break
  }
  if (stopped && record.legs.some(l => l.status === 'running')) {
    const failed = await cancelRunningLegs(current, record)
    record.error = [record.error, failed.length ? `Could not confirm cancel for ${failed.join(', ')}. Cancel it in Hyperliquid's TWAP tab.` : 'Legs already running were canceled.'].join(' ')
  }
  record.state = 'reconciling'
  await putRecord('operations', record)
  return await reconcileOne(record)
}
async function cancelTwap(id: string): Promise<OperationRecord> {
  if (busy) throw new Error('Another trading action is in progress')
  busy = true
  try {
    const op = await getRecord<OperationRecord>('operations', id)
    if (!op || op.execution?.kind !== 'twap') throw new Error('TWAP operation not found')
    assertExecutionNetwork(op.network)
    const current = await sessionFor(op.network)
    if (current.account.toLowerCase() !== op.account.toLowerCase()) throw new Error('This TWAP belongs to another account')
    const record: OperationRecord = { ...op, legs: op.legs.map(l => ({ ...l })), execution: { ...op.execution } }
    if (!record.legs.some(l => l.status === 'running')) throw new Error('No leg is running')
    const failed = await cancelRunningLegs(current, record)
    if (failed.length) record.error = [record.error, `Cancel unconfirmed for ${failed.join(', ')}`].filter(Boolean).join('; ')
    await putRecord('operations', record)
    return await reconcileOne(record)
  } finally { busy = false }
}
/**
 * Sets each leg's planned leverage and margin mode (cross, or isolated where the asset requires it), then reads it back. Runs after every other
 * check and before any order: a refused or unconfirmed update stops the plan with nothing sent.
 * Leverage is an account setting per asset, so legs already updated keep their new value.
 */
async function applyLeverage(current: Session, stored: StoredPlan): Promise<void> {
  const target = stored.plan.leverage!
  for (let i = 0; i < stored.plan.legs.length; i++) {
    const leg = stored.plan.legs[i], wanted = target.legs[i]
    if (!wanted || wanted.coin !== leg.coin) throw new Error(`${leg.coin}: leverage plan does not match the orders`)
    const before = await loadActiveAssetData(stored.network, current.account, leg.coin)
    if (!needsLeverageUpdate(before.leverage, wanted.leverage, wanted.cross)) continue
    let ack
    try { ack = parseExchangeAck(await sendSigned(current, stored.network, updateLeverageAction(leg.assetId, wanted.leverage, wanted.cross))) }
    catch (e) { throw new Error(`${leg.coin}: leverage update failed (${(e as Error).message}). No order was sent.`) }
    if (!ack.ok) throw new Error(`${leg.coin}: leverage update refused (${ack.error}). No order was sent.`)
    const after = await loadActiveAssetData(stored.network, current.account, leg.coin)
    if (needsLeverageUpdate(after.leverage, wanted.leverage, wanted.cross)) throw new Error(`${leg.coin}: leverage still reads ${after.leverage?.value ?? '?'}x ${after.leverage?.type ?? ''}. No order was sent.`)
  }
}
async function confirmPlan(id: string) {
  if (busy) throw new Error('Another operation is in progress')
  busy = true
  try {
    const stored = await getRecord<StoredPlan>('plans', id)
    if (!stored) throw new Error('Plan not found')
    assertExecutionNetwork(stored.network)
    if (stored.fingerprint !== planFingerprint(stored)) throw new Error('Stored plan changed. Review again.')
    if (Date.now() > stored.plan.expiresAt) throw new Error('Plan expired. Review again.')
    const current = await sessionFor(stored.network)
    if (current.account.toLowerCase() !== stored.account.toLowerCase()) throw new Error('Account changed')
    await assertNoUnresolved(stored.network, current.account)
    const existing = await getRecord<OperationRecord>('operations', id)
    if (existing) throw new Error('This plan was already submitted. Reconcile its result.')
    if (stored.kind === 'open') {
      const strategy = await getRecord<Strategy>('strategies', stored.strategyId)
      if (!strategy || strategy.version !== stored.strategyVersion) throw new Error('Strategy definition changed')
      const snapshot = await loadAccountSnapshot(stored.network, current.account, stored.plan.legs.map(l => l.coin))
      const conflicts = parseAccountConflicts(stored.plan.legs.map(l => l.coin), snapshot.state, snapshot.orders)
      if (conflicts.length) throw new Error(conflicts.join('; '))
      await assertNoStrategyConflict(stored.network, current.account, stored.plan.legs.map(l => l.coin))
      const capacity = await Promise.all(stored.plan.legs.map(l => loadActiveAssetData(stored.network, current.account, l.coin)))
      for (let i = 0; i < capacity.length; i++) {
        const leg = stored.plan.legs[i], now = Number(capacity[i].leverage?.value), next = stored.plan.leverage?.legs[i].leverage ?? now
        if (capacityAtLeverage(Number(capacity[i].availableToTrade?.[leg.side === 1 ? 0 : 1]), now, next) < Number(leg.size)) throw new Error(`${leg.coin}: trade capacity changed`)
      }
      if (Number(snapshot.state.withdrawable) < stored.estimateMargin * 1.05) throw new Error('Available collateral changed')
    } else if (stored.kind === 'complete') {
      const opening = await getRecord<OperationRecord>('operations', stored.sourceOperationId!)
      const original = await getRecord<StoredPlan>('plans', stored.sourceOperationId!)
      if (!opening || opening.state !== 'partial' || !original) throw new Error('Partial opening changed; review again')
      const operations = await getAllRecords<OperationRecord>('operations')
      if (operations.some(o => o.sourceOperationId === opening.id && (o.kind === 'close' || ['submitting','reconciling','unknown'].includes(o.state)))) throw new Error('Completion blocked by a close or unresolved operation')
      const snapshot = await loadAccountSnapshot(stored.network, current.account, stored.plan.legs.map(l => l.coin))
      for (const target of original.plan.legs) {
        const acquired = attributedQuantity(operations, opening.id, target.coin)
        const actual = Number(snapshot.state.assetPositions?.find(p => p.position?.coin === target.coin)?.position?.szi ?? 0)
        if (Math.abs(actual - target.side * acquired) > Math.max(acquired * 0.001, 1e-8)) throw new Error(`${target.coin}: position changed outside extension`)
        if (snapshot.orders.some(o => o.coin === target.coin && Number(o.sz) > 0)) throw new Error(`${target.coin}: open order conflicts with completion`)
        const leg = stored.plan.legs.find(l => l.coin === target.coin)
        if (leg && (Number(leg.size) > Number(target.size) - acquired + 1e-8 || leg.side !== target.side)) throw new Error(`${target.coin}: completion size changed`)
      }
      const capacity = await Promise.all(stored.plan.legs.map(l => loadActiveAssetData(stored.network, current.account, l.coin)))
      for (let i = 0; i < capacity.length; i++) if (Number(capacity[i].availableToTrade?.[stored.plan.legs[i].side === 1 ? 0 : 1]) < Number(stored.plan.legs[i].size)) throw new Error(`${stored.plan.legs[i].coin}: trade capacity changed`)
      if (Number(snapshot.state.withdrawable) < stored.estimateMargin * 1.05) throw new Error('Available collateral changed')
    } else {
      const opening = await getRecord<OperationRecord>('operations', stored.sourceOperationId!)
      if (!opening) throw new Error('Opening record missing')
      const operations = await getAllRecords<OperationRecord>('operations')
      if (operations.some(o => o.sourceOperationId === opening.id && ['submitting','reconciling','unknown'].includes(o.state))) throw new Error('A prior close has an unresolved result')
      const snapshot = await loadAccountSnapshot(stored.network, current.account, stored.plan.legs.map(l => l.coin))
      for (const leg of stored.plan.legs) {
        const actual = Number(snapshot.state.assetPositions?.find(p => p.position?.coin === leg.coin)?.position?.szi ?? 0)
        const remaining = attributedQuantity(operations, opening.id, leg.coin)
        if (Math.abs(actual - (-leg.side * remaining)) > Math.max(remaining * 0.001, 1e-8) || Math.abs(remaining - Number(leg.size)) > 1e-8) throw new Error(`${leg.coin}: attributed position changed`)
        if (snapshot.orders.some(o => o.coin === leg.coin && Number(o.sz) > 0)) throw new Error(`${leg.coin}: open order conflicts with close`)
      }
    }
    const twap = stored.plan.execution?.kind === 'twap' ? validateTwap(stored.plan.execution.minutes, stored.plan.execution.randomize) : null
    if (twap && stored.kind !== 'open') throw new Error('TWAP execution is only available for openings')
    if (!twap && stored.builderFee && !(await readBuilderApproval(stored.network, current.account))) throw new Error('Builder fee approval changed. Review again to authorize it before trading.')
    const markets = await loadAllPerpMarkets(stored.network)
    const marketMap = new Map(markets.map(m => [m.name, m]))
    const books = await Promise.all(stored.plan.legs.map(l => loadBook(stored.network, l.coin)))
    for (let i = 0; i < stored.plan.legs.length; i++) {
      const leg = stored.plan.legs[i], market = marketMap.get(leg.coin)
      if (!market || market.assetId !== leg.assetId || !(Number(leg.size) > 0) || !/^0x[0-9a-f]{32}$/i.test(leg.cloid)) throw new Error(`${leg.coin}: plan validation failed`)
      if (twap) continue
      const best = referenceFromBook(books[i], leg.side)
      if (leg.side === 1 ? best > Number(leg.limitPrice) : best < Number(leg.limitPrice)) throw new Error(`${leg.coin}: price moved beyond IOC limit; review again`)
    }
    if (Date.now() > stored.plan.expiresAt) throw new Error('Plan expired during validation. Review again.')
    if (stored.kind === 'open' && stored.plan.leverage) await applyLeverage(current, stored)
    const record: OperationRecord = { id, kind: stored.kind, account: current.account, network: stored.network, state: 'authorized', createdAt: Date.now(), strategyId: stored.strategyId, strategyName: stored.strategyName, strategyVersion: stored.strategyVersion, sourceOperationId: stored.sourceOperationId, exposure: stored.plan.gross, legs: stored.plan.legs.map(l => ({ coin: l.coin, side: l.side, size: l.size, cloid: l.cloid, status: 'unknown', fills: [] })) }
    await putRecord('operations', record)
    if (twap) return await submitTwap(current, record, stored, twap)
    const action = buildIocAction(stored.plan.legs, stored.kind, !!stored.builderFee)
    const txNonce = nonce(), expiresAfter = txNonce + 30_000
    let signature: Signature
    try { signature = await signL1Action(current.agent, action, txNonce, stored.network === 'mainnet', expiresAfter) }
    catch (error) {
      record.state = 'failed'
      record.error = `Signing failed before submission: ${(error as Error).message}`
      record.legs.forEach(leg => { leg.status = 'not submitted' })
      await putRecord('operations', record)
      return record
    }
    record.state = 'submitting'
    await putRecord('operations', record)
    let raw: { status?: string; response?: { data?: { statuses?: unknown[] } } | string }
    try { raw = await exchange(stored.network, action, signature, txNonce, expiresAfter) as typeof raw }
    catch (e) { record.state = 'unknown'; record.error = (e as Error).message; await putRecord('operations', record); return record }
    if (raw?.status === 'err') {
      record.state = 'failed'; record.error = String(raw.response)
      record.legs.forEach(l => l.status = 'rejected')
      await putRecord('operations', record)
      return record
    }
    const statuses = typeof raw.response === 'object' ? raw.response?.data?.statuses : undefined
    if (Array.isArray(statuses)) statuses.forEach((s, i) => {
      const leg = record.legs[i]
      if (!leg) return
      const row = s as { error?: string; filled?: { oid?: number }; resting?: { oid?: number } }
      leg.oid = row?.filled?.oid ?? row?.resting?.oid
      leg.status = row?.error ? 'rejected' : row?.filled ? 'filled' : row?.resting ? 'open' : 'unknown'
      if (row?.error) record.error = [record.error, `${leg.coin}: ${row.error}`].filter(Boolean).join('; ')
    })
    record.state = 'reconciling'
    await putRecord('operations', record)
    return await reconcileOne(record)
  } finally { busy = false }
}

// The original E19 mark uses the same accent orange in both theme paths.
const TOOLBAR_ICONS = {
  light: { 16: 'icons/icon-light-16.png', 32: 'icons/icon-light-32.png', 48: 'icons/icon-light-48.png' },
  dark: { 16: 'icons/icon-dark-16.png', 32: 'icons/icon-dark-32.png', 48: 'icons/icon-dark-48.png' },
}
function applyToolbarIcon(dark: boolean) { return chrome.action.setIcon({ path: dark ? TOOLBAR_ICONS.dark : TOOLBAR_ICONS.light }).catch(() => {}) }
chrome.storage.local.get('toolbarDark').then(saved => { if (typeof saved.toolbarDark === 'boolean') void applyToolbarIcon(saved.toolbarDark) }).catch(() => {})
function hyperliquidPage(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && sender.frameId === 0 && !!sender.tab?.url?.startsWith('https://app.hyperliquid.xyz/')
}
chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  const m = message as { type?: unknown; dark?: unknown } | null
  if (m?.type !== 'COLOR_SCHEME' || typeof m.dark !== 'boolean' || !hyperliquidPage(sender)) return false
  void chrome.storage.local.set({ toolbarDark: m.dark })
  void applyToolbarIcon(m.dark)
  return false
})

// Chrome only injects manifest content scripts on the next page load. After an install or update, bring the
// already open Hyperliquid tabs online at once so chart clicks work without a reload. The page-world chart hook
// from before keeps running, since it uses no extension APIs.
chrome.runtime.onInstalled.addListener(() => {
  void chrome.tabs.query({ url: 'https://app.hyperliquid.xyz/*' }).then(tabs => Promise.all(tabs.map(tab => tab.id === undefined ? null
    : chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => null)))).catch(() => {})
})

chrome.action.onClicked.addListener(tab => { if (tab.id && tab.url?.startsWith('https://app.hyperliquid.xyz/')) chrome.sidePanel.open({ tabId: tab.id }).catch(() => {}) })
chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  if (!panelSender(sender)) return false
  const m = message as Record<string, unknown>
  ;(async () => {
    switch (m?.type) {
      case 'KEEP_ALIVE': return sessionStatus()
      case 'ENABLE_TRADING': return { ok: true, ...await enableTrading(EXECUTION_NETWORK) }
      case 'REVOKE_TRADING': return { ok: true, ...await revokeTrading(EXECUTION_NETWORK) }
      case 'PREPARE_OPEN': return { ok: true, plan: await prepareOpen({ ...m, network: EXECUTION_NETWORK } as unknown as Parameters<typeof prepareOpen>[0]) }
      case 'PREPARE_COMPLETE': return { ok: true, plan: await prepareComplete({ ...m, network: EXECUTION_NETWORK } as unknown as Parameters<typeof prepareComplete>[0]) }
      case 'PREPARE_CLOSE': return { ok: true, plan: await prepareClose({ ...m, network: EXECUTION_NETWORK } as unknown as Parameters<typeof prepareClose>[0]) }
      case 'CONFIRM_PLAN': return { ok: true, operation: await confirmPlan(String(m.id)) }
      case 'CANCEL_TWAP': return { ok: true, operation: await cancelTwap(String(m.id)) }
      case 'RECONCILE': {
        if (busy) throw new Error('Another trading action is in progress')
        const op = await getRecord<OperationRecord>('operations', String(m.id))
        if (!op) throw new Error('Operation not found')
        return { ok: true, operation: await reconcileOne(op) }
      }
      case 'FUNDING_SUMMARY': { if (busy) throw new Error('Another trading action is in progress'); return { ok: true, operation: await fundingSummary(String(m.id)) } }
      case 'KEEP_PARTIAL': { if (busy) throw new Error('Another trading action is in progress'); return { ok: true, operation: await keepPartial(String(m.id)) } }
      case 'LIST_OPERATIONS': return { ok: true, operations: await getAllRecords<OperationRecord>('operations') }
      default: throw new Error('Unsupported command')
    }
  })().then(respond).catch(error => respond({ ok: false, error: (error as Error).message || 'Operation failed' }))
  return true
})
