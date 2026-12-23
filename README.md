# Montra Sky

**Every Montra holder is a star. Find yours. Then trade the whole basket.**

[Live site](https://montrasky.online/) &nbsp;·&nbsp; [Source](https://github.com/ashanomage/montrasky) &nbsp;·&nbsp; [Montra Composites Competition entry](#montra-composites-competition)

![Montra Sky](docs/screens/01-intro.jpg)

## What it is

**Montra Sky is a live 3D map of every wallet holding a Montra token on Elysium, with Sextant, a composites route finder, built into the same page.**

On the Sky side, each holder wallet is a star. Each star sits beside the token it holds most, and the brighter the star, the more it holds. Launches spiral out from MONTRA at the core, oldest first. About 1.44 million holder wallets and 240,000 launches are drawn from an index of 12.8 million transfers, live in the browser. Paste a wallet or token, or type a ticker, and the camera flies there. Open a wallet to see its holdings, trades, realized P/L, funding, linked wallets and similar wallets. Open a token to see its holders as a bubble map. The sky is alive: buys, sells and sends cross it as shooting stars, graduations appear as supernovas and the burn core pulses when a MONTRA buyback lands.

On the Composites side, **Sextant** turns the same page into a route finder for Montra composites. A Montra composite is one token that holds a fixed basket of Montra tokens. Its pool price can drift from the value of what is inside. Sextant quotes every way in and out of a composite directly from the chain: its own pool, minting from the underlying tokens, minting with the tokens you already hold, redeeming in kind, swapping one basket for another, and atomic arbitrage in both directions when a pool drifts. The best route runs in one transaction from the visitor's own wallet, stops if prices move past the visitor's limit, and settles in the same transaction or not at all.

Exploring needs no account and no wallet. A wallet is only connected when the visitor chooses to trade. Montra Sky never holds funds or keys.

## Montra Composites Competition

This repository is the entry for the **Montra Composites Competition** (December 2026).

- **The gap.** Composite pools can trade above or below the value of the tokens inside. By 23 December 2026, the project's on-chain review counted more than 450 composite arbitrages, all taken through three bot wallets. Everyone else had no simple way to see the gap, inspect the basket, or take it.
- **The entry.** Montra Sky shows every composite as an armillary sphere above the map of every Montra wallet. Open one to see its price gap, the cheapest route in or out, who really holds each token inside, and the live tape of what other traders are doing. Then buy, sell, swap, gift, collect holder rewards, or take the arbitrage in one transaction.
- **Why it is more than a swap screen.** The x-ray of each token in a basket comes from Sky's own index of every Elysium transfer. The route quotes come from the chain at the moment they are asked. The router has no owner, no admin, no fee and no upgrade path.

## What shipped on 23 December 2026

### New domain and host

- The live site moved to [https://montrasky.online](https://montrasky.online). The `www` address redirects to it.
- It runs on its own server with HTTPS. The previous Cloudflare Pages address, [https://montrasky.pages.dev](https://montrasky.pages.dev), is still online with the earlier build.
- Heavy reads run in a worker process, so a wallet panel opens in about 0.5 seconds instead of 7 to 14 seconds.
- A link to one composite (`?c=<address>`) asks for that composite first; the panel is painted before the galaxy is built. A first visit to such a link was measured at about 2.1 seconds.

### Composites, with Sextant

- Every priced Montra composite is shown as an armillary sphere in orbit above the galaxy. The sphere's size is the dollars held in it; composites with a working pool ride the inner orbit. Open one and its tokens become moons with their real logos, tied by lines to their communities in the galaxy below.
- The Composites panel lists every composite with its share value and price gap (under or over value), searchable by composite or by a token inside, sortable by largest, price gap or holders. A live tape shows recent mints, redeems and pool trades, plus the arbitrages others took.
- Per composite, five tabs: **Buy**, **Sell**, **Swap**, **Arbitrage** and **Inside**, with a gap dial, a value-against-pool chart, a money-flow diagram and a per-token cost breakdown.
- **Gift**: a buy can be sent to another wallet. The recipient receives one token carrying the whole basket; HYPE left over goes with it.
- **Price limit**: 5% by default. Presets of 1%, 3%, 5% and 10%, or any value from 0.1% to 50%, remembered in the browser. A trade that would move past the limit stops by itself. Gifts keep their own limit of about 0.6%.
- **Swap** between two baskets keeps the tokens both hold instead of selling and buying them back. The same test pair gave 1.517 MEGACAP after the change, against 1.4498 before it.
- **Arbitrage** is checked every 30 seconds while the tab is open, in both directions and at four sizes, quoted on chain. When a gap is open it shows the HYPE in, the HYPE out, the net after gas and the exact loop; the loop runs as one transaction and cancels itself if the gap closes first.
- Every view has its own URL and the browser's Back button works: `?sky`, `?w=<wallet>`, `?t=<token>`, `?b=<token>`, `?c`, `?c=<composite>`, `?observatory`, `?grow`.
- The menu highlight is measured again whenever a button changes size, fixing the wrong highlight when a panel opened on windows under 1180 pixels wide.

### Film

- **Find Your Star**, a 2 minute 4 second explainer of every feature, 16:9 and 1080p. It is attached to this repository's GitHub release.
- A 42 second composites cut was made for the announcement.
- Film tools and source are not part of the application repository.

## Shipped earlier in the Sextant build (19 to 21 December 2026)

- **Best Buy**: pool buy, mint through the zap, and mint with tokens the wallet already holds, each quoted exactly on chain; the best route is picked and the per-leg cost against mid value is shown. "How big can I go before it gets expensive?" finds the largest size under 1% and 2% cost by halving.
- **Best Exit**: pool sell, redeem and sell through each token's route, or redeem in kind with no swaps and no price impact.
- **Harvest first**: if a composite has claim legs, holder rewards are collected before an exit so they are counted in what the visitor receives, in the same transaction.
- **Use your bags**: minting with the legs the wallet already holds, buying only what is missing (`mintWithBags`).
- **Basket swap A to B**: shared legs are not sold (`swapBasket`).
- **Cost breakdown**: per-leg cost against mid value, with the pool fee and price impact called out.
- **Arbitrage**: pool price against basket value after costs, atomic through the router (`arbPoolToRedeem`, `arbMintToPool`).
- **Inside tab**: an x-ray of every token in the basket from Sky's index (holders, top 10 share, the largest group of wallets linked by transfers, and a read of spread out, watch or concentrated), bubble-map shortcuts, the composite's holders as stars in the sky, and "Collect rewards for every holder" (anyone may harvest; the caller pays only gas, about 0.0003 HYPE).
- **SextantRouter went live** on Elysium at `0xa7a5ad16b896028725fa398b94d3e8fe66ea9908`. Its runtime matches the source in `contracts/src/SextantRouter.sol` and the bytecode used by the deploy screen at `/?deploy`.
- **Real logos only**: each token uses its launch image from Montra's API or the asset logo from Montra's composites site. Nothing is drawn to look like a logo; a token with neither gets a plain ticker badge.
- **Wallets**: browser wallets found with EIP-6963. WalletConnect is implemented and lazy-loaded, and can be enabled with a Reown project ID in `public/sextant.json` (`"wc"`) or `VITE_WC` at build time. The live site currently offers browser wallets only, because no dedicated project ID is configured.
- **Live composites data**: composite cards refresh every 30 seconds, the activity tape every 15 seconds, and the API also detects arbitrage transactions others took (a pool buy plus redeem, or a mint plus pool sell, in one transaction).

## The sky

- **A star for every holder.** About 1.44 million wallets, each drawn at the token it holds most, on four arm spirals ordered by launch time. MONTRA sits in the core inside a burn core that flares on buybacks. Star size and colour follow the value held; the richest carry diffraction spikes.
- **Search anything.** Paste a wallet or token address, or type a ticker. The camera flies to the star or token, and a token panel opens for the market. `/` focuses search.
- **Wallet panel.**
  - **Overview**: value held now, trading P/L, first seen, tokens held, launches created, launches bought in their first seconds, holdings, and a "Make my star card" button that draws a 1600x900 PNG on the visitor's device.
  - **Trades & P/L**: total put in, P/L on sold and held tokens, trade count, first trade, a per-token table and latest trades, computed from Montra's public swap history and current holdings.
  - **Trace**: first tokens came from, wallets linked by transfers, wallets whose first tokens came from this wallet, launches it created, launch-window buys, and transfers in and out.
  - **Wallets like it**: other holders ranked by shared holdings, with rare tokens weighted more.
- **Bubble map.** A token's top 200 holders as bubbles sized by share of supply. Lines show Elysium token transfers between holders, direct or through one quiet in-between wallet. Linked groups are clusters with their combined share. Creator, early, new, pool and contract wallets are flagged, and pools, contracts and burn can be hidden. Bubble maps are precomputed on the server for every constellation and the busiest tokens, so most clicks answer in milliseconds.
- **Observatory.** Brightest wallets, a 24 hour whale radar refreshed every 30 seconds, holder overlap between two communities as a Venn diagram, supernovas for graduated launches, and the burn core.
- **Time-lapse.** The whole sky grows from the first Elysium launch in about 24 seconds, or scrub to any hour. Each star lights up when its wallet first touched an Elysium token while launches per day accumulate.
- **Live sky.** Shooting stars for buys, sells and sends, a live ticker, a galaxy minimap and an astrolabe intro, in a brass observatory instrument look built from black marble, brass rulers and registration marks.
- **Phone layout.** The sky, search, panels and dock adapt to a phone. Phones draw the brightest 262,144 stars to stay smooth; desktops draw every star.

## Composites, with Sextant

| Tab | What it does |
| --- | --- |
| **Buy** | Quotes the composite's own pool, a zap mint from HYPE, and minting with the tokens the wallet already holds. The best route is marked. Shows the amount received, worth against value, the route's cost, an expandable per-token breakdown, an optional gift to another wallet, the size finder for 1% and 2% cost, and the price limit. |
| **Sell** | Quotes selling into the composite's own pool against redeeming and selling each token back to HYPE, and offers redeem in kind for every token inside. Holder rewards waiting in the composite are collected first when the basket has claim legs. |
| **Swap** | Swaps one composite into another. Tokens both baskets hold are kept, not sold and bought back, saving two pool fees on each shared token. A small HYPE cushion covers price movement and is returned with any change. |
| **Arbitrage** | Watches both directions (buy shares in the pool and redeem, or mint shares and sell them in the pool) every 30 seconds, at four sizes. Shows net profit after gas, the exact loop, the button to take the gap, and a list of arbitrages others took at this composite. |
| **Inside** | A value-against-pool chart with 24 hour, 7 day and 30 day ranges; an x-ray of every token in the basket from Sky's transfer index (holders, top 10 share, largest linked group, and a read); bubble-map shortcuts; the composite's holders as stars; and collecting holder rewards for every holder at once. |

The pricing is read from the chain, never estimated from a chart:

- Pool buy and sell quotes come from the Uniswap v4 `V4Quoter`.
- A zap buy is quoted by simulating the zap's own call.
- Selling legs are quoted hop by hop along each token's path: `V4Quoter` for Montra pools, the router's `quoteOutside` for pools on other exchanges, and no swap for wrapped HYPE.
- `previewMint` and `previewRedeem` read the composite's own accounting.

Safety in the trade flow:

- Every transaction is simulated before the wallet is asked to sign.
- Approvals are for the exact amount, never unlimited.
- Every route has a minimum output or minimum profit, a deadline and the visitor's price limit.
- A transaction that cannot meet its minimum reverts; the visitor loses only gas.

## The experience

| The galaxy | A wallet's star | Composites in orbit |
| --- | --- | --- |
| ![The galaxy](docs/screens/02-sky.jpg) | ![Wallet overview](docs/screens/08-wallet.jpg) | ![Composites list and orrery](docs/screens/03-composites.jpg) |

| Buy a composite | Routes, cost and price limit | Arbitrage watch |
| --- | --- | --- |
| ![Buy tab](docs/screens/04-composite-buy.jpg) | ![Routes and price limit](docs/screens/05-composite-routes.jpg) | ![Arbitrage tab](docs/screens/06-arbitrage.jpg) |

| Inside a basket | Trades and P/L | Bubble map |
| --- | --- | --- |
| ![Inside tab](docs/screens/07-inside.jpg) | ![Wallet trades and P/L](docs/screens/09-wallet-pnl.jpg) | ![Bubble map](docs/screens/10-bubble.jpg) |

| Observatory | Time-lapse | On a phone |
| --- | --- | --- |
| ![Observatory](docs/screens/11-observatory.jpg) | ![Time-lapse](docs/screens/12-timelapse.jpg) | <img src="docs/screens/13-phone.jpg" width="230" alt="Composites on a phone"> |

All screenshots are live captures from [montrasky.online](https://montrasky.online).

## The film

![Find Your Star poster](docs/screens/film-poster.jpg)

<p align="center"><img src="docs/screens/film-preview.gif" width="480" alt="Find Your Star film preview"></p>

<p align="center"><a href="https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p.mp4">Watch Find Your Star, 2 minutes 4 seconds, 1080p, MP4 (91 MB)</a></p>

A 2 minute 4 second explainer made from the project's own WebGL renderer, with real star data, a score and narration. It sits in the GitHub release, not in git:

- [montra-sky-find-your-star-1080p.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p.mp4) (91 MB, 1080p, 30 fps)
- [montra-sky-find-your-star-1080p-full.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p-full.mp4) (223 MB, full bitrate)
- [montra-sky-composites-42s.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-composites-42s.mp4) (15 MB, 42 second composites cut)

## How it works

```
Elysium RPC + Montra API
          |
   server/indexer.mjs -----> sky.db (SQLite) -----> server/snapshot.mjs -----> data/<ver>/s*.bin
          |                                               |
          |                                        server/api.mjs <----- /api/* (wallet, bubble, xray, live, composites)
          |                                               |
          +------------------> browser (React + three.js + viem)
                                                          |
                                                          +----> Montra API (holdings, swaps, tokens, composites)
                                                          |
                                                          +----> visitor's wallet -----> SextantRouter / CompositeZapV3 / pools
```

1. **Index.** `server/indexer.mjs` reads Elysium logs in 10,000 block windows. It finds launches from the factory, finds tokens that traded from the PoolManager Swap events, and then reads those tokens' Transfer logs in batches, up to 99 addresses per call. Big communities are read every window, so wallet-to-wallet sends of major tokens are not missed. It follows the chain head to write the live feed of buys, sells and sends. `server/deep.mjs` can finish the largest communities first.
2. **Snapshot.** `server/snapshot.mjs` turns the holder index into star chunks for the browser: position, magnitude, flags and the hour a wallet was born. The live host's star set refreshes every 30 minutes. The API keeps previous star sets so older star links still resolve.
3. **Serve.** `server/api.mjs` answers wallet traces, bubble maps, live feed, observatory lists, holder overlap, similar wallets, composite x-rays, search and star lookups from `sky.db`. Heavy bubble and overlap reads run in a worker child process. Composites data is read from Montra's public API once for everyone and kept warm; arbitrages others took are detected from paired activity events in the same transaction.
4. **Quote.** `src/sextant/quote.ts` asks the chain for every number at the moment it is shown, using `V4Quoter`, `previewMint`, `previewRedeem`, a simulation of the zap and the router's `quoteOutside`.
5. **Execute.** `src/sextant/actions.ts` turns the chosen route into exact approvals plus one router call. The router runs the whole loop atomically and sends everything back to the caller.
6. **Draw.** The frontend is React 19, TypeScript, three.js and d3-force. `src/sky/Sky.ts` draws the galaxy with bloom, arm dust, community nebulae, twinkle, diffraction spikes, survival rings, shooting stars and supernovas. `src/sky/Orrery.ts` draws the composites as armillary spheres above it. `src/ui/Composites.tsx` and `src/sextant/` hold the composites interface and trading logic.
7. **Publish.** The live site runs on its own server with HTTPS. The repository also includes a Cloudflare Pages configuration (`wrangler.jsonc` and `functions/api/img.ts`) for static hosting.

## SextantRouter

`contracts/src/SextantRouter.sol` is the on-chain half of Sextant.

- No owner, no admin, no fee and no upgrade path.
- It never holds funds or keeps state between calls. Every function ends by sending the caller all HYPE and tokens it touched.
- Every call takes `minOut` or `minProfit` and reverts if the caller would receive less.
- Approvals are for the exact amount, never unlimited.
- Routes are arrays of Uniswap v4 `PoolKey` paths from native HYPE to an asset, the same shape CompositeZapV3 accepts. An empty route means the asset moves in kind.

| Function | What it runs in one transaction |
| --- | --- |
| `poolBuy` / `poolSell` | Buy or sell a composite's shares in its own pool with native HYPE. |
| `redeemSell` | Harvest rewards first, redeem shares, sell the non-kept legs into HYPE through each token's route, and keep the legs selected in `keepMask`. |
| `mintWithBags` | Mint shares using the tokens of the basket the caller already holds, buying only the missing part with HYPE. |
| `swapBasket` | Swap one composite for another, keeping shared legs. |
| `arbPoolToRedeem` | Buy shares in the composite's pool, redeem them, sell the underlying tokens back to HYPE, and revert unless the round trip ends above the minimum profit. |
| `arbMintToPool` | Buy the underlying tokens, mint shares, sell them in the composite's pool, and revert unless the round trip ends above the minimum profit. |
| `quoteOutside` | Quote HYPE out of an external pool (for example an Aerodrome Slipstream pool) for tokens whose route leaves Montra's pools. |

The full contract notes, build steps and fork tests are in [contracts/README.md](contracts/README.md).

## Stack

- React 19, TypeScript and Vite
- three.js for the galaxy, orrery, bloom, dust and live effects; d3-force for the bubble map
- viem for chain reads, quotes and transactions; EIP-6963 browser wallets; optional WalletConnect
- Node 24 with the built-in `node:sqlite` module for the indexer, snapshot builder and API (no npm dependencies on the server)
- Solidity 0.8.28 with Foundry for the router and its fork tests
- Cloudflare Pages configuration for static hosting (`wrangler.jsonc`, `functions/api/img.ts`)

## Run it locally

```bash
npm install
npm run dev      # http://127.0.0.1:5192
npm run build    # static output in dist
```

The frontend reads the Sky API from `VITE_SKY_API`. On `montrasky.online` it uses the same-origin `/api`. Anywhere else it asks `https://montrasky.online/api` unless `VITE_SKY_API` is set:

```bash
# .env.local
VITE_SKY_API=http://127.0.0.1:8794
```

The Vite dev server proxies `/data` and `/api/img` to `SKY_MIRROR`, which defaults to `https://montrasky.online`.

### Run the data server

The server uses Node 24 and the built-in `node:sqlite` module. It has no npm dependencies.

```bash
export SKY_DIR=./sky-data          # database and caches (default /opt/montrasky)
export SKY_WWW=./sky-www           # static data folder (default /var/www/montrasky)
node server/indexer.mjs            # backfill and follow the chain head
node server/api.mjs                # JSON API on 127.0.0.1:8794
```

`indexer.mjs` spawns `snapshot.mjs` every 30 minutes and writes the star set to `$SKY_WWW/data/<version>`. The first backfill walks chain history in 10,000 block windows, so expect it to take hours. The API keeps previous star sets so old star links still resolve. Put a reverse proxy in front of the API so `/api/*` reaches port 8794, and set `VITE_SKY_API` to that public `/api` URL before building if the site is on another host.

### Build and test the router

```bash
cd contracts
forge build
```

The fork test suite needs a local anvil fork of Elysium; see [contracts/README.md](contracts/README.md) for the exact commands. It uses a throwaway key and no real funds.

## Deploy

The live site at [montrasky.online](https://montrasky.online) runs on its own server with HTTPS, with the Node API behind a reverse proxy so `/api/*` and `/data/*` are on the same origin.

For a static Cloudflare Pages copy:

```bash
npm run build
npx wrangler pages deploy dist --project-name montrasky
```

The Pages copy needs its own star set, because `/data` is served from the same origin as the site. Copy the current `latest.json` and its `<version>` folder from the live host's data directory into `dist/data` before deploying, and set `VITE_SKY_API` at build time if the API lives on another origin. On the live host, `/api/*` and `/data/*` are served from the same origin and the star set refreshes every 30 minutes.

## Testing and status

Tested:

- **Router fork tests** against the live router on an anvil fork: 19 of 19 checks passed. They cover pool buy, pool sell, redeem and sell, redeem in kind, mint with held tokens, basket swap, both arbitrage directions, `quoteOutside`, and the invariant that the router holds zero HYPE and zero tokens after every call.
- **Interface on a fork**: pool buy, mint buy, pool sell, redeem and sell, redeem in kind, mint with held tokens, swap into MEGACAP and arbitrage, with no console errors. In the arbitrage test, after pushing the pool on the fork, the quote was +0.268 HYPE and the executed result was +0.293 HYPE.
- **On a local copy of the chain** (23 December): pool buy, mint, gift, pool sell, redeem, redeem in kind, mint with held tokens, swap and arbitrage. The router kept zero. A tighter swap margin was measured on the same test pair: 1.517 MEGACAP against 1.4498 before the change.
- **Live checks**: both the site and the API respond, including the current star set, wallet lookups, bubble maps and the composites feed.
- **Throughput**: a wallet panel opens in about 0.5 seconds on the live host; a first visit to a composite deep link was measured at about 2.1 seconds.

Not tested yet:

- A real trade with real money through the live site.
- A real browser wallet extension or a real phone wallet.
- A mint while the prices of the tokens inside are moving fast.
- WalletConnect on the live domain, because no dedicated Reown project ID is configured.
- An independent audit. SextantRouter is unaudited; use small amounts first.

## Contract addresses (all public)

| Contract | Address |
| --- | --- |
| SextantRouter | `0xa7a5ad16b896028725fa398b94d3e8fe66ea9908` |
| Montra registry | `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7` |
| Composite factory | `0x8263E6DA770ee872c48A57E934Fc633f519205ab` |
| CompositeZapV3 | `0x8D92c4691A737840C7555Fc00FbbB84df5190490` |
| PoolManager | `0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1` |
| V4Quoter | `0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5` |
| Universal Router | `0xA13f7611115752DEB2B13813BDDE16A5073e4b45` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| WHYPE | `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` |

## Project structure

```
index.html                 page shell, social meta and early data fetch
src/
  App.tsx                  views, URL routes, boot, live feed
  api.ts                   Sky API and Montra API clients
  sky/Sky.ts               three.js galaxy: stars, dust, nebulae, bloom, shooting stars
  sky/Orrery.ts            composites as armillary spheres in orbit
  sextant/chain.ts         Elysium, Montra addresses, wallets, contract ABIs
  sextant/quote.ts         on-chain quotes for every route
  sextant/actions.ts       transactions and exact approvals
  sextant/useWallet.ts     wallet session store
  sextant/logos.ts         real token logos
  ui/Composites.tsx        composites list, buy, sell, swap, arbitrage, inside
  ui/CompositeIntel.tsx    x-ray, holders, collect rewards
  ui/CompositeViz.tsx      gap dial, value chart, money flow
  ui/WalletPanel.tsx       overview, trades and P/L, trace, similar wallets
  ui/Bubblemap.tsx         bubble map and clusters
  ui/Observatory.tsx       brightest, whale radar, overlap, supernovas, burn core
  ui/Timelapse.tsx         the sky growing in about 24 seconds
  ui/Slip.tsx              price limit
  ui/Search.tsx            wallet and token search
  ui/fx.tsx                dock, ticker, dial, minimap and smaller effects
  ui/share.ts              on-device star card renderer
  style.css                the brass observatory instrument look
contracts/
  src/SextantRouter.sol    the router
  fork/fork.mjs            anvil fork test suite
  lib/forge-std/           vendored Foundry standard library (MIT / Apache 2.0)
  foundry.toml
server/
  lib.mjs                  RPC, API and SQLite helpers
  indexer.mjs              launch, transfer and live feed indexer
  deep.mjs                 deeper history for the largest communities
  snapshot.mjs             star chunk builder
  api.mjs                  JSON API and heavy-read worker
  test/api-local.mjs       API smoke test
public/
  logos/                   real token and asset logos
  fonts/                   Instrument Serif, Inter and JetBrains Mono
  sextant.json             router address and chain id
  mark-light.svg  montra-mark.svg  og.png
functions/api/img.ts       Cloudflare Pages logo proxy
docs/DATA.md               data, privacy and limits
docs/screens/              live screenshots and the film preview
NOTICE                     third-party assets and licences
```

## Data and privacy

**No account, no email, no analytics and no API key. A wallet is connected only when the visitor chooses to trade, and every transaction is built in the browser and signed in the visitor's own wallet.**

- The browser reads Montra's public API for tokens, holdings, swaps, composites and activity, Elysium RPC for quotes and chain reads, and the Sky API for the indexed star map, traces, bubble maps, observatory, x-rays and overlap.
- The Sky server keeps `sky.db` (public launches, swaps, balances and transfers indexed from Elysium logs), star snapshots and cached public on-chain facts. It holds no accounts, emails, cookies or analytics. The rate limiter keeps a short-lived counter in memory keyed by IP and never writes it to disk.
- In the browser, `sky.wallet` (last wallet provider id), `sky.limit` (price limit) and `sx.intro` (composites explainer dismissed) are kept in `localStorage`. Star cards are drawn on the visitor's device and never uploaded.
- Wallet links are built from public Elysium Transfer logs and are never proof that two wallets share an owner. Native HYPE transfers are not indexed.
- The live site does not enable WalletConnect until a dedicated Reown project ID is configured; no project ID is committed to the repository.
- Quotes are read from the chain when asked and move with the market. P/L is computed from Montra's public swap history and current holdings. Nothing here is financial advice.

Read the full note in [docs/DATA.md](docs/DATA.md).

## Credits

- Montra name, logo, brand assets, token data and public API belong to Montra. Token and asset logos belong to their owners.
- Fonts: Instrument Serif, Inter and JetBrains Mono, under the SIL Open Font License; licence files are in `public/fonts`.
- `contracts/lib/forge-std` is the Foundry standard library (MIT / Apache 2.0).
- Built with three.js, React, d3-force, viem, Vite, Solidity and Foundry.
- The films "Find Your Star" and the composites cut are release assets for this project.

The code is MIT licensed. Montra brand assets, token logos, on-chain data and the films are not; see [NOTICE](NOTICE).

<img src="docs/author.jpg" width="56" height="56" alt="@ash_anomage">

Built by [@ash_anomage](https://x.com/ash_anomage) for Montra.

Montra Sky is an independent community project and is not an official Montra product unless Montra says so. Nothing in this repository is financial advice.
