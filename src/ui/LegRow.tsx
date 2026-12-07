import type { Market, StrategyLeg } from '../core/engine'
import { Close } from './components/Icons'
import { MarketPicker } from './components/MarketPicker'
import { Segmented } from './components/Segmented'
import { SliderRow } from './components/SliderRow'
import { fixed } from './format'

interface Props { leg: StrategyLeg; index: number; markets: Market[]; taken: Set<string>; favorites: string[]; onFavorite: (coin: string) => void; canRemove: boolean; onChange: (patch: Partial<StrategyLeg>) => void; onRemove: () => void }

const sides = [{ value: 'long', label: 'Long', tone: 'long' }, { value: 'short', label: 'Short', tone: 'short' }] as const

/** One basket leg: market + side on the first row, weight slider below. */
export function LegRow({ leg, index, markets, taken, favorites, onFavorite, canRemove, onChange, onRemove }: Props) {
  const side = leg.side === 1 ? 'long' : 'short'
  const name = `Leg ${index + 1}, ${leg.coin}`
  return <div className="leg" role="group" aria-label={name}>
    <div className="row leg-head">
      <MarketPicker value={leg.coin} markets={markets} taken={taken} favorites={favorites} onFavorite={onFavorite} label={`Leg ${index + 1} market`} onChange={coin => onChange({ coin })}/>
      <Segmented label={`${leg.coin} side`} value={side} options={[...sides]} onChange={v => onChange({ side: v === 'long' ? 1 : -1 })}/>
      <button type="button" className="icon-button" aria-label={`Remove ${leg.coin}`} disabled={!canRemove} onClick={onRemove}><Close/></button>
    </div>
    <SliderRow compact label="Weight" accessibleLabel={`${leg.coin} weight`} tone={side} min={0} max={100} step={1} precision={2}
      value={Number(leg.weight) || 0} onChange={weight => onChange({ weight })} display={`${fixed(Number(leg.weight) || 0)}%`} valueText={`${fixed(Number(leg.weight) || 0)} percent`}/>
  </div>
}
