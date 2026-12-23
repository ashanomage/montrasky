# Data, privacy and limits

Montra Sky is a map of public on-chain activity on Elysium, with an optional wallet connection for trading Montra composites. There is no account, no email, no analytics and no API key.

## What the site reads

| Source | Used for |
| --- | --- |
| `https://api.montramarkets.xyz` | tokens, live holdings, swaps, realized P/L inputs, composites list, composite activity, buyback data and stats |
| `https://rpc.montramarkets.xyz` | Elysium RPC: on-chain quotes, balances, contract reads, transaction simulation and receipts |
| Sky API on `montrasky.online/api` (`VITE_SKY_API` overrides it) | the indexed star set, wallet traces, bubble maps, live feed, observatory, search, composite x-ray and holder overlap |
| `/data/...` | the star chunks and metadata the browser draws |
| `/api/img` | the logo proxy for images whose hosts block cross-origin reads |

Sky API endpoints served by `server/api.mjs`:

`/api/health`, `/api/live`, `/api/world`, `/api/composites`, `/api/search`, `/api/whales`, `/api/star/:ver/:index`, `/api/wallet/:address`, `/api/bubble/:address`, `/api/similar/:address`, `/api/xray/:address`, `/api/overlap?a=&b=`. All of them are read-only and return public chain data.

Sky API requests that take wallet or token addresses send the public address in the URL. Nothing is attached to an identity.

## What is stored

| Place | What | Public |
| --- | --- | --- |
| Browser localStorage | `sky.wallet` (the id of the last wallet provider), `sky.limit` (the visitor's price limit for trades, 5% by default), `sx.intro` (whether the composites explainer was dismissed) | No, stays on the device |
| Sky server | `sky.db` (SQLite): public launches, swaps, token balances and transfers indexed from Elysium logs, plus cached public on-chain facts | Public chain data only |
| Sky server files | `data/<ver>/meta.json`, `s*.bin` (star file snapshots), `cache/bubble/*.json` (precomputed bubble maps), `cache/composites.json` (composite cards, live tape and detected arbitrage transactions) | Public chain data only |
| Logo proxy | Nothing on disk. Images are cached in memory for a day. | No |
| Rate limiter | A short-lived in-memory counter keyed by request IP (240 weighted requests per window); it is never written to disk or the database. | No |
| Host | Standard request logs may exist under the hosting provider's own policy. The app does not write them. | No |

The repository contains no database, no star snapshots, no API data and no browser storage. It contains the code, the contract source, the public router address and screenshots.

## Wallet and trading

- Montra Sky never holds funds or keys. Every transaction is built in the browser, simulated first, and signed in the visitor's own wallet.
- The visitor's wallet address and balance are read from the chain and Montra's public API. The Sky server never receives a private key, seed phrase or signature.
- Approvals are for the exact amount, never unlimited. Every trade has a price limit (1%, 3%, 5%, 10% or a custom 0.1% to 50%, 5% by default) and a deadline. A trade that would move past the limit stops and costs only gas.
- Browser wallets are found with EIP-6963. WalletConnect is supported by the code but needs a Reown project ID in `public/sextant.json` (`"wc"`) or `VITE_WC` at build time. No project ID is committed to this repository, and WalletConnect is not offered on the live site until one is configured.
- Stored wallet provider ids are local to the browser and are removed when the visitor disconnects.

## How wallets are linked

Wallet traces, bubble maps, composite x-rays and similar-wallet scores are built from public Elysium Transfer logs.

- A link means two wallets sent tokens to each other directly, or through one quiet in-between wallet. It is labelled **linked by transfers**, never "same owner".
- A link is never proof that two wallets share an owner. A wallet can be a person, a contract, a router, a custodian or a market maker.
- EIP-7702 delegated wallets (code starting `0xef0100`) are treated as wallets, not contracts.
- Native HYPE transfers are not indexed. Token transfers, launches and swaps are indexed.
- Holder overlap and similar-wallet scores are holding overlaps, not identity signals.

## Indexer coverage

- The indexer reads Elysium logs in 10,000 block windows: launches from the factory, tokens that traded from PoolManager Swap events, then those tokens' Transfer logs in batches.
- Big communities are checked every window so wallet-to-wallet sends of major tokens are not missed. `server/deep.mjs` can finish the largest communities first.
- The live tail follows the chain head for buys, sells and sends. The full backfill has finished on the live server (about 13 million transfers at the time of writing).
- The host's star set refreshes every 30 minutes; the API keeps previous star sets so older star links still resolve. The Cloudflare Pages copy bundles a frozen star set at deploy time.

## What is not stored or done

- No account, email or name.
- No cookies, analytics or third-party trackers.
- No image upload. Star cards are drawn on the visitor's device.
- No API key in the browser or the repository.
- No server-side custody, key handling or transaction signing.

## If Montra asks where the data is stored

> Montra Sky is a map of public on-chain data with an optional wallet connection for trading. The browser reads Montra's public API for holdings, trades and composites, and Elysium RPC for live quotes. A small indexer on our host reads public Elysium logs (launches, swaps and token transfers) into a SQLite database of public addresses and writes the star map files. Searches and wallet lookups send public addresses to that API. We do not store accounts, emails, cookies, analytics or IP addresses on disk, and the repository contains no database or user data. Wallet links are on-chain transfer links and are never presented as proof of common ownership.

## Limits

- The map is a visualization, not accounting software or financial advice. Indexer coverage, RPC rate limits and transfer heuristics can miss or misclassify activity. Always check the underlying transaction on-chain.
- Quotes are read from the chain at the moment they are asked and move with the market. P/L is computed from Montra's public swap history and current holdings; deposits, withdrawals and transfers outside Montra swaps are not part of it.
- SextantRouter is not audited. Use small amounts first.
