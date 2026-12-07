import type { OperationRecord } from '../core/execution'
import type { Market } from '../core/engine'
import { activePositionViews } from '../core/positionView'
import { EXECUTION_NETWORK } from '../core/tradingGate'
import { formatDuration } from '../core/twap'
import { Button } from './components/Button'
import { AssetLabel } from './components/AssetIcon'
import { Folder } from './components/Folder'
import { Readout, ReadoutLine } from './components/Row'
import { format, shortAddress } from './format'

const network = EXECUTION_NETWORK
const unresolved = (operation: OperationRecord) => ['authorized', 'submitting', 'reconciling', 'unknown'].includes(operation.state)
const kindLabel = { open: 'Open', complete: 'Complete', close: 'Close' } as const

interface Props {
  operations: OperationRecord[]
  account: string
  markets: Market[]
  busy: boolean
  onReconcile: (id: string) => void
  onClose: (id: string) => void
  onComplete: (id: string) => void
  onKeep: (id: string) => void
  onFunding: (id: string) => void
  onCancelTwap: (id: string) => void
  /** Goes to Home, where trades start. */
  onBrowse?: () => void
}

export function OperationsPanel({ operations, account, markets, busy, onReconcile, onClose, onComplete, onKeep, onFunding, onCancelTwap, onBrowse }: Props) {
  const history = operations.filter(op => op.network === network).sort((a, b) => b.createdAt - a.createdAt)
  const marks = Object.fromEntries(markets.filter(m => Date.now() - m.at <= 20_000).map(m => [m.name, m.mark]))
  const positions = activePositionViews(operations, network, account, marks)
  const running = history.filter(op => op.state === 'running' && op.execution?.kind === 'twap')
  const runningIds = new Set(running.map(op => op.id))

  if (!history.length && !positions.length) return <div className="workspace-view"><h2 className="sr-only">Positions</h2><div className="library-empty">
    <strong>No tracked positions yet</strong>
    <span>Trades you open with WEAVE appear here, leg by leg.</span>
    {onBrowse && <button type="button" className="row-pill empty-action" onClick={onBrowse}>Browse pairs</button>}
  </div></div>

  return <>
    <h2 className="sr-only">Positions</h2>
    {running.length > 0 && <Folder title="Running TWAPs" meta={<span className="mono">{running.length}</span>}>
      {running.map(op => {
        const twap = op.execution!
        const remaining = Math.max(0, twap.endsAt - Date.now())
        const elapsed = Math.min(1, (Date.now() - twap.startedAt) / Math.max(1, twap.endsAt - twap.startedAt))
        const canCancel = !busy && !!account && account.toLowerCase() === op.account.toLowerCase()
        return <article className="position twap" key={op.id} aria-label={`${op.strategyName || op.strategyId} TWAP`}>
          <div className="position-head">
            <div className="position-name"><h4>{op.strategyName || op.strategyId}</h4><span className="position-sub mono">TWAP · {formatDuration(twap.minutes)}{twap.randomize ? ' · randomized' : ''} · {remaining > 0 ? `${formatDuration(Math.ceil(remaining / 60_000))} left` : 'settling'}</span></div>
            <span className="state state-running">Running</span>
          </div>
          <div className="twap-clock" role="progressbar" aria-label="Time elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsed * 100)}><span style={{ width: `${elapsed * 100}%` }}/></div>
          {op.legs.map(leg => {
            const done = Math.min(1, (leg.filled ?? 0) / Math.max(Number(leg.size), 1e-12))
            return <div className="twap-leg" key={leg.cloid}>
              <span className={leg.side === 1 ? 'tone-long' : 'tone-short'}><AssetLabel coin={leg.coin} prefix={leg.side === 1 ? 'Long' : 'Short'}/></span>
              <span className="mono">{format(leg.filled ?? 0, 6)} / {leg.size}</span>
              <span className="twap-bar" data-tone={leg.side === 1 ? 'long' : 'short'} aria-hidden="true"><span style={{ width: `${done * 100}%` }}/></span>
              {leg.status !== 'running' && <span className="twap-status">{leg.status}</span>}
            </div>
          })}
          {op.error && <p className="alert">{op.error}</p>}
          <div className="actions">
            <Button onClick={() => onReconcile(op.id)} disabled={busy}>Refresh</Button>
            <Button className="button-danger" onClick={() => onCancelTwap(op.id)} disabled={!canCancel}>Cancel TWAP</Button>
          </div>
        </article>
      })}
    </Folder>}

    <Folder title="Open positions" meta={<span className="mono">{positions.length}</span>}>
      {positions.filter(view => !runningIds.has(view.opening.id)).length ? positions.filter(view => !runningIds.has(view.opening.id)).map(view => {
        const { opening, legs, pnl, uncertain, targetReached, related } = view
        const canManage = !busy && !!account && account.toLowerCase() === opening.account.toLowerCase() && !uncertain
        const latestUnresolved = related.filter(unresolved).sort((a, b) => b.createdAt - a.createdAt)[0]
        const reconcileId = latestUnresolved?.id ?? (unresolved(opening) ? opening.id : related.at(-1)?.id ?? opening.id)
        const partialClose = related.some(op => op.kind === 'close' && op.legs.some(leg => (leg.filled ?? 0) > 0))
        const stateLabel = uncertain ? 'Needs reconciliation' : partialClose ? 'Partially closed' : !targetReached ? 'Partial fill' : 'Open'
        const name = opening.strategyName || opening.strategyId
        const unavailable = (value: number | null) => uncertain || value === null ? 'Unavailable' : `${format(value)} USDC`
        return <article className="position" data-uncertain={uncertain || undefined} key={opening.id} aria-label={name}>
          <div className="position-head">
            <div className="position-name"><h4>{name}</h4><span className="position-sub mono">{opening.id.slice(0, 8)} · {shortAddress(opening.account)}</span></div>
            <span className={`state ${uncertain ? 'state-unknown' : !targetReached ? 'state-partial' : 'state-filled'}`}>{stateLabel}</span>
          </div>
          <Readout label={`Attributed legs for ${name}`}>
            {legs.map(leg => <ReadoutLine key={leg.coin} tone={leg.side === 1 ? 'long' : 'short'} label={<AssetLabel coin={leg.coin} prefix={leg.side === 1 ? 'Long' : 'Short'}/>}>
              {format(leg.remaining, 6)}<span className="readout-sub">{leg.mark === null ? 'no mark' : `@ ${format(leg.mark, 6)}`}</span>
            </ReadoutLine>)}
          </Readout>
          <Readout label="Valuation">
            <ReadoutLine label="Gross at mark">{unavailable(pnl.gross)}</ReadoutLine>
            <ReadoutLine label="Price P&amp;L at mark">{unavailable(pnl.unrealized)}</ReadoutLine>
            <ReadoutLine label="Realized price P&amp;L">{unavailable(pnl.realized)}</ReadoutLine>
            <ReadoutLine label="Recorded fill fees">{format(pnl.fees, 4)} USDC</ReadoutLine>
            <ReadoutLine label="Funding">{opening.funding?.status === 'actual' && opening.funding.value !== null ? `${format(opening.funding.value, 4)} USDC` : 'Unavailable'}</ReadoutLine>
          </Readout>
          {uncertain && <p className="alert">Order result unresolved. Reconcile to update quantities.</p>}
          <div className="actions">
            <Button onClick={() => onReconcile(reconcileId)} disabled={busy}>Reconcile</Button>
            <Button onClick={() => onFunding(opening.id)} disabled={busy}>Refresh funding</Button>
            {opening.state === 'partial' && !targetReached && <>
              <Button onClick={() => onKeep(opening.id)} disabled={!canManage}>Keep exposure</Button>
              <Button onClick={() => onComplete(opening.id)} disabled={!canManage}>Complete missing</Button>
            </>}
            {['filled', 'partial'].includes(opening.state) && <Button className="button-strong" onClick={() => onClose(opening.id)} disabled={!canManage}>Review close</Button>}
          </div>
        </article>
      }) : <p className="empty">No tracked open positions.</p>}
    </Folder>

    <Folder title="Execution history" meta={<span className="mono">{history.length}</span>} defaultOpen={false}>
      {history.length ? <ul className="list">{history.map(op => <li key={op.id}><details className="history">
        <summary className="row history-summary">
          <span className="history-title"><span>{kindLabel[op.kind]} · {op.strategyName || op.strategyId}</span><small className="mono">{new Date(op.createdAt).toLocaleString()} · {shortAddress(op.account)}</small></span>
          <span className={`state state-${op.state}`}>{op.execution?.kind === 'twap' ? `TWAP · ${op.state}` : op.state}</span>
        </summary>
        <div className="history-body">
          <div className="table-wrap"><table className="legs-table">
            <thead><tr><th scope="col">Leg</th><th scope="col">Expected</th><th scope="col">Filled</th><th scope="col">Left</th><th scope="col">Avg</th><th scope="col">Status</th></tr></thead>
            <tbody>{op.legs.map(leg => <tr key={leg.cloid}>
              <th scope="row" className={leg.side === 1 ? 'tone-long' : 'tone-short'}><AssetLabel coin={leg.coin} prefix={leg.side === 1 ? 'Long' : 'Short'}/></th>
              <td className="mono">{leg.size}</td><td className="mono">{format(leg.filled ?? 0, 6)}</td><td className="mono">{format(Math.max(0, Number(leg.size) - (leg.filled ?? 0)), 6)}</td>
              <td className="mono">{leg.averagePrice ? format(leg.averagePrice, 6) : '—'}</td><td>{leg.status}</td>
            </tr>)}</tbody>
          </table></div>
          {op.error && <p className="alert">{op.error}</p>}
          <p className="caption mono break">Client order IDs: {op.legs.map(leg => leg.cloid).join(' · ')}</p>
          <Button onClick={() => onReconcile(op.id)} disabled={busy}>Reconcile operation</Button>
        </div>
      </details></li>)}</ul> : <p className="empty">No executions yet.</p>}
    </Folder>
  </>
}
