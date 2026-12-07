import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { motion } from 'motion/react'
import { springs } from './motion'

export interface SegmentOption<T extends string> { value: T; label: string; tone?: 'long' | 'short' }
interface Props<T extends string> { label: string; value: T; options: SegmentOption<T>[]; onChange: (value: T) => void; disabled?: boolean; className?: string }

/** Segmented single choice (Radix toggle group: roving focus, arrow keys, radio semantics). */
export function Segmented<T extends string>({ label, value, options, onChange, disabled, className = '' }: Props<T>) {
  const index = Math.max(0, options.findIndex(o => o.value === value))
  const tone = options[index]?.tone
  return <ToggleGroup.Root type="single" className={`segmented ${className}`} aria-label={label} value={value} disabled={disabled}
    onValueChange={next => { if (next) onChange(next as T) }} style={{ ['--segments' as string]: options.length }}>
    <motion.span className="segmented-pill" data-tone={tone} aria-hidden="true" initial={false} animate={{ x: `${index * 100}%` }} transition={springs.pill}/>
    {options.map(o => <ToggleGroup.Item key={o.value} value={o.value} className="segmented-item" data-tone={o.tone}>{o.label}</ToggleGroup.Item>)}
  </ToggleGroup.Root>
}

/** A row with a label on the left and a segmented control on the right. */
export function SegmentedRow<T extends string>(props: Props<T>) {
  return <div className="row row-segmented"><span className="row-label" aria-hidden="true">{props.label}</span><Segmented {...props}/></div>
}
