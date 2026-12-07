import type { Strategy } from '../core/engine'
import * as Popover from '@radix-ui/react-popover'
import { Star } from './components/Icons'
import { arrange, type LibraryPrefs } from './library'
import { isDirectionalPair } from '../core/pairDirection'
import { retiredStarterStrategies, type StarterCategory, type StarterStrategy } from './starters'
import { TabKeys, type TabKey } from './components/TabKeys'
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { springs, useMotionTransition } from './components/motion'
import { ChevronDown } from './components/Icons'

interface Props {
  strategies: Strategy[]
  activeSection?: LibrarySection
  /** The strategy currently drawn on Hyperliquid's chart, if any. */
  chartedId: string | null
  /** The row whose chart was requested but has not been drawn yet. */
  loadingId?: string | null
  prefs: LibraryPrefs
  onFavorite: (strategy: Strategy) => void
  onMove: (strategy: Strategy, shown: Strategy[], direction: -1 | 1) => void
  onDelete: (strategy: Strategy) => void
  onPreview: (strategy: Strategy) => void
  onUpdate: (strategy: Strategy) => void
  onTrade: (strategy: Strategy) => void
  starters: StarterStrategy[]
  onTradeStarter: (starter: StarterStrategy) => void
  /** Whether the market list behind the starter pairs and baskets has loaded. */
  marketStatus?: 'loading' | 'error' | 'ready'
  /** Opens Build on a new draft. */
  onBuild?: () => void
}

export type LibrarySection = 'all' | 'favorites' | 'my-pairs' | 'my-baskets' | 'pairs' | 'baskets'
const shortcuts: TabKey<LibrarySection>[] = [
  { label: 'All', value: 'all' }, { label: 'Favorites', value: 'favorites' },
  { label: 'My pairs', value: 'my-pairs' }, { label: 'My baskets', value: 'my-baskets' },
  { label: 'Pairs', value: 'pairs' }, { label: 'Baskets', value: 'baskets' },
]

export function LibraryFilters({ value, onChange }: { value: LibrarySection; onChange: (section: LibrarySection) => void }) {
  function selectSection(section: LibrarySection) {
    onChange(section)
    const scroller = document.getElementById('main-content')
    if (scroller) scroller.scrollTop = 0
  }
  return <TabKeys className="library-nav" label="Browse strategies" value={value} options={shortcuts} onChange={selectSection} scrolls/>
}

/** The rows rise in once, when the panel first opens; after that, filters and views show them at once. */
let libraryEntered = false
function HomeView({ tabIndex, children }: { tabIndex: number; children: ReactNode }) {
  const [entering, setEntering] = useState(() => !libraryEntered)
  useEffect(() => {
    libraryEntered = true
    if (!entering) return
    const timer = setTimeout(() => setEntering(false), 900)
    return () => clearTimeout(timer)
  }, [])
  return <div className="workspace-view home-view" tabIndex={tabIndex} data-entering={entering || undefined}>{children}</div>
}

/** Favourite toggle at the start of every row. */
function starButton(name: string, favorite: boolean, onToggle: () => void) {
  return <button type="button" className="market-favorite row-star" aria-label={`${favorite ? 'Remove' : 'Add'} ${name} ${favorite ? 'from' : 'to'} favorites`}
    aria-pressed={favorite} onClick={onToggle}>
    <motion.span key={favorite ? 'on' : 'off'} initial={favorite ? { scale: 1.45, rotate: -12 } : false} animate={{ scale: 1, rotate: 0 }} transition={springs.pop}><Star filled={favorite}/></motion.span>
  </button>
}

/** Ticker as shown in a row: the contract symbol without its dex prefix, after a dollar sign. */
const ticker = (coin: string) => `$${coin.split(':').at(-1) ?? coin}`

/**
 * A pair reads as its own name (BTC/ETH). A basket reads as its name in capitals, then its tickers;
 * a basket with long and short sides separates them with a slash.
 */
export function rowTitle(strategy: Strategy, pair: boolean) {
  if (pair) return <strong className="strategy-name">{strategy.name}</strong>
  const longs = strategy.legs.filter(leg => leg.side === 1).map(leg => ticker(leg.coin))
  const shorts = strategy.legs.filter(leg => leg.side === -1).map(leg => ticker(leg.coin))
  const tickers = longs.length && shorts.length ? `${longs.join(' ')} / ${shorts.join(' ')}` : [...longs, ...shorts].join(' ')
  return <span className="strategy-title">
    <strong className="strategy-name">{strategy.name.toUpperCase()}</strong>
    <span className="strategy-tickers">({tickers})</span>
  </span>
}

const COLLAPSED_KEY = 'weave:collapsed-sections'
function readCollapsed(): string[] {
  try { const saved = JSON.parse(globalThis.localStorage?.getItem(COLLAPSED_KEY) ?? '[]'); return Array.isArray(saved) ? saved : [] } catch { return [] }
}
function saveCollapsed(key: string, collapsed: boolean) {
  const next = readCollapsed().filter(item => item !== key)
  if (collapsed) next.push(key)
  try { globalThis.localStorage?.setItem(COLLAPSED_KEY, JSON.stringify(next)) } catch { /* the fold is only a view preference */ }
}

/**
 * A library section. With a header, the header is a green row (name, count, chevron) that folds the list away;
 * which sections are folded is remembered between visits.
 */
function LibraryBlock({ foldKey, id, label, count, header, children }: { foldKey: string; id?: string; label: string; count: number; header: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => readCollapsed().includes(foldKey))
  const fold = useMotionTransition(springs.fold)
  function onToggle() { setCollapsed(current => { saveCollapsed(foldKey, !current); return !current }) }
  const bodyId = `${id ?? label.replace(/\W+/g, '-').toLowerCase()}-rows`
  const open = !header || !collapsed
  return <section className="library-section" id={id} aria-label={label} tabIndex={-1}>
    {header && <h2 className="section-heading">
      <button type="button" className="section-line" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="section-name">{label}</span>
        <span className="section-end"><span className="mono section-count">{count}</span>
          <motion.span className="section-caret" aria-hidden="true" initial={false} animate={{ rotate: open ? 0 : -90 }} transition={springs.caret}><ChevronDown/></motion.span></span>
      </button>
    </h2>}
    <motion.div id={bodyId} className="section-body" initial={false} animate={{ height: open ? 'auto' : 0 }} transition={fold}
      aria-hidden={!open} ref={node => { if (node) node.inert = !open }}>
      {children}
    </motion.div>
  </section>
}

/** Per-row options: favorite, reorder within the section, delete. */
function RowMenu({ name, favorite, first, last, onFavorite, onUp, onDown, onDelete }: { name: string; favorite: boolean; first: boolean; last: boolean; onFavorite: () => void; onUp: () => void; onDown: () => void; onDelete: () => void }) {
  return <Popover.Root>
    <Popover.Trigger className="icon-key row-menu-trigger" aria-label={`More for ${name}`}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></svg>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="row-menu" align="end" sideOffset={6}>
        <Popover.Close className="row-menu-item" onClick={onFavorite}>{favorite ? 'Remove from favorites' : 'Add to favorites'}</Popover.Close>
        <Popover.Close className="row-menu-item" onClick={onUp} disabled={first}>Move up</Popover.Close>
        <Popover.Close className="row-menu-item" onClick={onDown} disabled={last}>Move down</Popover.Close>
        <Popover.Close className="row-menu-item row-menu-danger" onClick={onDelete}>Delete</Popover.Close>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

/** Home: each saved basket or pair can be traded now or reopened in Build. */
export function StrategyLibrary({ strategies, activeSection = 'all', chartedId, loadingId = null, prefs, onFavorite, onMove, onDelete, onPreview, onUpdate, onTrade, starters, onTradeStarter, marketStatus = 'ready', onBuild }: Props) {
  const ordered = arrange(strategies.filter(strategy => strategy.origin !== 'preset'), prefs)
  const favorites = new Set(prefs.favorites)
  const block = (key: string, label: string, count: number, header: boolean, children: ReactNode, id?: string) =>
    <LibraryBlock key={key} foldKey={key} id={id} label={label} count={count} header={header}>{children}</LibraryBlock>
  // A starred pair or basket moves to Favorites: it leaves its own list instead of showing twice.
  const notFavorite = (item: { id: string }) => !favorites.has(item.id)
  const savedFavorites = ordered.filter(strategy => favorites.has(strategy.id))
  const starterFavorites = starters.filter(starter => favorites.has(starter.id))
  const retiredFavorites = retiredStarterStrategies.filter(starter => favorites.has(starter.id))
  const baskets = ordered.filter(strategy => !isDirectionalPair(strategy) && notFavorite(strategy))
  const pairs = ordered.filter(strategy => isDirectionalPair(strategy) && notFavorite(strategy))
  const starterPairs = starters.filter(starter => starter.category === 'Pairs' && notFavorite(starter))
  const basketCategories: StarterCategory[] = ['Crypto baskets', 'HIP-3 baskets', 'Mixed baskets', 'Relative baskets']
  function toggleRowFavorite(strategy: Strategy, inFavorites: boolean) {
    onFavorite(strategy)
    if (!inFavorites) {
      // Starring moves the row into Favorites; keep keyboard focus on its star there.
      requestAnimationFrame(() => {
        const moved = Array.from(document.querySelectorAll<HTMLElement>('[data-library-item]'))
          .find(row => row.dataset.libraryItem === strategy.id && row.closest('section[aria-label="Favorites"]'))
        ;(moved?.querySelector<HTMLElement>('.market-favorite') ?? document.querySelector<HTMLElement>('.home-view'))?.focus()
      })
      return
    }
    requestAnimationFrame(() => {
      const rows = document.querySelectorAll<HTMLElement>('[data-library-item]')
      const original = Array.from(rows).find(row => row.dataset.libraryItem === strategy.id && !row.closest('section[aria-label="Favorites"]'))
      const target = original?.querySelector<HTMLElement>('.market-favorite, .strategy-main')
        ?? document.querySelector<HTMLElement>('.library-nav [aria-pressed="true"]')
        ?? document.querySelector<HTMLElement>('.home-view')
      target?.focus()
    })
  }

  function savedRow(strategy: Strategy, index: number, shown: Strategy[], inFavorites = false) {
    const charted = strategy.id === chartedId
    const favorite = favorites.has(strategy.id)
    return <li key={strategy.id} className="strategy-row" data-library-item={strategy.id} data-charted={charted || undefined} data-loading={strategy.id === loadingId || undefined}>
        {starButton(strategy.name, favorite, () => toggleRowFavorite(strategy, inFavorites))}
        <button type="button" className="strategy-main" onClick={() => onPreview(strategy)} aria-pressed={charted}
          aria-label={`Show ${strategy.name} on the chart: ${strategy.legs.map(leg => `${leg.side === 1 ? 'long' : 'short'} ${leg.coin}`).join(', ')}`}>
          {rowTitle(strategy, isDirectionalPair(strategy))}
        </button>
        {charted && <span className="strategy-actions">
          <RowMenu name={strategy.name} favorite={favorite} first={index === 0} last={index === shown.length - 1}
            onFavorite={() => toggleRowFavorite(strategy, inFavorites)} onUp={() => onMove(strategy, shown, -1)} onDown={() => onMove(strategy, shown, 1)} onDelete={() => onDelete(strategy)}/>
          <button type="button" className="row-pill" onClick={() => onUpdate(strategy)} aria-label={`Update ${strategy.name}`}>Update</button>
          <button type="button" className="row-pill row-pill-trade" onClick={() => onTrade(strategy)} aria-label={`Trade ${strategy.name}`}>Trade</button>
        </span>}
      </li>
  }

  function starterRow(starter: StarterStrategy, inFavorites = false) {
    const favorite = favorites.has(starter.id)
    const charted = starter.id === chartedId
    return <li key={starter.id} className="strategy-row starter-row" data-library-item={starter.id} data-charted={charted || undefined} data-loading={starter.id === loadingId || undefined} title={starter.theme}>
      {starButton(starter.name, favorite, () => toggleRowFavorite(starter, inFavorites))}
      <button type="button" className="strategy-main" onClick={() => onPreview(starter)} aria-pressed={charted} aria-label={`Show ${starter.name} on the chart`}>
        {rowTitle(starter, starter.category === 'Pairs')}
      </button>
      {charted && <span className="strategy-actions">
        <button type="button" className="row-pill row-pill-trade" onClick={() => onTradeStarter(starter)} aria-label={`Trade ${starter.name}`}>Trade</button>
      </span>}
    </li>
  }

  function retiredRow(starter: StarterStrategy) {
    return <li key={starter.id} className="strategy-row starter-row" data-library-item={starter.id} title="Retired preset">
      {starButton(starter.name, true, () => toggleRowFavorite(starter, true))}
      <span className="strategy-main">
        {rowTitle(starter, starter.legs.length === 2 && starter.legs[0].side !== starter.legs[1].side)}
        <span className="strategy-meta">Retired</span>
      </span>
    </li>
  }

  function emptySaved(kind: 'pair' | 'basket') {
    return <div className="library-empty">
      <strong>No {kind}s yet</strong>
      <span>{kind === 'pair' ? 'Pairs you build appear here, ready to chart and trade.' : 'Baskets you build appear here. Start with two markets, then add more.'}</span>
      {onBuild && <button type="button" className="row-pill empty-action" onClick={onBuild}>Build a {kind}</button>}
    </div>
  }
  // A starter list is empty while markets load or when they fail to load; say which.
  const noMarkets = marketStatus === 'loading'
    ? <p className="library-empty" role="status">Loading markets…</p>
    : marketStatus === 'error'
      ? <p className="library-empty" role="status">Markets unavailable. Check your connection; retrying.</p>
      : <p className="library-empty">No markets in this list right now.</p>

  function section(label: string, id: string, items: Strategy[], kind: 'pair' | 'basket') {
    return block(id, label, items.length, activeSection === 'all',
      items.length ? <ul className="strategy-list">{items.map((strategy, index) => savedRow(strategy, index, items))}</ul> : emptySaved(kind), id)
  }

  const favoriteCount = savedFavorites.length + starterFavorites.length + retiredFavorites.length
  return <HomeView tabIndex={-1}>
    {(activeSection === 'all' || activeSection === 'favorites') && block('library-favorites', 'Favorites', favoriteCount, activeSection === 'all',
      favoriteCount
        ? <ul className="strategy-list">{savedFavorites.map((strategy, index) => savedRow(strategy, index, savedFavorites, true))}{starterFavorites.map(starter => starterRow(starter, true))}{retiredFavorites.map(retiredRow)}</ul>
        : <p className="library-empty">Star a pair or basket to keep it here.</p>, 'library-favorites')}
    {(activeSection === 'all' || activeSection === 'my-pairs') && section('My pairs', 'library-my-pairs', pairs, 'pair')}
    {(activeSection === 'all' || activeSection === 'my-baskets') && section('My baskets', 'library-my-baskets', baskets, 'basket')}
    {(activeSection === 'all' || activeSection === 'pairs') && block('library-pairs', 'Pairs', starterPairs.length, activeSection === 'all',
      starterPairs.length ? <ul className="strategy-list">{starterPairs.map(starter => starterRow(starter))}</ul> : noMarkets, 'library-pairs')}
    {(activeSection === 'all' || activeSection === 'baskets') && <div className="library-group" id="library-baskets" role="group" aria-label="Baskets" tabIndex={-1}>
    {basketCategories.map(category => {
        const available = starters.filter(starter => starter.category === category && notFavorite(starter))
        return block(category, category, available.length, true,
          available.length ? <ul className="strategy-list">{available.map(starter => starterRow(starter))}</ul> : noMarkets)
    })}
    </div>}
  </HomeView>
}
