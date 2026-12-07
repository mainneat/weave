import { useState } from 'react'

interface Props { coin: string; size?: 'small' | 'normal' }

/** Hyperliquid's public coin artwork, with a local symbol fallback. */
export function AssetIcon({ coin, size = 'normal' }: Props) {
  const [image, setImage] = useState({ coin: '', index: 0, loaded: false })
  const symbol = coin.split(':').at(-1) || coin
  const candidates = coin.includes(':') ? [coin, symbol] : [coin]
  const index = image.coin === coin ? image.index : 0
  const loaded = image.coin === coin && image.loaded
  const initials = symbol.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?'

  return <span className={`asset-icon asset-icon-${size}`} aria-hidden="true">
    <span className="asset-fallback">{initials}</span>
    {index < candidates.length && <img src={`https://app.hyperliquid.xyz/coins/${encodeURIComponent(candidates[index]).replaceAll('%3A', ':')}.svg`} alt="" loading="lazy" decoding="async" draggable={false}
      data-loaded={loaded || undefined}
      onLoad={() => setImage({ coin, index, loaded: true })}
      onError={() => setImage({ coin, index: index + 1, loaded: false })}/>}
  </span>
}

/** "Long" in green or "Short" in red, then the coin's logo and name. */
export function AssetLabel({ coin, prefix }: { coin: string; prefix?: 'Long' | 'Short' }) {
  return <span className="asset-label">
    {prefix && <span className="asset-side" data-side={prefix.toLowerCase()}>{prefix}</span>}
    <AssetIcon coin={coin} size="small"/><span>{coin}</span>
  </span>
}
