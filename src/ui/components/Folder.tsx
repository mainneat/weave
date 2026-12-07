import { motion } from 'motion/react'
import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from './Icons'
import { springs, useMotionTransition } from './motion'

interface Props { title: string; meta?: ReactNode; defaultOpen?: boolean; children: ReactNode; className?: string }

/**
 * Collapsible section with a chevron. Content stays mounted (hidden when
 * closed) so in-progress edits survive collapsing.
 */
export function Folder({ title, meta, defaultOpen = true, children, className = '' }: Props) {
  const id = useId()
  const [open, setOpen] = useState(defaultOpen)
  const [mounted, setMounted] = useState(defaultOpen)
  const fold = useMotionTransition(springs.fold)
  function toggle() { if (!open) setMounted(true); setOpen(o => !o) }
  return <section className={`folder ${className}`} aria-labelledby={`${id}-title`}>
    <h3 className="folder-heading">
      <button type="button" className="folder-header" aria-expanded={open} aria-controls={`${id}-body`} onClick={toggle}>
        <span className="folder-title" id={`${id}-title`}>{title}</span>
        {meta !== undefined && <span className="folder-meta">{meta}</span>}
        <motion.span className="folder-caret" initial={false} animate={{ rotate: open ? 0 : -90 }} transition={springs.caret}><ChevronDown/></motion.span>
      </button>
    </h3>
    <motion.div id={`${id}-body`} className="folder-body" hidden={!open && !mounted} aria-hidden={!open} ref={node => { if (node) node.inert = !open }} initial={false}
      animate={{ height: open ? 'auto' : 0, opacity: open ? 1 : 0 }} transition={fold}
      onAnimationComplete={() => { if (!open) setMounted(false) }}>
      <div className="folder-inner">{children}</div>
    </motion.div>
  </section>
}
