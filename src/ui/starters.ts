import type { Market, Strategy, StrategyLeg } from '../core/engine'

export type StarterCategory = 'Pairs' | 'Crypto baskets' | 'HIP-3 baskets' | 'Mixed baskets' | 'Relative baskets'
export type StarterStrategy = Strategy & { category: StarterCategory; theme: string }

type Definition = { id: string; name: string; category: StarterCategory; theme: string; legs: StrategyLeg[] }
const pair = (id: string, name: string, long: string, short: string, theme: string): Definition => ({
  id, name, category: 'Pairs', theme,
  legs: [{ coin: long, side: 1, weight: 0.5 }, { coin: short, side: -1, weight: 0.5 }],
})
const basket = (id: string, name: string, category: Exclude<StarterCategory, 'Pairs'>, theme: string,
  longs: string[], shorts: string[]): Definition => ({
  id, name, category, theme,
  legs: [...longs.map(coin => ({ coin, side: 1 as const, weight: 0.5 / longs.length })),
    ...shorts.map(coin => ({ coin, side: -1 as const, weight: 0.5 / shorts.length }))],
})
const themeBasket = (id: string, name: string, category: 'Crypto baskets' | 'HIP-3 baskets' | 'Mixed baskets', coins: string[]): Definition => ({
  id: `theme-${id}`, name, category, theme: coins.map(coin => coin.split(':').at(-1)).join(' · '),
  legs: coins.map(coin => ({ coin, side: 1, weight: 1 / coins.length })),
})

const definitions: Definition[] = [
  pair('btc-eth', 'BTC/ETH', 'BTC', 'ETH', 'Majors'),
  pair('btc-sol', 'BTC/SOL', 'BTC', 'SOL', 'L1 beta'),
  pair('eth-sol', 'ETH/SOL', 'ETH', 'SOL', 'L1 beta'),
  pair('sol-sui', 'SOL/SUI', 'SOL', 'SUI', 'L1 networks'),
  pair('sol-near', 'SOL/NEAR', 'SOL', 'NEAR', 'L1 networks'),
  pair('hype-btc', 'HYPE/BTC', 'HYPE', 'BTC', 'Exchange vs benchmark'),
  pair('hype-lit', 'HYPE/LIT', 'HYPE', 'LIT', 'Perp venues'),
  pair('zec-xmr', 'ZEC/XMR', 'ZEC', 'XMR', 'Privacy assets'),
  pair('zec-btc', 'ZEC/BTC', 'ZEC', 'BTC', 'Privacy / benchmark'),
  pair('aave-uni', 'AAVE/UNI', 'AAVE', 'UNI', 'Lending / exchange'),
  pair('uni-crv', 'UNI/CRV', 'UNI', 'CRV', 'Decentralized exchanges'),
  pair('link-zro', 'LINK/ZRO', 'LINK', 'ZRO', 'Crypto infrastructure'),
  pair('vvv-tao', 'VVV/TAO', 'VVV', 'TAO', 'AI networks'),
  pair('prl-btc', 'PRL/BTC', 'io:PRL', 'BTC', 'Pearl PoW / Bitcoin'),
  pair('prl-tao', 'PRL/TAO', 'io:PRL', 'TAO', 'AI compute networks'),
  pair('hype-sol', 'HYPE/SOL', 'HYPE', 'SOL', 'Exchange / high-beta L1'),
  pair('hype-bnb', 'HYPE/BNB', 'HYPE', 'BNB', 'Exchange tokens'),
  pair('arb-op', 'ARB/OP', 'ARB', 'OP', 'Layer 2'),

  pair('xyz100-sp500', 'XYZ100/SP500', 'xyz:XYZ100', 'xyz:SP500', 'US growth / broad index'),
  pair('nvda-amd', 'NVDA/AMD', 'xyz:NVDA', 'xyz:AMD', 'Compute chips'),
  pair('googl-meta', 'GOOGL/META', 'xyz:GOOGL', 'xyz:META', 'Advertising platforms'),
  pair('gold-silver', 'GOLD/SILVER', 'xyz:GOLD', 'xyz:SILVER', 'Precious metals'),
  pair('brent-cl', 'BRENTOIL/CL', 'xyz:BRENTOIL', 'xyz:CL', 'Brent / WTI'),
  pair('crwv-nbis', 'CRWV/NBIS', 'xyz:CRWV', 'xyz:NBIS', 'AI cloud'),
  pair('coin-hood', 'COIN/HOOD', 'xyz:COIN', 'xyz:HOOD', 'Trading platforms'),
  pair('tsla-xyz100', 'TSLA/XYZ100', 'xyz:TSLA', 'xyz:XYZ100', 'Single stock / Nasdaq'),
  pair('pltr-xyz100', 'PLTR/XYZ100', 'xyz:PLTR', 'xyz:XYZ100', 'AI software / Nasdaq'),
  pair('smh-xyz100', 'SMH/XYZ100', 'xyz:SMH', 'xyz:XYZ100', 'Semis / Nasdaq'),
  pair('xle-sp500', 'XLE/SP500', 'xyz:XLE', 'xyz:SP500', 'Energy / market'),
  pair('nvda-avgo', 'NVDA/AVGO', 'xyz:NVDA', 'xyz:AVGO', 'GPU / custom silicon'),
  pair('skhx-smsn', 'SKHX/SMSN', 'xyz:SKHX', 'xyz:SMSN', 'Korean memory'),
  pair('crcl-coin', 'CRCL/COIN', 'xyz:CRCL', 'xyz:COIN', 'Stablecoin issuer / exchange'),
  pair('ewy-ewj', 'EWY/EWJ', 'xyz:EWY', 'xyz:EWJ', 'Korea / Japan'),
  pair('copper-gold', 'COPPER/GOLD', 'xyz:COPPER', 'xyz:GOLD', 'Growth / haven'),
  pair('platinum-gold', 'PLATINUM/GOLD', 'xyz:PLATINUM', 'xyz:GOLD', 'Industrial / monetary metal'),

  pair('mstr-btc', 'MSTR/BTC', 'xyz:MSTR', 'BTC', 'Treasury equity / Bitcoin'),
  pair('btc-gold', 'BTC/GOLD', 'BTC', 'xyz:GOLD', 'Digital / physical gold'),
  pair('hype-coin', 'HYPE/COIN', 'HYPE', 'xyz:COIN', 'Crypto venue / equity'),

  themeBasket('crypto-perp-dex', 'Perp DEX', 'Crypto baskets', ['HYPE', 'LIT']),
  themeBasket('crypto-privacy', 'Privacy', 'Crypto baskets', ['ZEC', 'XMR']),
  themeBasket('crypto-defi', 'DeFi', 'Crypto baskets', ['AAVE', 'UNI', 'ENA', 'CRV']),
  themeBasket('crypto-infrastructure', 'Infrastructure', 'Crypto baskets', ['LINK', 'ZRO']),
  themeBasket('crypto-layer-1', 'Layer 1', 'Crypto baskets', ['ETH', 'SOL', 'NEAR', 'SUI', 'AVAX']),
  themeBasket('crypto-ai', 'AI crypto', 'Crypto baskets', ['VVV', 'TAO', 'io:PRL']),
  themeBasket('crypto-memecoins', 'Memecoins', 'Crypto baskets', ['DOGE', 'kPEPE', 'FARTCOIN']),
  themeBasket('crypto-majors', 'Crypto majors', 'Crypto baskets', ['BTC', 'ETH', 'SOL']),
  themeBasket('crypto-payments', 'Payments / legacy L1', 'Crypto baskets', ['XRP', 'LTC', 'BCH']),

  themeBasket('hip3-megacaps', 'US megacaps', 'HIP-3 baskets', ['xyz:AAPL', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:META', 'xyz:AMZN']),
  themeBasket('hip3-semiconductors', 'Semiconductors', 'HIP-3 baskets', ['xyz:NVDA', 'xyz:AMD', 'xyz:TSM', 'xyz:MU']),
  themeBasket('hip3-ai-cloud', 'AI cloud', 'HIP-3 baskets', ['xyz:CRWV', 'xyz:NBIS', 'xyz:MSFT', 'xyz:AMZN']),
  themeBasket('hip3-ad-platforms', 'Ad platforms', 'HIP-3 baskets', ['xyz:GOOGL', 'xyz:META']),
  themeBasket('hip3-crypto-equities', 'Crypto equities', 'HIP-3 baskets', ['xyz:COIN', 'xyz:HOOD', 'xyz:MSTR']),
  themeBasket('hip3-precious-metals', 'Precious metals', 'HIP-3 baskets', ['xyz:GOLD', 'xyz:SILVER']),
  themeBasket('hip3-oil', 'Oil', 'HIP-3 baskets', ['xyz:CL', 'xyz:BRENTOIL']),
  themeBasket('hip3-us-indices', 'US indices', 'HIP-3 baskets', ['xyz:XYZ100', 'xyz:SP500']),
  themeBasket('hip3-mag7', 'Magnificent 7', 'HIP-3 baskets', ['xyz:AAPL', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:AMZN', 'xyz:META', 'xyz:NVDA', 'xyz:TSLA']),
  themeBasket('hip3-memory', 'Memory', 'HIP-3 baskets', ['xyz:MU', 'xyz:SKHX', 'xyz:SMSN']),
  themeBasket('hip3-energy', 'Energy', 'HIP-3 baskets', ['xyz:CL', 'xyz:BRENTOIL', 'xyz:NATGAS', 'xyz:XLE']),

  themeBasket('mixed-crypto-venues', 'Crypto trading venues', 'Mixed baskets', ['HYPE', 'LIT', 'xyz:COIN', 'xyz:HOOD']),
  themeBasket('mixed-ai-compute', 'AI compute', 'Mixed baskets', ['VVV', 'TAO', 'xyz:NVDA', 'xyz:AMD']),

  basket('crypto-majors-alt-l1', 'Majors / alt L1', 'Relative baskets', 'BTC + ETH / SOL + NEAR + SUI', ['BTC', 'ETH'], ['SOL', 'NEAR', 'SUI']),
  basket('crypto-perp-dex-majors', 'Perp DEX / majors', 'Relative baskets', 'Trading venues / BTC + ETH', ['HYPE', 'LIT'], ['BTC', 'ETH']),
  basket('crypto-privacy-majors', 'Privacy / majors', 'Relative baskets', 'ZEC + XMR / BTC + ETH', ['ZEC', 'XMR'], ['BTC', 'ETH']),
  basket('crypto-defi-majors', 'DeFi / majors', 'Relative baskets', 'AAVE + UNI + ENA / BTC + ETH', ['AAVE', 'UNI', 'ENA'], ['BTC', 'ETH']),
  basket('crypto-infra-majors', 'Infra / majors', 'Relative baskets', 'LINK + ZRO / BTC + ETH', ['LINK', 'ZRO'], ['BTC', 'ETH']),
  basket('crypto-ai-core-majors', 'AI crypto / majors', 'Relative baskets', 'VVV + TAO / BTC + ETH', ['VVV', 'TAO'], ['BTC', 'ETH']),
  basket('crypto-memes-majors', 'Memes / majors', 'Relative baskets', 'DOGE + kPEPE + FARTCOIN / BTC + ETH', ['DOGE', 'kPEPE', 'FARTCOIN'], ['BTC', 'ETH']),
  basket('crypto-perp-dex-defi', 'Perp DEX / DeFi', 'Relative baskets', 'HYPE + LIT / AAVE + UNI', ['HYPE', 'LIT'], ['AAVE', 'UNI']),
  basket('crypto-alt-l1-rotation', 'Alt L1 rotation', 'Relative baskets', 'SOL + NEAR / SUI + AVAX', ['SOL', 'NEAR'], ['SUI', 'AVAX']),
  basket('crypto-l2-eth', 'L2 / ETH', 'Relative baskets', 'ARB + OP + STRK / ETH', ['ARB', 'OP', 'STRK'], ['ETH']),
  basket('crypto-sol-eco-sol', 'SOL ecosystem / SOL', 'Relative baskets', 'JUP + JTO + PYTH / SOL', ['JUP', 'JTO', 'PYTH'], ['SOL']),

  basket('hip3-ai-compute-platforms', 'AI compute / platforms', 'Relative baskets', 'NVDA + AMD / MSFT + GOOGL', ['xyz:NVDA', 'xyz:AMD'], ['xyz:MSFT', 'xyz:GOOGL']),
  basket('hip3-megacap-market', 'Mega-cap / market', 'Relative baskets', 'US platforms / SP500', ['xyz:AAPL', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:META'], ['xyz:SP500']),
  basket('hip3-metals-oil', 'Metals / oil', 'Relative baskets', 'Precious metals / crude', ['xyz:GOLD', 'xyz:SILVER'], ['xyz:CL', 'xyz:BRENTOIL']),
  basket('hip3-ai-cloud-hyperscalers', 'AI cloud / hyperscalers', 'Relative baskets', 'CRWV + NBIS / MSFT + AMZN', ['xyz:CRWV', 'xyz:NBIS'], ['xyz:MSFT', 'xyz:AMZN']),
  basket('hip3-chip-supply-designers', 'Chip supply / designers', 'Relative baskets', 'TSM + MU / NVDA + AMD', ['xyz:TSM', 'xyz:MU'], ['xyz:NVDA', 'xyz:AMD']),
  basket('hip3-advertising-cloud', 'Advertising / cloud', 'Relative baskets', 'GOOGL + META / MSFT + ORCL', ['xyz:GOOGL', 'xyz:META'], ['xyz:MSFT', 'xyz:ORCL']),
  basket('hip3-crypto-equities-market', 'Crypto equities / market', 'Relative baskets', 'COIN + HOOD + MSTR / SP500', ['xyz:COIN', 'xyz:HOOD', 'xyz:MSTR'], ['xyz:SP500']),
  basket('hip3-mag7-sp500', 'Mag7 / SP500', 'Relative baskets', 'Mag7 / broad index', ['xyz:AAPL', 'xyz:MSFT', 'xyz:GOOGL', 'xyz:AMZN', 'xyz:META', 'xyz:NVDA', 'xyz:TSLA'], ['xyz:SP500']),
  basket('hip3-semis-nasdaq', 'Semis / Nasdaq', 'Relative baskets', 'NVDA + AMD + AVGO + TSM / XYZ100', ['xyz:NVDA', 'xyz:AMD', 'xyz:AVGO', 'xyz:TSM'], ['xyz:XYZ100']),

  basket('mixed-ai-crypto-semis', 'AI crypto / semis', 'Relative baskets', 'VVV + TAO / NVDA + AMD', ['VVV', 'TAO'], ['xyz:NVDA', 'xyz:AMD']),
  basket('mixed-crypto-venues-equities', 'Crypto venues / equities', 'Relative baskets', 'HYPE + LIT / COIN + HOOD', ['HYPE', 'LIT'], ['xyz:COIN', 'xyz:HOOD']),
  basket('mixed-defi-fintech', 'DeFi / fintech', 'Relative baskets', 'AAVE + UNI / COIN + HOOD', ['AAVE', 'UNI'], ['xyz:COIN', 'xyz:HOOD']),
  basket('mixed-crypto-majors-us-indices', 'Crypto majors / US indices', 'Relative baskets', 'BTC + ETH / XYZ100 + SP500', ['BTC', 'ETH'], ['xyz:XYZ100', 'xyz:SP500']),
  basket('mixed-crypto-equities-btc', 'Crypto equities / BTC', 'Relative baskets', 'COIN + HOOD + MSTR / BTC', ['xyz:COIN', 'xyz:HOOD', 'xyz:MSTR'], ['BTC']),
]

/** Previously bookmarked templates without a sound replacement. Shown only in Favorites. */
export const retiredStarterStrategies: StarterStrategy[] = [
  pair('tao-render', 'TAO/RENDER', 'TAO', 'RENDER', 'Retired preset'),
  pair('nvda-tsla', 'NVDA/TSLA', 'xyz:NVDA', 'xyz:TSLA', 'Retired preset'),
  basket('crypto-majors-beta', 'Majors / beta', 'Crypto baskets', 'Retired preset', ['BTC', 'ETH'], ['SOL', 'HYPE']),
  basket('crypto-ai-majors', 'AI crypto / majors', 'Crypto baskets', 'Retired preset', ['TAO', 'RENDER'], ['BTC', 'ETH']),
  basket('hip3-equities-semis', 'Equities / semis', 'HIP-3 baskets', 'Retired preset', ['xyz:AAPL', 'xyz:TSLA'], ['xyz:NVDA', 'xyz:AMD']),
  basket('hip3-semis-equities', 'Semis / equities', 'HIP-3 baskets', 'Retired preset', ['xyz:NVDA', 'xyz:AMD'], ['xyz:AAPL', 'xyz:TSLA']),
  basket('mixed-ai', 'AI crypto / semis', 'Mixed baskets', 'Retired preset', ['TAO', 'RENDER'], ['xyz:NVDA', 'xyz:AMD']),
  basket('mixed-pearl', 'Pearl + HYPE / BTC + NVDA', 'Mixed baskets', 'Retired preset', ['io:PRL', 'HYPE'], ['BTC', 'xyz:NVDA']),
].map(row => ({ ...row, id: `starter-${row.id}`, version: 1 }))

/** Templates are visible only when every leg is in the current live market list. */
export function starterStrategies(markets: Market[]): StarterStrategy[] {
  const available = new Set(markets.map(market => market.name))
  return definitions.filter(row => row.legs.every(leg => available.has(leg.coin)))
    .map(row => ({ ...row, id: `starter-${row.id}`, version: 1, legs: row.legs.map(leg => ({ ...leg })) }))
}
