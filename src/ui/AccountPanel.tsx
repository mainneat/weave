import { Button, PrimaryButton } from './components/Button'
import { Folder } from './components/Folder'
import { Row } from './components/Row'

interface Props {
  account: string
  agent: string
  busy: boolean
  onEnable: () => void
  onRevoke: () => void
  onExport: (recovery: boolean) => void
}

export function AccountPanel({ account, agent, busy, onEnable, onRevoke, onExport }: Props) {
  return <div className="workspace-view">
    <h2 className="sr-only">Account</h2>
    <Folder title="Trading access" meta={account ? 'Enabled' : 'Off'}>
      {account && <Row label="Wallet" className="row-account"><span className="mono break">{account.slice(0, 22)}<wbr/>{account.slice(22)}</span></Row>}
      {agent && <Row label="Agent" className="row-account"><span className="mono break">{agent.slice(0, 22)}<wbr/>{agent.slice(22)}</span></Row>}
      {account ? <div className="split">
        <Button onClick={onEnable} disabled={busy}>{busy ? 'Working…' : 'Reconnect wallet'}</Button>
        <Button onClick={onRevoke} disabled={busy} className="button-danger">Revoke agent</Button>
      </div> : <PrimaryButton onClick={onEnable} disabled={busy}>{busy ? 'Working…' : 'Enable trading'}</PrimaryButton>}
    </Folder>
    <Folder title="Exports">
      <div className="split account-exports">
        <Button onClick={() => onExport(true)}>Export recovery JSON</Button>
        <Button onClick={() => onExport(false)}>Export redacted diagnostics</Button>
      </div>
    </Folder>
  </div>
}
