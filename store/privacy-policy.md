# WEAVE privacy policy

Effective 7 December 2026.

WEAVE is a Chrome extension for building, charting and trading pairs and baskets of perpetual futures on Hyperliquid. This policy explains what data WEAVE handles and where it goes.

## The short version

WEAVE has no server, no account, no analytics and no tracking. The developer receives none of your data. Everything WEAVE stores stays in your browser, and the only service it talks to is Hyperliquid.

## What WEAVE stores on your device

- **Your pairs and baskets**, their versions, and a journal of the orders you placed through WEAVE. These are kept in the extension's IndexedDB.
- **Your preferences**: starred markets, pairs and baskets, their list order, which sections are folded, and the toolbar icon's light or dark variant. These are kept in extension storage.
- **The public address of the trading key** you authorized, with your wallet address and the date, so the Account tab can show and revoke it.

## What WEAVE keeps only in memory

When you enable trading, WEAVE creates a separate trading key (an "API wallet" in Hyperliquid's terms) and asks your wallet to approve it. The key's private part lives only in the extension's memory, is never written to disk and is never sent anywhere. Chrome can discard that memory at any time; WEAVE then asks you to authorize again.

WEAVE never asks for your seed phrase or your main wallet's private key.

## What WEAVE sends, and to whom

WEAVE communicates only with Hyperliquid:

- `api.hyperliquid.xyz`, Hyperliquid's public API, to read markets, prices and candles, to read your wallet's positions, orders and fills, and to send the orders and approvals you confirm. As on any blockchain exchange, your wallet address and your trades are public on Hyperliquid.
- `app.hyperliquid.xyz`, the Hyperliquid web app, where WEAVE displays your selected pair or basket on the existing chart, asks your wallet to sign approvals, and loads market logos.

Hyperliquid's own privacy policy and terms govern what Hyperliquid does with these requests.

## Fees

WEAVE charges a builder fee of 0.033% of the filled value of the market orders it sends. The fee is collected through Hyperliquid's builder-code system and paid to the developer's builder address `0x514c71bb087b8c355232627f3992cabc79043eb6`. Like every Hyperliquid trade, these fee payments are public on Hyperliquid. The developer sees no other information about you.

## Exports and links

- **Export recovery JSON** and **Export redacted diagnostics** save a file to your computer. Nothing is uploaded. Neither file contains signing keys.
- The **Follow on X** and **Join Telegram group** links open those sites only when you click them.

## Sharing and sale

The developer does not collect, sell, rent or share your data, and does not use it for advertising, creditworthiness or lending.

## Deleting your data

Remove WEAVE from `chrome://extensions` to delete everything it stored. Removing the extension does not revoke a trading key on Hyperliquid or close positions: use **Revoke agent** in the Account tab first, and manage your positions on Hyperliquid.

## Changes

Any change to this policy will be published at this address with a new effective date.

## Contact

Questions about this policy: louis@rightclcksaveas.com.
