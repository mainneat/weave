import * as Dialog from '@radix-ui/react-dialog'
import type { Strategy } from '../core/engine'
import { TWAP_MIN_NOTIONAL, formatDuration } from '../core/twap'
import { proportionalLeverage } from '../core/leverage'
import { Button, PrimaryButton } from './components/Button'
import { AssetLabel } from './components/AssetIcon'
import { Close } from './components/Icons'
import { InputRow } from './components/Row'
import { Segmented, SegmentedRow } from './components/Segmented'
import { SliderRow } from './components/SliderRow'
import { PlanReview, type ReviewedPlan } from './ReviewDialog'
import { fixed } from './format'
import { isDirectionalPair } from '../core/pairDirection'
import { isDirectionalBasket } from '../core/basketDirection'

export type TradeMode = 'market' | 'twap'
/** Slider range for the panel. The worker accepts up to Hyperliquid's 7-day limit when typed. */
export const TWAP_SLIDER_MAX = 1440

interface Props {
  strategy: Strategy | null
  account: string
  busy: boolean
  error: string
  review: ReviewedPlan | null
  mode: TradeMode
  exposure: number
  slippage: number
  minutes: number
  randomize: boolean
  /** Selected leverage, already capped at maxLeverage. */
  leverage: number
  /** Largest max leverage across the strategy's markets; null while market data loads. */
  maxLeverage: number | null
  /** Each leg's own max; every leg runs at the same share of it. */
  legMaxLeverage: Record<string, number>
  /** HIP-3 assets whose deployer made them isolated-only. */
  legIsolated: Record<string, boolean>
  onLeverage: (value: number) => void
  onMode: (mode: TradeMode) => void
  onExposure: (value: number) => void
  onSlippage: (value: number) => void
  onMinutes: (value: number) => void
  onRandomize: (value: boolean) => void
  onSwapSides: () => void
  onBasketSide: (side: 1 | -1) => void
  onEnable: () => void
  onReview: () => void
  onBack: () => void
  onConfirm: () => void
  onClose: () => void
}

/** Teal at 1x, amber halfway, red at the market cap (the canvas tick-meter ramp). */
export function leverageColor(leverage: number, max: number): string {
  const t = max > 1 ? Math.min(1, Math.max(0, (leverage - 1) / (max - 1))) : 0
  const stops = [[80, 210, 193], [240, 184, 96], [237, 112, 136]]
  const i = t < 0.5 ? 0 : 1, u = t < 0.5 ? t * 2 : (t - 0.5) * 2
  return `rgb(${[0, 1, 2].map(k => Math.round(stops[i][k] + (stops[i + 1][k] - stops[i][k]) * u)).join(',')})`
}

/** A leg's whole-number leverage: the same share of its own max as the target is of the highest max. */
function LegLeverage({ leverage, max, ceiling, isolated }: { leverage: number; max: number | undefined; ceiling: number | null; isolated: boolean }) {
  if (!max || !ceiling) return <span className="trade-leg-lev">–</span>
  return <span className="trade-leg-lev">{proportionalLeverage(leverage, max, ceiling)}x<span className="trade-leg-cap"> / {max}{isolated ? ' iso' : ''}</span></span>
}

/** Trade popup: choose Market or TWAP, size it, then confirm the exact plan from the worker. */
export function TradeDialog(props: Props) {
  const { strategy, account, busy, error, review, mode, exposure, slippage, minutes, randomize, leverage, maxLeverage, legMaxLeverage, legIsolated } = props
  const expired = !!review && Date.now() > review.plan.expiresAt
  // The slider moves the highest-max leg; every leg runs at this share of its own max.
  const share = maxLeverage ? Math.round(leverage / maxLeverage * 100) : 0
  const smallest = strategy ? Math.min(...strategy.legs.map(l => l.weight)) * exposure : 0
  const twapTooSmall = mode === 'twap' && smallest < TWAP_MIN_NOTIONAL
  // Hyperliquid does not document TWAP on HIP-3 markets, so a strategy with a HIP-3 leg trades at market only.
  const twapOnHip3 = mode === 'twap' && !!strategy?.legs.some(leg => leg.coin.includes(':'))
  const sizeOk = Number.isFinite(exposure) && exposure > 0

  return <Dialog.Root open={!!strategy} onOpenChange={open => { if (!open && !busy) props.onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay"/>
      {strategy && <Dialog.Content className="dialog" aria-describedby={undefined}
        onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}>
        <div className="sheet-head">
          <div>{review && <p className="dialog-eyebrow mono">Exact plan · expires {new Date(review.plan.expiresAt).toLocaleTimeString()}</p>}
          <Dialog.Title className="dialog-title">{strategy.name}</Dialog.Title></div>
          <Dialog.Close className="icon-key" aria-label="Close" disabled={busy}><Close/></Dialog.Close>
        </div>

        {review ? <PlanReview review={review}/> : <>
          <Segmented label="Execution" className="mode-switch" value={mode} onChange={props.onMode}
            options={[{ value: 'market', label: 'Market' }, { value: 'twap', label: 'TWAP' }]}/>
          <div className="sheet-panel">
            <InputRow label="Gross exposure" unit="USDC" type="number" inputMode="decimal" min={10} value={exposure} onChange={e => props.onExposure(Number(e.target.value))}/>
            <SliderRow label="Leverage" min={1} max={maxLeverage ?? 1} step={1} precision={0} value={leverage} onChange={v => props.onLeverage(Math.round(v))}
              display={`${share}%`} valueText={`${share} percent of each market's max leverage`} disabled={!maxLeverage}
              color={leverageColor(leverage, maxLeverage ?? 1)}/>
            {mode === 'market'
              ? <SliderRow label="Max slippage per leg" min={0} max={3} step={0.1} precision={2} value={slippage} onChange={props.onSlippage} display={`${fixed(slippage)}%`} valueText={`${fixed(slippage)} percent`}/>
              : <>
                <SliderRow label="Duration" min={5} max={TWAP_SLIDER_MAX} step={5} precision={0} value={minutes} onChange={v => props.onMinutes(Math.round(v))} display={formatDuration(minutes)} valueText={formatDuration(minutes)}/>
                <SegmentedRow label="Randomize slices" value={randomize ? 'on' : 'off'} onChange={v => props.onRandomize(v === 'on')}
                  options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}/>
              </>}
          </div>
          {isDirectionalBasket(strategy) && <SegmentedRow label="Basket direction" value={strategy.legs[0].side === 1 ? 'long' : 'short'}
            onChange={value => props.onBasketSide(value === 'long' ? 1 : -1)} disabled={busy}
            options={[{ value: 'long', label: 'Long basket', tone: 'long' }, { value: 'short', label: 'Short basket', tone: 'short' }]}/>}
          {isDirectionalPair(strategy) && <div className="trade-direction">
            <span className="row-label">Long {strategy.legs.find(leg => leg.side === 1)?.coin} / Short {strategy.legs.find(leg => leg.side === -1)?.coin}</span>
            <Button onClick={props.onSwapSides} disabled={busy} aria-label="Swap the long and short markets in this trade">Swap sides</Button>
          </div>}
          <ul className="trade-legs" aria-label="Legs">
            {[...strategy.legs].sort((a, b) => b.side - a.side).map(leg => <li key={leg.coin} className={leg.side === 1 ? 'tone-long' : 'tone-short'}>
              <AssetLabel coin={leg.coin} prefix={leg.side === 1 ? 'Long' : 'Short'}/>
              <span className="trade-leg-meta mono"><span>{fixed(leg.weight * 100)}%</span><LegLeverage leverage={leverage} max={legMaxLeverage[leg.coin]} ceiling={maxLeverage} isolated={!!legIsolated[leg.coin]}/></span>
            </li>)}
          </ul>
          {twapOnHip3 && <p className="alert" role="alert">TWAP is not available on HIP-3 markets yet. Use Market for this strategy.</p>}
          {twapTooSmall && !twapOnHip3 && <p className="alert" role="alert">The smallest leg would be ${fixed(smallest)}. Raise the exposure to at least ${fixed(TWAP_MIN_NOTIONAL / Math.min(...strategy.legs.map(l => l.weight)))} USDC or use Market.</p>}
        </>}

        {error && <p className="alert" role="alert">{error}</p>}
        {expired && <p className="alert" role="alert">This plan expired. Go back and review again.</p>}
        <div className="dialog-actions">
          {review ? <>
            <Button onClick={props.onBack} disabled={busy}>Back</Button>
            <PrimaryButton onClick={props.onConfirm} disabled={busy || expired} aria-busy={busy}>{busy ? 'Submitting…' : `Confirm ${review.plan.legs.length} ${review.plan.execution?.kind === 'twap' ? 'TWAPs' : 'orders'}`}</PrimaryButton>
          </> : <>
            <Button onClick={props.onClose} disabled={busy}>Cancel</Button>
            {account
              ? <PrimaryButton onClick={props.onReview} disabled={busy || !sizeOk || twapTooSmall || twapOnHip3} aria-busy={busy}>{busy ? 'Preparing…' : 'Review orders'}</PrimaryButton>
              : <PrimaryButton onClick={props.onEnable} disabled={busy} aria-busy={busy}>{busy ? 'Waiting for wallet…' : 'Enable trading'}</PrimaryButton>}
          </>}
        </div>
      </Dialog.Content>}
    </Dialog.Portal>
  </Dialog.Root>
}
