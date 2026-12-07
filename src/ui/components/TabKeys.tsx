import { motion } from 'motion/react'
import { useEffect, useId, useRef } from 'react'
import { springs } from './motion'

export interface TabKey<T extends string> { value: T; label: string }
interface Props<T extends string> { label: string; value: T; options: TabKey<T>[]; onChange: (value: T) => void; className?: string
  /** The keys may overflow and scroll sideways: fade the hidden side and keep the active key in view. */
  scrolls?: boolean }

/** Section menu. A shared indicator glides to the active key (a green field for sections, a green bar for filters). */
export function TabKeys<T extends string>({ label, value, options, onChange, className, scrolls = false }: Props<T>) {
  const id = useId()
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = nav.current
    if (!scrolls || !bar) return
    function mark() {
      if (!bar) return
      const start = bar.scrollLeft > 1
      const end = bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1
      const more = start && end ? 'both' : start ? 'start' : end ? 'end' : ''
      if (more) bar.dataset.more = more
      else delete bar.dataset.more
    }
    mark()
    bar.addEventListener('scroll', mark, { passive: true })
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(mark) : null
    resize?.observe(bar)
    return () => { bar.removeEventListener('scroll', mark); resize?.disconnect() }
  }, [scrolls])
  useEffect(() => {
    const bar = nav.current
    const active = bar?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!scrolls || !bar || !active) return
    const left = active.offsetLeft - 8
    const right = active.offsetLeft + active.offsetWidth + 8 - bar.clientWidth
    const target = left < bar.scrollLeft ? left : right > bar.scrollLeft ? right : null
    if (target === null) return
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    bar.scrollTo({ left: target, behavior: still ? 'auto' : 'smooth' })
  }, [scrolls, value])
  return <nav ref={nav} className={className ? `tabkeys ${className}` : 'tabkeys'} aria-label={label}>
    {options.map(option => {
      const active = option.value === value
      return <button key={option.value} type="button" className="tabkey" aria-current={active ? 'page' : undefined} onClick={() => onChange(option.value)}>
        {active && <motion.span layoutId={`tab-indicator-${id}`} className="tabkey-indicator" aria-hidden="true" transition={springs.glide}/>}
        <span className="tabkey-label">{option.label}</span>
      </button>
    })}
  </nav>
}
