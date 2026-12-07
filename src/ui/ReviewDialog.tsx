import * as Dialog from '@radix-ui/react-dialog'
import type { Plan } from '../core/engine'
import type { Network } from '../core/hyperliquid'
import { formatDuration } from '../core/twap'
import { BUILDER_ADDRESS, builderFeeEstimate } from '../core/builderFee'
import { Button, PrimaryButton } from './components/Button'
import { AssetLabel } from './components/AssetIcon'
import { Readout, ReadoutLine } from './components/Row'
import { Close } from './components/Icons'
import { format } from './format'

export interface ReviewedPlan { id: string; kind: 'open' | 'complete' | 'close'; account: string; network: Network; strategyName: string; strategyVersion: number; fingerprint: string; plan: Plan; estimateMargin: number; estimatedFee: number | null; withdrawable: number; leverage: Record<string, number>; builderFee?: boolean }

const verb = { open: 'open', complete: 'completion', close: 'close' } as const

/**
 * The exact orders that will be signed. Shared by the Trade popup and close/complete reviews.
 * When the plan carries a leverage plan, each leg runs at the same share of its own max; it is set before the orders and the
 * margin is Σ notional ÷ that leg's leverage, as computed by the worker.
 */
export function PlanReview({ review }: { review: ReviewedPlan }) {
  const twap = review.plan.execution?.kind === 'twap' ? review.plan.execution : null
  const lev = review.plan.leverage
  const legMax = Object.fromEntries(lev?.legs.map(l => [l.coin, l.max]) ?? [])
  return <>
    <p className="caption">
      {review.network === 'mainnet' ? 'Mainnet, real funds' : review.network} · <span className="mono break">{review.account}</span> · v{review.strategyVersion} · plan <span className="mono">{review.fingerprint.slice(0, 12)}</span>
    </p>
    <Readout label="Plan totals">
      <ReadoutLine label="Execution">{twap ? `TWAP · ${formatDuration(twap.minutes)}${twap.randomize ? ' · randomized' : ''}` : `Market · IOC ±${format(review.plan.slippage * 100)}%`}</ReadoutLine>
      <ReadoutLine label="Gross exposure">{format(review.plan.gross)} USDC</ReadoutLine>
      {lev && <ReadoutLine label="Leverage">{Math.round(lev.target / lev.ceiling * 100)}% of each max · {lev.legs.every(l => l.cross) ? 'cross' : lev.legs.every(l => !l.cross) ? 'isolated' : 'cross, isolated where required'}</ReadoutLine>}
      <ReadoutLine label="Estimated margin">{review.kind === 'close' ? 'Reduce only' : `${format(review.estimateMargin)} USDC`}</ReadoutLine>
      <ReadoutLine label="Est. exchange fees">{review.estimatedFee === null ? 'Unavailable' : `${format(review.estimatedFee, 4)} USDC`}</ReadoutLine>
      <ReadoutLine label="Builder fee">{twap ? 'None · native TWAP' : !review.builderFee ? 'None' : `~${format(builderFeeEstimate(review.plan.gross), 4)} USDC · 0.033% of fills`}</ReadoutLine>
      <ReadoutLine label="Available collateral">{format(review.withdrawable)} USDC</ReadoutLine>
    </Readout>
    <div className="table-wrap">
      <table className="legs-table">
        <caption className="sr-only">Orders to sign</caption>
        <thead><tr><th scope="col">Leg</th><th scope="col">Size</th><th scope="col">{twap ? 'Per slice' : 'Limit'}</th><th scope="col">Lev.</th></tr></thead>
        <tbody>{review.plan.legs.map(l => <tr key={l.cloid}>
          <th scope="row" className={l.side === 1 ? 'tone-long' : 'tone-short'}><AssetLabel coin={l.coin} prefix={l.side === 1 ? 'Long' : 'Short'}/></th>
          <td className="mono">{l.size}</td>
          <td className="mono">{twap ? `~${format(Number(l.size) / Math.max(1, twap.minutes * 2), 6)}` : l.limitPrice}</td>
          <td className="mono">{review.leverage[l.coin] ? `${review.leverage[l.coin]}×` : '—'}{legMax[l.coin] ? <span className="trade-leg-cap"> / {legMax[l.coin]}{lev?.legs.find(x => x.coin === l.coin)?.cross === false ? ' iso' : ''}</span> : null}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {!twap && review.builderFee && <p className="caption">Builder fee recipient · <span className="mono break">{BUILDER_ADDRESS}</span></p>}
    <p className="caption">{twap
      ? `Hyperliquid runs one TWAP per leg, a slice about every 30 seconds for ${formatDuration(twap.minutes)}, each slice capped at 3% slippage. Legs start a moment apart and may not finish at the same size. If a leg is refused, the legs already running are canceled.`
      : 'Each leg fills on its own. IOC limits cap each leg\'s price but do not guarantee that every leg fills.'}{lev ? ' Leverage is set on each market first; if a setting is refused, no order is sent.' : ''}</p>
  </>
}

interface Props { review: ReviewedPlan | null; busy: boolean; onCancel: () => void; onConfirm: () => void }

/** Close and completion review before signing. Nothing is sent until Confirm. */
export function ReviewDialog({ review, busy, onCancel, onConfirm }: Props) {
  const expired = !!review && Date.now() > review.plan.expiresAt
  return <Dialog.Root open={!!review} onOpenChange={open => { if (!open && !busy) onCancel() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay"/>
      {review && <Dialog.Content className="dialog" aria-describedby={undefined}
        onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}>
        <div className="sheet-head">
          <div><p className="dialog-eyebrow mono">Exact plan · expires {new Date(review.plan.expiresAt).toLocaleTimeString()}</p>
          <Dialog.Title className="dialog-title">Confirm {verb[review.kind]} · {review.strategyName}</Dialog.Title></div>
          <Dialog.Close className="icon-key" aria-label="Close" disabled={busy}><Close/></Dialog.Close>
        </div>
        <PlanReview review={review}/>
        {expired && <p className="alert" role="alert">This plan expired. Cancel and review again.</p>}
        <div className="dialog-actions">
          <Button onClick={onCancel} disabled={busy}>Cancel</Button>
          <PrimaryButton onClick={onConfirm} disabled={busy || expired} aria-busy={busy}>{busy ? 'Submitting…' : `Confirm ${review.kind}`}</PrimaryButton>
        </div>
      </Dialog.Content>}
    </Dialog.Portal>
  </Dialog.Root>
}
