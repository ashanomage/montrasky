# Montra Sky

**Every Montra holder is a star. Find yours. Then trade the whole basket.**

<p align="center">
  <a href="https://montrasky.online"><b>Open Montra Sky at montrasky.online</b></a>
</p>

[Live site](https://montrasky.online/) &nbsp;·&nbsp; [Source](https://github.com/ashanomage/montrasky) &nbsp;·&nbsp; [Release v1.0.0](https://github.com/ashanomage/montrasky/releases/tag/v1.0.0) &nbsp;·&nbsp; [Montra Composites Competition entry](#montra-composites-competition)

![Montra Sky](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/01-intro.jpg)

## What it is

**Montra Sky is a live 3D map of every wallet holding a Montra token on Elysium, with Sextant, a route finder for Montra composites, built into the same page.**

Every holder wallet is a star. Each star sits beside the token it holds most, and the brighter the star, the more it holds. Launches spiral out from MONTRA at the core, oldest first. About 1.44 million holder wallets and 240,000 launches are drawn from an index of 12.8 million transfers. Paste a wallet, a token or a ticker and the camera flies there.

A Montra composite is one token that holds a fixed basket of Montra tokens. Its market price can drift from the value of what is inside. Sextant quotes every way in and out of a composite directly from the chain, picks the cheapest, and runs it in one transaction from the visitor's own wallet: buy, sell, swap one basket for another, gift, collect holder rewards, or take the arbitrage when a pool drifts.

No account is needed to explore. A wallet is connected only when the visitor chooses to trade. Montra Sky never holds funds or keys.

## Montra Composites Competition

This repository is the entry for the **Montra Composites Competition** (December 2026).

- **The gap.** Composite pools drift from the value of the tokens inside. By 23 December 2026, 459 composite arbitrages had been taken on Elysium. Three bot wallets took every one of them. Everyone else took none.
- **The entry.** Sextant inside Montra Sky shows how far each composite has drifted, prices the full loop on chain every 30 seconds after fees and gas, and lets any wallet take it in one transaction. If the gap closes first, the transaction cancels itself and the visitor loses only gas.
- **The edge.** Only Montra Sky can x-ray who really holds each token inside a basket, because the answer comes from its own index of every Elysium transfer. And it is not only for arbitrage: the same panel is the simplest way to buy, sell, swap, gift or inspect any Montra composite.

![459 arbitrages. Three bots.](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/15-arbitrage-bots.jpg)

## Composites, with Sextant

Every priced composite appears as an armillary sphere in orbit above the galaxy. The sphere's size is the dollars held in it; composites with a working pool ride the inner orbit. Open one and its tokens become moons with their real logos, tied by lines to their communities in the galaxy below.

The Composites panel lists every composite with its share value and price gap, while a live tape shows recent mints, redeems, pool trades and the arbitrages others took. Each composite has five tabs:

- **Buy.** Quotes its own pool, a zap mint from HYPE, and minting with the tokens the wallet already holds. Picks the best route, marks it, and shows the amount received, worth against value and an expandable per-token cost breakdown. "How big can I go before it gets expensive?" finds the largest size under 1% and 2% cost.
- **Sell.** Quotes selling into the composite's own pool against redeeming and selling every token back to HYPE, and offers redeem in kind with no swaps and no price impact. Holder rewards waiting in the composite are collected first, in the same transaction, when the basket has claim legs.
- **Swap.** Swaps one composite into another. Tokens both baskets hold are kept, not sold and bought back, saving two pool fees on each shared token.
- **Arbitrage.** Checks both directions (buy shares in the pool and redeem, or mint shares and sell them in the pool) every 30 seconds, at four sizes. Shows net profit after gas, the exact loop, a button to take the gap, and a list of arbitrages others took at this composite.
- **Inside.** A value-against-pool chart with 24 hour, 7 day and 30 day ranges; an x-ray of every token in the basket (holders, top 10 share, largest group of wallets linked by transfers, and a read of spread out, watch or concentrated); bubble-map shortcuts; the composite's holders as stars; and collecting holder rewards for every holder at once.

Also built in:

- **Gift.** Send a composite to another wallet. The recipient gets one token carrying the whole basket, and any leftover HYPE goes with it.
- **Price limit.** 5% by default. Presets of 1%, 3%, 5% and 10%, or anything from 0.1% to 50%, remembered in the browser. A trade that would move past the limit stops by itself. Gifts keep their own limit of about 0.6%.
- **Real logos only.** Each token uses its launch image or the asset logo from Montra's composites site. Nothing is drawn to look like a logo.
- **Every view has its own URL and Back works.** `?c`, `?c=<composite>`, `?w=<wallet>`, `?t=<token>`, `?b=<token>`, `?observatory`, `?grow`.

How the quotes stay honest: pool buys and sells come from the Uniswap v4 `V4Quoter`; a zap buy is quoted by simulating the zap's own call; selling legs are quoted hop by hop along each token's path, using `V4Quoter` for Montra pools and the router's `quoteOutside` for pools on other exchanges; `previewMint` and `previewRedeem` read the composite's own accounting. Every transaction is simulated before the wallet is asked to sign, approvals are for the exact amount, and every route has a minimum output or minimum profit and a deadline.

## The sky

![The sky](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/02-sky.jpg)

- **A star for every holder.** About 1.44 million wallets on four arm spirals ordered by launch time, with MONTRA in the core inside a burn core that flares on buybacks. Star size and colour follow the value held; the richest carry diffraction spikes.
- **Wallet panel.** Overview, Trades & P/L, Trace and Wallets like it. See value held, realized P/L, first seen, tokens held, launches created, launch-window buys, holdings, the wallet's first source of tokens, wallets linked by transfers, wallets it set up, and similar wallets ranked by shared holdings. Draw a 1600x900 star card on the device to download or share.
- **Bubble map.** A token's top 200 holders as bubbles sized by supply. Lines show Elysium token transfers between holders, direct or through one quiet in-between wallet. Linked groups are clusters with their combined share; creator, early, new, pool and contract wallets are flagged. Bubble maps are precomputed so most clicks answer in milliseconds.
- **Observatory.** Brightest wallets, a 24 hour whale radar refreshed every 30 seconds, holder overlap between two communities as a Venn diagram, supernovas for graduated launches, and the burn core.
- **Time-lapse.** The whole sky grows from the first Elysium launch in about 24 seconds, or scrub to any hour, while launches per day accumulate.
- **Live sky.** Buys, sells and sends cross the map as shooting stars; graduations appear as supernovas; a live ticker, galaxy minimap and astrolabe intro complete the brass observatory look.
- **Search anything.** Paste a wallet or token address, or type a ticker. `/` focuses search.
- **Phone layout.** The sky, search, panels and dock adapt to a phone; phones draw the brightest 262,144 stars to stay smooth.

## The experience

| Composites in orbit | Buy a composite |
| --- | --- |
| ![Composites in orbit](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/03-composites.jpg) | ![Buy tab](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/04-composite-buy.jpg) |

| Routes, cost and price limit | Arbitrage watch |
| --- | --- |
| ![Routes and price limit](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/05-composite-routes.jpg) | ![Arbitrage watch](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/06-arbitrage.jpg) |

![Inside a basket](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/07-inside.jpg)

| A wallet's star | Trades and P/L |
| --- | --- |
| ![Wallet overview](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/08-wallet.jpg) | ![Wallet trades and P/L](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/09-wallet-pnl.jpg) |

| Bubble map: 170 linked wallets in one cluster | Observatory: whale radar |
| --- | --- |
| ![Bubble map](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/16-bubble-holders.jpg) | ![Whale radar](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/17-whale-radar.jpg) |

| Observatory: holder overlap | Time-lapse |
| --- | --- |
| ![Holder overlap](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/18-holder-overlap.jpg) | ![Time-lapse](https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/19-timelapse.jpg) |

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/13-phone.jpg" width="270" alt="Composites on a phone">
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/14-phone-intro.jpg" width="270" alt="Montra Sky on a phone">
</p>

All screenshots are live captures from [montrasky.online](https://montrasky.online).

## The film

<p align="center"><img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/film-poster.jpg" width="560" alt="Find Your Star poster"></p>

<p align="center"><img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/film-preview.gif" width="460" alt="Find Your Star film preview"></p>

<p align="center"><a href="https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p.mp4"><b>Watch Find Your Star, 2 minutes 4 seconds, 1080p, MP4 (91 MB)</b></a></p>

A 2 minute 4 second explainer made with the project's own WebGL renderer on real star data, with an original score and narration. It is attached to the GitHub release, not committed to git:

- [montra-sky-find-your-star-1080p.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p.mp4) (91 MB, 1080p, 30 fps)
- [montra-sky-find-your-star-1080p-full.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-1080p-full.mp4) (223 MB, full bitrate)
- [montra-sky-find-your-star-phone.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-find-your-star-phone.mp4) (26 MB, 9:16 phone cut)
- [montra-sky-composites-42s.mp4](https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-composites-42s.mp4) (15 MB, 42 second composites cut)

<p align="center"><img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/screens/composites-preview.gif" width="460" alt="Sextant composites film preview"></p>

<p align="center"><a href="https://github.com/ashanomage/montrasky/releases/download/v1.0.0/montra-sky-composites-42s.mp4">Watch the 42 second composites cut</a></p>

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

1. **Index.** `server/indexer.mjs` reads Elysium logs in 10,000 block windows: launches from the factory, tokens that traded from PoolManager Swap events, then those tokens' Transfer logs in batches. Big communities are read every window, and the live tail follows the chain head for buys, sells and sends.
2. **Snapshot.** `server/snapshot.mjs` turns the holder index into star chunks for the browser: position, magnitude, flags and the hour a wallet was born. The live host refreshes its star set every 30 minutes and keeps old sets so older star links still resolve.
3. **Serve.** `server/api.mjs` answers wallet traces, bubble maps, live feed, observatory lists, overlap, similar wallets, composite x-rays, search and star lookups. Heavy reads run in a worker child process. Composite cards refresh every 30 seconds and the activity tape every 15 seconds, including arbitrages others took.
4. **Quote.** `src/sextant/quote.ts` reads every number from the chain when it is shown, never from a chart or an estimate.
5. **Execute.** `src/sextant/actions.ts` turns the chosen route into exact approvals plus one router call. The router runs the whole loop atomically and returns everything to the caller.
6. **Draw.** The frontend is React 19, TypeScript, three.js and d3-force. `src/sky/Sky.ts` draws the galaxy; `src/sky/Orrery.ts` draws the composites above it; `src/ui/Composites.tsx` and `src/sextant/` hold the composites interface and trading logic.

## SextantRouter

`contracts/src/SextantRouter.sol` is the on-chain half of Sextant. It is live on Elysium at `0xa7a5ad16b896028725fa398b94d3e8fe66ea9908`.

- No owner, no admin, no fee and no upgrade path.
- It never holds funds or keeps state between calls. Every function ends by sending the caller all HYPE and tokens it touched.
- Every call takes `minOut` or `minProfit` and reverts if the caller would receive less. Approvals are for the exact amount, never unlimited.

| Function | What it runs in one transaction |
| --- | --- |
| `poolBuy` / `poolSell` | Buy or sell a composite's shares in its own pool with native HYPE. |
| `redeemSell` | Harvest rewards first, redeem shares, sell the non-kept legs into HYPE through each token's route, and keep the legs selected in `keepMask`. |
| `mintWithBags` | Mint shares using the basket tokens the caller already holds, buying only the missing part with HYPE. |
| `swapBasket` | Swap one composite for another, keeping shared legs. |
| `arbPoolToRedeem` | Buy shares in the pool, redeem them, sell the underlying tokens back to HYPE, and revert unless the round trip ends above the minimum profit. |
| `arbMintToPool` | Buy the underlying tokens, mint shares, sell them in the pool, and revert unless the round trip ends above the minimum profit. |
| `quoteOutside` | Quote HYPE out of an external pool (for example an Aerodrome Slipstream pool) for tokens whose route leaves Montra's pools. |

Full contract notes, build steps and fork tests are in [contracts/README.md](contracts/README.md).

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

The frontend reads the Sky API from `VITE_SKY_API`. On `montrasky.online` it uses the same-origin `/api`; anywhere else it asks `https://montrasky.online/api` unless `VITE_SKY_API` is set:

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

`indexer.mjs` spawns `snapshot.mjs` every 30 minutes and writes the star set to `$SKY_WWW/data/<version>`. The first backfill walks chain history in 10,000 block windows, so expect it to take hours. Put a reverse proxy in front of the API so `/api/*` reaches port 8794, and set `VITE_SKY_API` to that public `/api` URL before building if the site is on another host.

### Build and test the router

```bash
cd contracts
forge build
```

The fork test suite needs a local anvil fork of Elysium; see [contracts/README.md](contracts/README.md). It uses a throwaway key and no real funds.

## Deploy

The live site at [montrasky.online](https://montrasky.online) runs on its own server with HTTPS, with the Node API and `/data` behind a reverse proxy on the same origin.

For a static Cloudflare Pages copy:

```bash
npm run build
npx wrangler pages deploy dist --project-name montrasky
```

The Pages copy needs its own star set, because `/data` is served from the same origin as the site. Copy the current `latest.json` and its `<version>` folder from the live host's data directory into `dist/data` before deploying, and set `VITE_SKY_API` at build time if the API lives on another origin.

## Testing and status

- **Fork tests against the live router on an anvil fork:** 19 of 19 checks passed, covering pool buy, pool sell, redeem and sell, redeem in kind, mint with held tokens, basket swap, both arbitrage directions, `quoteOutside`, and the invariant that the router holds zero HYPE and zero tokens after every call.
- **Interface flows on forks and a local copy of the chain:** pool buy, mint buy, gift, pool sell, redeem, redeem in kind, mint with held tokens, swap and arbitrage, with no console errors. A pushed-pool arbitrage quoted +0.268 HYPE and executed +0.293 HYPE.
- **Live checks:** the site and API respond with the current star set, wallet lookups, bubble maps, x-rays and the composites feed.
- **Speed:** wallet panels open in about 0.5 seconds on the live host; a composite deep link was measured at about 2.1 seconds on a first visit.

Before using real funds: SextantRouter is unaudited and has not yet been tested with real money, a real browser wallet extension, a real phone wallet, or a mint while the prices inside move fast. WalletConnect is implemented but not enabled on the live site until a dedicated Reown project ID is configured. Start small.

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
  ui/Search.tsx, fx.tsx, share.ts, Safe.tsx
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
functions/api/img.ts       Cloudflare Pages logo proxy
docs/DATA.md               data, privacy and limits
docs/screens/              live screenshots and film previews
NOTICE                     third-party assets and licences
```

## Data and privacy

**No account, no email, no analytics and no API key. A wallet is connected only when the visitor chooses to trade, and every transaction is built in the browser and signed in the visitor's own wallet.**

- The browser reads Montra's public API for tokens, holdings, swaps, composites and activity, Elysium RPC for quotes and chain reads, and the Sky API for the indexed star map, traces, bubble maps, observatory, x-rays and overlap.
- The Sky server keeps `sky.db` (public launches, swaps, balances and transfers indexed from Elysium logs), star snapshots and cached public on-chain facts. It stores no accounts, emails, cookies or analytics. The rate limiter keeps a short-lived counter in memory keyed by IP and never writes it to disk.
- In the browser, `sky.wallet` (last wallet provider id), `sky.limit` (price limit) and `sx.intro` (composites explainer dismissed) are kept in `localStorage`. Star cards are drawn on the visitor's device and never uploaded.
- Wallet links are built from public Elysium Transfer logs and are never proof that two wallets share an owner. Native HYPE transfers are not indexed.
- Quotes are read from the chain when asked and move with the market. P/L is computed from Montra's public swap history and current holdings. Nothing here is financial advice.

Read the full note in [docs/DATA.md](docs/DATA.md).

## Credits

- Montra name, logo, brand assets, token data and public API belong to Montra. Token and asset logos belong to their owners.
- Fonts: Instrument Serif, Inter and JetBrains Mono, under the SIL Open Font License; licence files are in `public/fonts`.
- `contracts/lib/forge-std` is the Foundry standard library (MIT / Apache 2.0).
- Built with three.js, React, d3-force, viem, Vite, Solidity and Foundry.
- The films "Find Your Star" and the composites cut are release assets for this project.

The code is MIT licensed. Montra brand assets, token logos, on-chain data and the films are not; see [NOTICE](NOTICE).

<img src="https://cdn.jsdelivr.net/gh/ashanomage/montrasky@d600af23ffbe2bb708753c110dbb37173d50fc07/docs/author.jpg" width="56" height="56" alt="@ash_anomage">

Built by [@ash_anomage](https://x.com/ash_anomage) for Montra.

Montra Sky is an independent community project and is not an official Montra product unless Montra says so. Nothing in this repository is financial advice.
