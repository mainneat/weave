import type { InputHTMLAttributes, ReactNode } from 'react'

interface RowProps { label: ReactNode; children?: ReactNode; className?: string }

/** Read-only row: label left, value right in tabular monospace. */
export function Row({ label, children, className = '' }: RowProps) {
  return <div className={`row ${className}`}><span className="row-label">{label}</span><span className="row-value">{children}</span></div>
}

interface InputRowProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> { label: string; unit?: string; mono?: boolean; align?: 'start' | 'end' }

/** Editable row: the whole row is the label, the input sits on the right. */
export function InputRow({ label, unit, mono = true, align = 'end', ...input }: InputRowProps) {
  return <label className="row row-input">
    <span className="row-label">{label}</span>
    <input className={`row-field${mono ? ' mono' : ''}${align === 'start' ? ' row-field-start' : ''}`} {...input}/>
    {unit && <span className="row-unit" aria-hidden="true">{unit}</span>}
  </label>
}

/** Group of compact read-only lines on one surface. */
export function Readout({ children, label }: { children: ReactNode; label?: string }) {
  return <div className="readout" role={label ? 'group' : undefined} aria-label={label}>{children}</div>
}
export function ReadoutLine({ label, children, tone }: { label: ReactNode; children: ReactNode; tone?: 'long' | 'short' }) {
  return <div className="readout-line"><span className={tone ? `tone-${tone}` : undefined}>{label}</span><span className="mono">{children}</span></div>
}
