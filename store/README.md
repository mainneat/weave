# Chrome Web Store submission

Everything to paste into the Chrome Web Store Developer Dashboard for WEAVE, in the order the dashboard asks for it.

**Upload:** `WEAVE-load-unpacked.zip` at the repository root, built by `npm run package`. Its manifest sits at the root of the zip, and it holds no source maps or source files.

## Store listing

**Name:** WEAVE

**Summary** (132 characters at most):

> Build pairs and baskets of perpetual futures, see their synthetic price on the chart, and trade every leg in one reviewed batch.

**Description:**

```
WEAVE turns the Hyperliquid web app into a pairs and baskets workstation. It opens in Chrome's side panel next to app.hyperliquid.xyz.

BUILD
• Pairs (long one perp, short another) and baskets of 2 to 8 perps, across native and HIP-3 markets.
• Long legs are listed above short legs. Set each weight with a slider, or split the weights evenly in one tap.
• Ready-made pairs and themed baskets to start from, and favorites to keep the ones you watch at the top.

CHART
• Click a pair or basket and its synthetic price appears on the chart you already use, with its 24h change and combined 24h volume.

TRADE
• One sheet for size, leverage and slippage. Every leg runs at the same share of its own maximum leverage.
• Market orders (a batch of limit IOC orders, one per leg) or a native TWAP for each leg.
• Before anything is signed, a review shows the exact size, limit price, leverage, margin and fees for every leg.
• Positions groups your fills by strategy and tracks running TWAPs.

FEES
WEAVE charges a builder fee of 0.033% of the filled value of the market (IOC) orders it sends. That is $0.33 per $1,000 filled. The fee is collected by Hyperliquid's builder-code system and paid to the developer's builder address 0x514c71bb087b8c355232627f3992cabc79043eb6. You approve this maximum rate once in your wallet before your first market order, and every order review shows the fee. Native TWAP orders carry no builder fee. Hyperliquid's own trading fees apply as usual.

SECURITY
• WEAVE never asks for your seed phrase or your main wallet's private key.
• You authorize a separate trading key (an "API wallet" in Hyperliquid's terms) with one wallet signature. That key lives only in the extension's memory and is never written to disk or sent anywhere. You can revoke it at any time from the Account tab.
• WEAVE has no server. It talks only to Hyperliquid.

IMPORTANT
• Orders are placed on Hyperliquid mainnet and use real funds. Trading perpetual futures with leverage can lose more than you expect. Start with small amounts.
• A pair or basket is something WEAVE keeps track of for you. On Hyperliquid itself, each leg is an ordinary position in its own market.
• WEAVE is an independent tool. It is not made by, endorsed by or affiliated with Hyperliquid or the Hyper Foundation. "Hyperliquid" is named only to say which exchange WEAVE works with.
```

**Category:** Productivity → Tools

**Language:** English

**Images** (in `store/images/`):

| Dashboard field | File | Size |
|---|---|---|
| Store icon | `store-icon-128.png` | 128×128 |
| Screenshots (in this order) | `screenshot-1-library.png` … `screenshot-5-markets.png` | 1280×800 |
| Small promo tile | `promo-small-440x280.png` | 440×280 |

The screenshots show the real side panel built from this repository. The wallet, chart response and order plan in them are demo data. They show no Hyperliquid logo and no Hyperliquid page.

## Privacy tab

**Single purpose:**

> WEAVE lets a Hyperliquid user build pairs and baskets of perpetual futures, view their synthetic price on Hyperliquid's chart, and place and track the orders for every leg from Chrome's side panel.

**Permission justifications:**

| Permission | Justification to paste |
|---|---|
| `sidePanel` | WEAVE's whole interface is a side panel that stays open beside the Hyperliquid web app while the user trades. |
| `storage` | Saves the user's settings on their own device: starred markets, pairs and baskets, their list order, the light or dark toolbar icon, and the public address of the authorized trading key so the Account tab can show and revoke it. |
| `scripting` | After WEAVE is installed or updated, it re-injects its content script into Hyperliquid tabs that are already open, so the chart integration works without asking the user to reload the page. It only targets app.hyperliquid.xyz. |
| Host `https://app.hyperliquid.xyz/*` | Content scripts on the Hyperliquid web app draw the selected pair or basket on the page's existing chart and header, and ask the user's wallet on that page to sign the trading-key and builder-fee approvals. |
| Host `https://api.hyperliquid.xyz/*` | Hyperliquid's public API: market lists and prices, candles for the synthetic chart, the user's positions, orders and fills, and the signed orders the user confirms. |

**Remote code:** No, I am not using remote code. All JavaScript ships in the package; the extension pages' content security policy is `script-src 'self'`.

**Data usage**, the boxes to tick:

| Category | Collected? | Why |
|---|---|---|
| Personally identifiable information | No | |
| Health information | No | |
| Financial and payment information | **Yes** | The wallet address, positions, orders and fills are read from Hyperliquid and orders are sent to Hyperliquid, to show and execute the user's trades. They stay on the device and go only to Hyperliquid. |
| Authentication information | **Yes** | The trading key the user authorizes is held in the extension's memory to sign the orders the user confirms. It is never stored on disk or transmitted. |
| Personal communications | No | |
| Location | No | |
| Web history | No | |
| User activity | No | |
| Website content | **Yes** | The content scripts read and change the Hyperliquid web app's chart and header to display the selected pair or basket. |

Tick all three certifications: the data is not sold to third parties, not used or transferred for purposes unrelated to the single purpose, and not used to determine creditworthiness or for lending.

**Privacy policy URL:** https://mainneat.github.io/weave/privacy.html

**Homepage URL:** https://mainneat.github.io/weave/

**Support URL:** https://github.com/mainneat/weave/issues

## Before you submit

- [ ] Distribution: public or unlisted. Unlisted keeps the listing out of search but still gives automatic updates.
