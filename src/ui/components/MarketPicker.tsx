import * as Dialog from '@radix-ui/react-dialog'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Market } from '../../core/engine'
import { marketSections } from '../marketFavorites'
import { AssetIcon } from './AssetIcon'
import { ChevronDown, Close, Search, Star } from './Icons'

interface Props { value: string; markets: Market[]; taken: Set<string>; favorites: string[]; onFavorite: (coin: string) => void; onChange: (coin: string) => void; label: string }

const price = (n: number) => !Number.isFinite(n) ? '' : n.toLocaleString('en-US', { maximumSignificantDigits: n >= 1000 ? 7 : 5 })

/** Searchable market picker in a centred pop-up, with separate select and favorite buttons in every row. */
export function MarketPicker({ value, markets, taken, favorites, onFavorite, onChange, label }: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState(value)
  const favoriteButtons = useRef(new Map<string, HTMLButtonElement>())
  const selectButtons = useRef(new Map<string, HTMLButtonElement>())
  const restoreFavoriteFocus = useRef<string | null>(null)
  const sections = marketSections(markets, favorites, search)
  const choices = [...sections.favorites, ...sections.native, ...sections.hip3].filter(market => !taken.has(market.name) || market.name === value)

  useLayoutEffect(() => {
    const name = restoreFavoriteFocus.current
    if (name) favoriteButtons.current.get(name)?.focus({ preventScroll: true })
    restoreFavoriteFocus.current = null
  }, [favorites])

  function choose(name: string) { onChange(name); setOpen(false) }
  function toggleFavorite(name: string) {
    restoreFavoriteFocus.current = name
    setActive(name)
    onFavorite(name)
  }
  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { setOpen(false); return }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!choices.length) return
      event.preventDefault()
      const from = choices.findIndex(market => market.name === active)
      const next = event.key === 'ArrowDown' ? (from + 1) % choices.length : (from < 0 ? choices.length - 1 : (from - 1 + choices.length) % choices.length)
      const name = choices[next].name
      setActive(name)
      const fromSearch = event.target instanceof HTMLInputElement
      requestAnimationFrame(() => {
        const button = selectButtons.current.get(name)
        button?.scrollIntoView({ block: 'nearest' })
        if (!fromSearch) button?.focus({ preventScroll: true })
      })
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement && choices.length) {
      event.preventDefault()
      choose(choices.find(market => market.name === active)?.name ?? choices[0].name)
    }
  }
  function options(items: Market[]) {
    return items.map(market => {
      const used = taken.has(market.name) && market.name !== value
      const favorite = favorites.includes(market.name)
      return <div key={market.name} className="market-option" data-active={market.name === active || undefined} data-current={market.name === value || undefined}>
        <button type="button" className="market-item" disabled={used} aria-current={market.name === value ? 'true' : undefined}
          ref={node => { if (node) selectButtons.current.set(market.name, node); else selectButtons.current.delete(market.name) }}
          onMouseEnter={() => { if (!used) setActive(market.name) }} onClick={() => choose(market.name)}>
          <span className="market-item-name"><AssetIcon coin={market.name}/><span>{market.name}</span></span>
          <span className="market-item-meta mono">{used ? 'In basket' : price(market.mark)}</span>
        </button>
        <button type="button" className="market-favorite" aria-label={`${favorite ? 'Remove' : 'Add'} ${market.name} ${favorite ? 'from' : 'to'} favorites`}
          aria-pressed={favorite} ref={node => { if (node) favoriteButtons.current.set(market.name, node); else favoriteButtons.current.delete(market.name) }}
          onClick={() => toggleFavorite(market.name)}><Star filled={favorite}/></button>
      </div>
    })
  }
  function group(title: string, items: Market[]) {
    return items.length > 0 && <section className="market-group" aria-label={title} key={title}>
      <h3 className="market-group-heading">{title}</h3>{options(items)}
    </section>
  }
  return <Dialog.Root open={open} onOpenChange={next => { setOpen(next); if (next) { setSearch(''); setActive(value) } }}>
    <Dialog.Trigger className="market-trigger" aria-label={`${label}: ${value}. Change market`}>
      <AssetIcon coin={value}/><span className="market-coin">{value}</span><ChevronDown/>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay"/>
      <Dialog.Content className="dialog market-dialog" aria-describedby={undefined} onKeyDown={handleKeys}>
        <div className="sheet-head">
          <Dialog.Title className="dialog-title">Choose a market</Dialog.Title>
          <Dialog.Close className="icon-key" aria-label="Close"><Close/></Dialog.Close>
        </div>
        <div className="market-search"><Search/><input autoFocus value={search} onChange={event => { setSearch(event.target.value); setActive('') }} placeholder="Search markets" aria-label="Search markets"/></div>
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{active && choices.some(market => market.name === active) ? `${active}. Press Enter to choose.` : ''}</span>
        <div className="market-list">
          {sections.favorites.length + sections.native.length + sections.hip3.length === 0 && <p className="market-empty" role="status">No market matches</p>}
          {group('Favorites', sections.favorites)}
          {group('Crypto perps', sections.native)}
          {group('HIP-3 perps', sections.hip3)}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
