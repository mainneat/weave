export const format = (n: number, digits = 2) => Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: digits }) : '—'
export const fixed = (n: number, digits = 2) => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'
export const shortAddress = (value: string) => value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value
