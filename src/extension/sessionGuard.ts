export function assertWalletMatchesSession(sessionAccount: string, selectedAccount: string): void {
  if (sessionAccount.toLowerCase() !== selectedAccount.toLowerCase()) {
    throw new Error('Switch back to the wallet shown in Account before revoking its agent.')
  }
}
