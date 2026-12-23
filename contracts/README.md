# SextantRouter

`src/SextantRouter.sol` is the on-chain half of Sextant, the composites route finder inside Montra Sky. It turns the routes Montra Sky quotes into one self-contained transaction.

- No owner, no admin, no fee and no upgrade path.
- It never holds funds or keeps state between calls. Every function ends by returning all HYPE and tokens it touched to the caller.
- Every call takes `minOut` or `minProfit`, and reverts if the caller would receive less. Approvals are for the exact amount, never unlimited.

## What it does

| Function | What it runs in one transaction |
| --- | --- |
| `poolBuy` | Buys a composite's shares from its own pool with native HYPE. |
| `poolSell` | Sells shares into the composite's own pool for native HYPE. |
| `redeemSell` | Harvests the composite's holder rewards first, redeems shares, sells `keepMask`-excluded legs into HYPE through each token's route and keeps the legs selected in `keepMask` in kind. |
| `mintWithBags` | Mints shares using the tokens of the basket the caller already holds, buying only the missing part with HYPE. |
| `swapBasket` | Swaps one composite for another, keeping the tokens both baskets share instead of selling and buying them back. |
| `arbPoolToRedeem` | Atomic arbitrage: buys shares in the composite's pool, redeems them, sells the underlying tokens back to HYPE, and reverts unless the round trip ends above the caller's minimum profit. |
| `arbMintToPool` | Atomic arbitrage in the other direction: buys the underlying tokens, mints shares, sells them in the composite's pool, and reverts unless the round trip ends above the caller's minimum profit. |
| `quoteOutside` | Quotes HYPE out of an external pool (for example an Aerodrome Slipstream pool) for tokens whose route leaves Montra's own pools. |

Routes are arrays of Uniswap v4 `PoolKey` paths from native HYPE to an asset, in the same shape CompositeZapV3 accepts. An empty route means the asset moves in kind.

## Live deployment

| Item | Address |
| --- | --- |
| SextantRouter | `0xa7a5ad16b896028725fa398b94d3e8fe66ea9908` |
| Chain | Elysium (99901) |
| Immutables | PoolManager `0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1`, CompositeZapV3 `0x8D92c4691A737840C7555Fc00FbbB84df5190490`, WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` |

The deployed runtime matches the source in `src/` and the bytecode in `src/sextant/router.bytecode.json`, which the app also uses for the owner-run deploy screen at `/?deploy`. The router has no privileged functions after deployment.

Montra's public registry is at `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7`. The app reads it at start and refuses to send value if the zap or PoolManager addresses have moved.

## Build and test

Foundry is required. `lib/forge-std` is vendored so the project is self-contained.

```bash
cd contracts
forge build
```

`fork/fork.mjs` runs the router against a local anvil fork of Elysium. Start anvil in another terminal:

```bash
anvil --fork-url https://rpc.montramarkets.xyz --port 8547 --chain-id 99901 --hardfork prague
```

Then, from the repository root:

```bash
node contracts/fork/fork.mjs
# test the router already deployed on Elysium:
ROUTER=0xa7a5ad16b896028725fa398b94d3e8fe66ea9908 node contracts/fork/fork.mjs
```

The script creates a fresh throwaway key, stubs Elysium's `0x64` block-number precompile (which anvil does not have) and exercises pool buys and sells, redeem and sell, redeem in kind, minting with held tokens, basket swaps, both arbitrage directions, `quoteOutside` and the zero-balance-after-call invariant. It needs `contracts/out` from `forge build` and does not use real funds.

## Status

- Fork tests against the live router passed 19 of 19 checks on 19 December 2026.
- The same flows were run through the real interface on a fork with a test wallet: pool buy, mint buy, pool sell, redeem and sell, redeem in kind, mint with held tokens, swap into MEGACAP and arbitrage. No console errors.
- The contracts are not audited. Use small amounts first.
- The router was not tested with a real wallet extension, real phone wallet or real funds at the time of writing.
