import * as Slider from '@radix-ui/react-slider'
import { motion } from 'motion/react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { springs, useMotionTransition } from './motion'

interface Props {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  /** Text shown on the right, e.g. "50.00%". */
  display: string
  /** Spoken value, e.g. "50 percent". Defaults to display. */
  valueText?: string
  /** Decimal places accepted when typing a value. */
  precision?: number
  tone?: 'long' | 'short'
  accessibleLabel?: string
  disabled?: boolean
  /** Hide the label line, for rows that already name the value (a leg row). */
  compact?: boolean
  /** Fill colour for the ticks; defaults to the tone or the accent. */
  color?: string
  /** Labels under the meter's two ends, e.g. ['1x', '20x']. */
  ends?: [string, string]
}

/**
 * Thick rounded slider: the value fills a rounded field from the left, with a small
 * grip at its end. The label sits above (inside on the left in compact leg rows), the value inside on the right.
 * Radix supplies pointer + keyboard handling (arrows, Shift+arrows, Home/End).
 * Enter on the thumb, or a click on the value, switches to typing a number.
 */
export function SliderRow({ label, value, min, max, step, onChange, display, valueText, precision = 2, tone, accessibleLabel, disabled, compact, color, ends }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [dragging, setDragging] = useState(false)
  const thumb = useRef<HTMLSpanElement>(null)
  const spring = useMotionTransition(springs.fill)
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0

  function startEdit() { if (disabled) return; setDraft(String(Number.isFinite(value) ? value : '')); setEditing(true) }
  function finish(commit: boolean) {
    if (commit) {
      const parsed = Number(draft.replace(',', '.'))
      if (draft.trim() !== '' && Number.isFinite(parsed)) {
        const factor = 10 ** precision
        onChange(Math.round(Math.min(max, Math.max(min, parsed)) * factor) / factor)
      }
    }
    setEditing(false)
    requestAnimationFrame(() => thumb.current?.focus())
  }
  function onThumbKey(event: KeyboardEvent) { if (event.key === 'Enter') { event.preventDefault(); startEdit() } }

  const valueControl = editing
    ? <input className="slider-input mono" autoFocus inputMode="decimal" aria-label={`${accessibleLabel ?? label}, type a value from ${min} to ${max}`}
        value={draft} onChange={e => setDraft(e.target.value)} onFocus={e => e.currentTarget.select()}
        onBlur={() => finish(true)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finish(true) } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false) } }}/>
    : <button type="button" className="slider-value mono" onClick={startEdit} disabled={disabled} tabIndex={-1} aria-hidden="true">{display}</button>

  return <div className="slider-row" data-tone={tone} data-compact={compact || undefined} data-dragging={dragging || undefined} data-disabled={disabled || undefined}
    style={color ? { ['--meter' as string]: color } : undefined}>
    {!compact && <span className="slider-caption" aria-hidden="true">{label}</span>}
    <Slider.Root className="slider-root" min={min} max={max} step={step} value={[clamped]} disabled={disabled}
      onValueChange={([next]) => onChange(next)}
      onPointerDown={() => setDragging(true)} onPointerUp={() => setDragging(false)} onLostPointerCapture={() => setDragging(false)}>
      <Slider.Track className="slider-track">
        <motion.span className="slider-fill" initial={false} animate={{ width: `${pct}%` }} transition={dragging ? { duration: 0 } : spring}/>
      </Slider.Track>
      <Slider.Thumb ref={thumb} className="slider-thumb" aria-label={accessibleLabel ?? label} aria-valuetext={valueText ?? display}
        aria-keyshortcuts="Enter" onKeyDown={onThumbKey}/>
      {compact && <span className="slider-label" aria-hidden="true">Weight</span>}
      <span className="slider-value-slot" onPointerDown={e => e.stopPropagation()}>{valueControl}</span>
    </Slider.Root>
    {ends && <div className="slider-ends mono" aria-hidden="true"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
  </div>
}
