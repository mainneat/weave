import { useEffect, useState } from 'react'

/** True once a reviewed plan's deadline passes, re-evaluated as the clock reaches it rather than only on render. */
export function usePlanExpired(expiresAt: number | undefined): boolean {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (expiresAt === undefined) return
    const remaining = expiresAt - Date.now()
    setNow(Date.now())
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), remaining + 50)
    return () => window.clearTimeout(timer)
  }, [expiresAt])
  return expiresAt !== undefined && now > expiresAt
}
