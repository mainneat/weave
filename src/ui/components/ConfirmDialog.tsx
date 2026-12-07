import * as Dialog from '@radix-ui/react-dialog'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Button, PrimaryButton } from './Button'

export interface ConfirmRequest {
  title: string
  body?: ReactNode
  confirm: string
  cancel?: string
  /** Destructive actions get the short-side red key. */
  danger?: boolean
}

/**
 * In-panel replacement for window.confirm: `if (!(await ask({...}))) return`.
 * Rendered as the same centred popup as Trade. Focus starts on Cancel, the safe choice.
 */
export function useConfirm(): [(request: ConfirmRequest) => Promise<boolean>, ReactNode] {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const resolver = useRef<((answer: boolean) => void) | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  const ask = useCallback((next: ConfirmRequest) => new Promise<boolean>(resolve => {
    resolver.current?.(false)
    resolver.current = resolve
    setRequest(next)
  }), [])
  const answer = useCallback((value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setRequest(null)
  }, [])

  const dialog = <Dialog.Root open={!!request} onOpenChange={open => { if (!open) answer(false) }}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay"/>
      {request && <Dialog.Content className="dialog confirm-dialog" role="alertdialog" aria-describedby={request.body ? 'confirm-body' : undefined}
        onOpenAutoFocus={event => { event.preventDefault(); cancelRef.current?.focus() }}>
        <Dialog.Title className="dialog-title">{request.title}</Dialog.Title>
        {request.body && <Dialog.Description id="confirm-body" className="confirm-body">{request.body}</Dialog.Description>}
        <div className="dialog-actions">
          <Button ref={cancelRef} onClick={() => answer(false)}>{request.cancel ?? 'Cancel'}</Button>
          <PrimaryButton className={request.danger ? 'primary-danger' : ''} onClick={() => answer(true)}>{request.confirm}</PrimaryButton>
        </div>
      </Dialog.Content>}
    </Dialog.Portal>
  </Dialog.Root>

  return [ask, dialog]
}
