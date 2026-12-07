import { filledAtTarget, type Fill, type OperationRecord, type OperationState } from './execution'
import type { Side } from './engine'

/** Hyperliquid TWAP rules from the order-types and exchange-endpoint docs. */
export const TWAP_MIN_MINUTES = 5
export const TWAP_MAX_MINUTES = 7 * 24 * 60
/** Hyperliquid requires a $100 minimum total size for each TWAP order (one TWAP per leg). */
export const TWAP_MIN_NOTIONAL = 100
/** Slice fills can lag the scheduled end; wait this long before treating a TWAP as finished. */
export const TWAP_SETTLE_GRACE_MS = 2 * 60_000
/** userTwapSliceFills returns at most this many recent fills and has no time-range filter. */
export const TWAP_SLICE_FILL_LIMIT = 2000

export interface TwapSpec { kind: 'twap'; minutes: number; randomize: boolean }
export type ExecutionChoice = { kind: 'market'; slippage: number } | TwapSpec

export function validateTwap(minutes: unknown, randomize: unknown): TwapSpec {
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < TWAP_MIN_MINUTES || minutes > TWAP_MAX_MINUTES) {
    throw new Error(`TWAP duration must be a whole number of minutes from ${TWAP_MIN_MINUTES} to ${TWAP_MAX_MINUTES}`)
  }
  if (typeof randomize !== 'boolean') throw new Error('TWAP randomize must be on or off')
  return { kind: 'twap', minutes, randomize }
}

/**
 * One TWAP order. Key order matches Hyperliquid's wire struct (a, b, s, r, m, t);
 * the signature hashes the msgpack encoding, so the order must not change.
 */
export function twapOrderAction(leg: { assetId: number; side: Side; size: string }, spec: TwapSpec, reduceOnly = false) {
  return { type: 'twapOrder', twap: { a: leg.assetId, b: leg.side === 1, s: leg.size, r: reduceOnly, m: spec.minutes, t: spec.randomize } }
}

export function twapCancelAction(assetId: number, twapId: number) {
  return { type: 'twapCancel', a: assetId, t: twapId }
}

export type TwapPlaceResult = { kind: 'running'; twapId: number } | { kind: 'rejected'; error: string } | { kind: 'unknown'; detail: string }

export function parseTwapPlace(raw: unknown): TwapPlaceResult {
  const body = raw as { status?: string; response?: unknown } | null
  if (body?.status === 'err') return { kind: 'rejected', error: String(body.response ?? 'Rejected') }
  const status = (body?.response as { data?: { status?: unknown } } | undefined)?.data?.status as { running?: { twapId?: unknown }; error?: unknown } | undefined
  if (body?.status === 'ok' && typeof status?.running?.twapId === 'number' && Number.isInteger(status.running.twapId)) return { kind: 'running', twapId: status.running.twapId }
  if (body?.status === 'ok' && typeof status?.error === 'string') return { kind: 'rejected', error: status.error }
  return { kind: 'unknown', detail: JSON.stringify(raw)?.slice(0, 200) ?? 'No response body' }
}

export type TwapCancelResult = { kind: 'canceled' } | { kind: 'ended'; error: string } | { kind: 'rejected'; error: string } | { kind: 'unknown'; detail: string }

/** "Never placed, already canceled, or filled" means the TWAP is no longer running. */
export function parseTwapCancel(raw: unknown): TwapCancelResult {
  const body = raw as { status?: string; response?: unknown } | null
  if (body?.status === 'err') return { kind: 'rejected', error: String(body.response ?? 'Rejected') }
  const status = (body?.response as { data?: { status?: unknown } } | undefined)?.data?.status
  if (body?.status === 'ok' && status === 'success') return { kind: 'canceled' }
  const error = (status as { error?: unknown } | undefined)?.error
  if (body?.status === 'ok' && typeof error === 'string') return /never placed|already canceled|filled/i.test(error) ? { kind: 'ended', error } : { kind: 'rejected', error }
  return { kind: 'unknown', detail: JSON.stringify(raw)?.slice(0, 200) ?? 'No response body' }
}

export interface TwapSliceFill { fill: Partial<Fill> & { coin?: string; px?: string; sz?: string; fee?: string; time?: number; tid?: number; oid?: number }; twapId: number }

/** The endpoint only returns recent fills. History is complete only if it reaches back past the operation start. */
export function sliceFillsComplete(rows: unknown, since: number): rows is TwapSliceFill[] {
  if (!Array.isArray(rows)) return false
  if (rows.length < TWAP_SLICE_FILL_LIMIT) return true
  return rows.some(row => Number((row as TwapSliceFill)?.fill?.time) <= since)
}

const TERMINAL = new Set(['filled', 'finished', 'canceled', 'rejected', 'not submitted'])

/**
 * Rebuild a TWAP operation from slice fills. Hyperliquid has no TWAP status endpoint,
 * so a leg counts as running until its fills reach the target, it is canceled, or the
 * scheduled end plus a settle grace has passed.
 */
export function reconcileTwapRecord(record: OperationRecord, rows: TwapSliceFill[], complete: boolean, now: number): OperationRecord {
  const endsAt = record.execution?.kind === 'twap' ? record.execution.endsAt : undefined
  const pastEnd = endsAt !== undefined && now > endsAt + TWAP_SETTLE_GRACE_MS
  const startedAt = record.execution?.kind === 'twap' ? record.execution.startedAt : record.createdAt
  const known = new Set(record.legs.map(l => l.twapId).filter((id): id is number => id !== undefined))
  const legs = record.legs.map(leg => {
    if (leg.twapId === undefined && leg.status === 'unknown') {
      // The place request may have reached Hyperliquid without a readable reply.
      // A slice fill on this coin after the start identifies the TWAP; none after the end means it never ran.
      const adopted = rows.find(r => r?.fill?.coin === leg.coin && Number(r.fill.time) >= startedAt && typeof r.twapId === 'number' && !known.has(r.twapId))
      if (adopted) { known.add(adopted.twapId); leg = { ...leg, twapId: adopted.twapId, status: 'running' } }
      else if (pastEnd && complete) return { ...leg, status: 'not submitted' }
    }
    if (leg.twapId === undefined) return { ...leg }
    const map = new Map(leg.fills.map(f => [`${f.coin}:${f.tid}`, f]))
    for (const row of rows) {
      const f = row?.fill
      if (row?.twapId !== leg.twapId || f?.coin !== leg.coin || typeof f.tid !== 'number') continue
      map.set(`${f.coin}:${f.tid}`, { tid: f.tid, oid: Number(f.oid ?? 0), coin: f.coin, px: String(f.px), sz: String(f.sz), fee: String(f.fee ?? '0'), time: Number(f.time) })
    }
    const fills = [...map.values()].sort((a, b) => a.time - b.time)
    const filled = fills.reduce((s, f) => s + Number(f.sz), 0)
    const notional = fills.reduce((s, f) => s + Number(f.sz) * Number(f.px), 0)
    const fee = fills.reduce((s, f) => s + Number(f.fee), 0)
    const reached = filledAtTarget(leg.size, fills)
    const status = reached ? 'filled' : TERMINAL.has(leg.status) ? leg.status : pastEnd ? 'finished' : 'running'
    return { ...leg, fills, filled, averagePrice: filled > 0 ? notional / filled : undefined, fee, status }
  })
  const submissionUnknown = legs.some(l => l.twapId === undefined && !TERMINAL.has(l.status))
  const running = legs.some(l => l.status === 'running')
  const anyFilled = legs.some(l => (l.filled ?? 0) > 0)
  const allFilled = legs.every(l => l.twapId !== undefined && filledAtTarget(l.size, l.fills))
  let state: OperationState
  if (submissionUnknown) state = 'unknown'
  else if (running) state = 'running'
  else if (!complete) state = 'unknown'
  else state = allFilled ? 'filled' : anyFilled ? 'partial' : 'failed'
  return { ...record, state, legs }
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60
  return [days && `${days}d`, hours && `${hours}h`, mins && `${mins}m`].filter(Boolean).join(' ')
}
