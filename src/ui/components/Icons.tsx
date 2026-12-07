const base = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: false }
export const ChevronDown = () => <svg {...base}><path d="M4 6l4 4 4-4"/></svg>
export const Close = () => <svg {...base}><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
export const Plus = () => <svg {...base}><path d="M8 3.5v9M3.5 8h9"/></svg>
export const Search = () => <svg {...base}><circle cx="7" cy="7" r="4.25"/><path d="M10.25 10.25L13 13"/></svg>
export const Star = ({ filled }: { filled: boolean }) => <svg {...base} fill={filled ? 'currentColor' : 'none'} strokeWidth={2}><path d="M8 1.6l1.95 4 4.4.6-3.18 3.1.75 4.4L8 11.65l-3.92 2.05.75-4.4-3.18-3.1 4.4-.6z"/></svg>
