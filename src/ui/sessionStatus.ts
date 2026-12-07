export type SessionStatus = { active: true; account: string; agent: string } | { active: false }

export function parseSessionStatus(reply: unknown): SessionStatus | null {
  if (!reply || typeof reply !== 'object') return null
  const state = reply as Record<string, unknown>
  if (state.ok !== true) return null
  if (state.active === false) return { active: false }
  if (state.active !== true || typeof state.account !== 'string' || typeof state.agent !== 'string') return null
  if (!/^0x[0-9a-fA-F]{40}$/.test(state.account) || !/^0x[0-9a-fA-F]{40}$/.test(state.agent)) return null
  return { active: true, account: state.account, agent: state.agent }
}
