import { Children } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Strategy } from '../src/core/engine'
import { TradeDialog } from '../src/ui/TradeDialog'
import { SegmentedRow } from '../src/ui/components/Segmented'

const thematic: Strategy = { id: 'privacy', version: 1, name: 'Privacy', legs: [
  { coin: 'ZEC', side: 1, weight: 0.5 }, { coin: 'XMR', side: 1, weight: 0.5 },
] }
const relative: Strategy = { ...thematic, legs: [{ ...thematic.legs[0] }, { ...thematic.legs[1], side: -1 }] }

const findDirection = (node: any): any => node?.type === SegmentedRow && node.props?.label === 'Basket direction'
  ? node : Children.toArray(node?.props?.children).map(findDirection).find(Boolean)

function props(strategy: Strategy, onBasketSide = vi.fn()) {
  return { strategy, account: '', busy: false, error: '', review: null, mode: 'market' as const,
    exposure: 1000, slippage: 0.5, minutes: 30, randomize: false, leverage: 5, maxLeverage: 5,
    legMaxLeverage: {}, legIsolated: {}, onLeverage: () => {}, onMode: () => {}, onExposure: () => {},
    onSlippage: () => {}, onMinutes: () => {}, onRandomize: () => {}, onSwapSides: () => {}, onBasketSide,
    onEnable: () => {}, onReview: () => {}, onBack: () => {}, onConfirm: () => {}, onClose: () => {} }
}

describe('Trade dialog basket direction', () => {
  it('lets the user short a thematic basket in one choice', () => {
    const onBasketSide = vi.fn()
    const direction = findDirection(TradeDialog(props(thematic, onBasketSide)))
    expect(direction).toBeTruthy()
    expect(direction.props.value).toBe('long')
    expect(direction.props.options.map((option: { label: string }) => option.label)).toEqual(['Long basket', 'Short basket'])
    direction.props.onChange('short')
    expect(onBasketSide).toHaveBeenCalledWith(-1)
  })
  it('does not offer a whole-basket direction for a relative pair', () => {
    expect(findDirection(TradeDialog(props(relative)))).toBeUndefined()
  })
  it('shows Short basket when every saved constituent is short', () => {
    const short = { ...thematic, legs: thematic.legs.map(leg => ({ ...leg, side: -1 as const })) }
    expect(findDirection(TradeDialog(props(short))).props.value).toBe('short')
  })
})
