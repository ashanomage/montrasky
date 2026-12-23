// Sextant's quotes: every number is read from the chain at the moment it is asked, never estimated from a chart.
//  - a trade in a composite's own pool: Uniswap's V4Quoter;
//  - a buy through the zap: a simulation of the zap's own call (from WHYPE's address, which holds HYPE: the RPC has no state override);
//  - selling a basket's tokens: hop by hop along each token's path (V4Quoter for Montra pools, the router's quoteOutside for
//    pools on other exchanges, nothing for the wrap).
import { decodeErrorResult, encodeFunctionData, formatEther, parseEther, type Address } from "viem";
import { MONTRA_API, SKY_API } from "../api";
import { logoFor } from "./logos";
import { COMPOSITE_ABI, ERC20_ABI, NATIVE, QUOTER, QUOTER_ABI, ROUTER, ROUTER_ABI, WHYPE, ZAP, ZAP_ABI, pub } from "./chain";

export type PoolKey = { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address };
export type Leg = {
  address: Address; symbol: string; name?: string; kind: string; decimals: number; usd: number | null; position: number;
  claims: boolean; rewards: string; role: string; weightBps: number | null; image?: string; route: PoolKey[]; venues: string[];
};
export type Composite = {
  address: Address; symbol: string; name: string; byMontra: boolean; holders: number; supply: bigint; claimMask: bigint;
  valueHype: number; valueUsd: number | null; change24h: number | null; hypeUsd: number;
  pool: (PoolKey & { price: number; depthHype: number; premiumBps: number | null; volume24hHype: number }) | null;
  legs: Leg[]; // by position in assets()
  stranded: string[]; inKindOnly: boolean; createdAt: number;
};
export type Card = {
  address: Address; symbol: string; name: string; byMontra: boolean; holders: number; valueUsd: number | null; valueHype: number;
  change24h: number | null; heldUsd: number | null; legs: { address: string; symbol: string; image?: string; weightBps: number | null }[];
  pool: { premiumBps: number | null; depthHype: number } | null; inKindOnly: boolean; stranded: number; house: boolean;
};

const E = (x: string | number | bigint | null | undefined) => (x == null ? 0 : Number(x) / 1e18);
const key = (h: { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string }): PoolKey => ({
  currency0: h.currency0 as Address, currency1: h.currency1 as Address, fee: h.fee, tickSpacing: h.tickSpacing, hooks: h.hooks as Address,
});

type ApiCard = {
  address: Address; symbol: string | null; name: string | null; byMontra: boolean; house: boolean; holders: number; supply: string; createdAt: number;
  value: { usd: number | null; hype: string | null; change24hPct: number | null } | null; heldUsd: number | null; inKindOnly: boolean;
  stranded: unknown[]; legs: { address: string; symbol: string; weightBps: number | null; imageUrl?: string }[];
  pool: { premiumBps: number | null; depthHype: string } | null;
};

const toCard = (c: ApiCard): Card => ({
  address: c.address, symbol: c.symbol ?? "?", name: c.name ?? c.symbol ?? "Composite", byMontra: c.byMontra, house: c.house, holders: c.holders,
  valueUsd: c.value?.usd ?? null, valueHype: Number(c.value?.hype ?? 0), change24h: c.value?.change24hPct ?? null,
  heldUsd: c.heldUsd, legs: c.legs.map((l) => ({ address: l.address.toLowerCase(), symbol: l.symbol, image: logoFor(l.symbol, l.imageUrl), weightBps: l.weightBps })),
  pool: c.pool ? { premiumBps: c.pool.premiumBps, depthHype: E(c.pool.depthHype) } : null, inKindOnly: c.inKindOnly, stranded: c.stranded?.length ?? 0,
});

// Sky's server keeps Montra's list warm (Montra's own answer takes about 3 s) and groups the tape into arbitrages.
export type TapeEvent = { id: string; c: string; s: string; k: string; sh: number | null; h: number | null; tx: string; t: number; a: string | null };
export type ArbDone = { c: string; s: string; dir: "poolToRedeem" | "mintToPool"; shares: number; hype: number; tx: string; t: number; a: string | null };
export type Feed = { cards: Card[]; events: TapeEvent[]; arbs: ArbDone[]; stats: { day: { n: number; hype: number }; week: { n: number; hype: number } } | null };
const FEED_API = (import.meta.env.VITE_FEED_API as string | undefined) ?? SKY_API;
let lastFeed: { at: number; p: Promise<Feed> } | null = null;
export function loadFeed(maxAge = 9000): Promise<Feed> {
  if (lastFeed && Date.now() - lastFeed.at < maxAge) return lastFeed.p;
  const p = fetch(`${FEED_API}/composites`, { signal: AbortSignal.timeout(8000) }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((j): Feed => { if (!j.cards?.length) throw new Error("warming"); return { cards: j.cards.map(toCard), events: j.events ?? [], arbs: j.arbs ?? [], stats: j.stats }; })
    .catch(async (): Promise<Feed> => ({ cards: await listComposites(), events: [], arbs: [], stats: null })); // straight from Montra
  lastFeed = { at: Date.now(), p }; p.catch(() => { lastFeed = null; });
  return p;
}

export type Point = { t: number; value: number; pool: number | null };
export async function loadSeries(a: string, range: "24h" | "7d" | "30d"): Promise<Point[]> {
  const j = await fetch(`${MONTRA_API}/api/composites/${a}/series?range=${range}`).then((r) => r.json());
  // a pool's price stands until someone trades, so an hour without a trade keeps the last one
  let pool: number | null = null;
  return (j.points ?? []).filter((p: { hype: string | null }) => p.hype).map((p: { t: number; hype: string; pool: string | null }) => { if (p.pool) pool = Number(p.pool); return { t: p.t, value: Number(p.hype), pool }; });
}

async function listComposites(): Promise<Card[]> {
  const out: Card[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const u: string = `${MONTRA_API}/api/composites?show=priced&limit=100${cursor ? `&cursor=${cursor}` : ""}`;
    const j = await fetch(u).then((r) => r.json());
    out.push(...(j.composites as ApiCard[]).map(toCard));
    cursor = j.next; if (!cursor) break;
  }
  return out;
}

const details = new Map<string, { at: number; p: Promise<Composite> }>();
/** One composite, shared by whoever asks within 15 s (a row under the pointer is fetched before the click). */
export function loadComposite(a: string, fresh = false): Promise<Composite> {
  const k = a.toLowerCase(), hit = details.get(k);
  if (!fresh && hit && Date.now() - hit.at < 15000) return hit.p;
  const p = readComposite(k); details.set(k, { at: Date.now(), p }); p.catch(() => details.delete(k));
  return p;
}
async function readComposite(a: string): Promise<Composite> {
  // the first read may already be on its way: index.html asks for it before this code arrives. Used once, then always fresh.
  const w = window as unknown as { __comp?: { a: string; p: Promise<any> } }, early = w.__comp?.a === a ? await w.__comp.p : null; w.__comp = undefined;
  const j = early ?? await fetch(`${MONTRA_API}/api/composites/${a}`).then((r) => { if (!r.ok) throw new Error("This composite could not be read."); return r.json(); });
  const imgs = new Map<string, string | undefined>((j.legs ?? []).map((l: { address: string; imageUrl?: string }) => [l.address.toLowerCase(), l.imageUrl]));
  const legs: Leg[] = [...j.recipe].sort((x: { position: number }, y: { position: number }) => x.position - y.position).map((l: Record<string, unknown>) => {
    const hops = ((l.route as { hops?: Record<string, unknown>[] } | null)?.hops ?? []) as { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string; kind: string; venue: string | null }[];
    return {
      address: l.address as Address, symbol: (l.symbol as string) ?? "?", name: l.name as string, kind: l.kind as string, decimals: (l.decimals as number) ?? 18,
      usd: (l.usd as number) ?? null, position: l.position as number, claims: !!l.claims, rewards: (l.rewards as string) ?? "none", role: (l.role as string) ?? "core",
      weightBps: (l.weightBps as number) ?? null, image: logoFor(l.symbol as string, imgs.get((l.address as string).toLowerCase()) ?? (l.imageUrl as string | undefined)),
      route: l.kind === "wrapped" ? [] : hops.map(key), venues: hops.map((h) => h.venue ?? (h.kind === "wrap" ? "wrap" : "Montra")),
    };
  });
  const main = (j.pools ?? []).find((p: { main: boolean }) => p.main) ?? null;
  return {
    address: j.address, symbol: j.symbol ?? "?", name: j.name ?? j.symbol ?? "Composite", byMontra: !!j.byMontra, holders: j.holders ?? 0,
    supply: BigInt(j.supply ?? 0), claimMask: BigInt(j.claimMask ?? 0), valueHype: Number(j.value?.hype ?? 0), valueUsd: j.value?.usd ?? null,
    change24h: j.value?.change24hPct ?? null, hypeUsd: j.hypeUsd ?? 0,
    pool: main && E(main.depthHype) > 0.05
      ? { ...key({ currency0: NATIVE, currency1: j.address, fee: main.fee, tickSpacing: main.tickSpacing, hooks: NATIVE }), price: Number(main.price), depthHype: E(main.depthHype), premiumBps: j.pool?.premiumBps ?? null, volume24hHype: E(main.volume24hHype) }
      : null,
    legs, stranded: (j.stranded ?? []).map(String), inKindOnly: !!j.inKindOnly, createdAt: j.createdAt,
  };
}

// ------------------------------------------------------------------ single steps

const isWrap = (k: PoolKey) => k.currency0 === NATIVE && k.currency1.toLowerCase() === WHYPE.toLowerCase() && k.fee === 0 && k.tickSpacing === 0;
const isOutside = (k: PoolKey) => k.fee === 0 && k.tickSpacing === 0 && k.hooks !== NATIVE && k.currency0 !== NATIVE;

async function quoteV4(k: PoolKey, zeroForOne: boolean, amountIn: bigint): Promise<bigint> {
  const r = await pub.simulateContract({ address: QUOTER, abi: QUOTER_ABI, functionName: "quoteExactInputSingle", args: [{ poolKey: k, zeroForOne, exactAmount: amountIn, hookData: "0x" }] });
  return r.result[0];
}
async function quoteOutside(pool: Address, zeroForOne: boolean, amountIn: bigint): Promise<bigint> {
  if (!ROUTER) throw new Error("outside pools are quoted by the router");
  try {
    await pub.call({ to: ROUTER, data: encodeFunctionData({ abi: ROUTER_ABI, functionName: "quoteOutside", args: [pool, zeroForOne, amountIn] }) });
  } catch (e) {
    const data = (e as { data?: `0x${string}`; cause?: { data?: `0x${string}` } }).data ?? (e as { cause?: { data?: `0x${string}` } }).cause?.data;
    if (data) { const d = decodeErrorResult({ abi: ROUTER_ABI, data }); if (d.errorName === "Quote") return d.args[0] as bigint; }
  }
  throw new Error("This outside pool would not quote.");
}

/** Exact input along a path of steps, starting from `tokenIn`. */
export async function quotePath(path: PoolKey[], tokenIn: Address, amountIn: bigint): Promise<bigint> {
  let cur = tokenIn.toLowerCase(), amt = amountIn;
  for (const k of path) {
    if (isWrap(k)) { cur = cur === NATIVE ? WHYPE.toLowerCase() : NATIVE; continue; }
    const z = cur === k.currency0.toLowerCase();
    amt = isOutside(k) ? await quoteOutside(k.hooks, z, amt) : await quoteV4(k, z, amt);
    cur = (z ? k.currency1 : k.currency0).toLowerCase();
  }
  return amt;
}
const reversed = (r: PoolKey[]) => [...r].reverse();

// ------------------------------------------------------------------ routes in and out

/** What one whole share holds, base units by leg (scaled for any size: minting and redeeming are linear). Read once a minute. */
const holds = new Map<string, { at: number; p: Promise<readonly bigint[]> }>();
export function perShare(c: Composite): Promise<readonly bigint[]> {
  const hit = holds.get(c.address);
  if (hit && Date.now() - hit.at < 60000) return hit.p;
  const p = pub.readContract({ address: c.address, abi: COMPOSITE_ABI, functionName: "previewMint", args: [10n ** 18n] });
  holds.set(c.address, { at: Date.now(), p }); p.catch(() => holds.delete(c.address));
  return p;
}
const scale = (one: readonly bigint[], shares: bigint) => one.map((x) => (x * shares) / 10n ** 18n);

export type Route = { id: "pool" | "zap" | "bags" | "redeem" | "kind"; label: string; out: bigint; ok: boolean; why?: string; detail?: LegCost[]; extra?: Record<string, unknown> };
export type LegCost = { symbol: string; image?: string; valueHype: number; costHype: number; venue: string; note?: string };

export const legValueHype = (c: Composite, l: Leg, amount: bigint) => (l.usd != null && c.hypeUsd ? (Number(amount) / 10 ** l.decimals) * l.usd / c.hypeUsd : 0);

export async function poolBuyQuote(c: Composite, hypeIn: bigint): Promise<Route> {
  if (!c.pool) return { id: "pool", label: "Its pool", out: 0n, ok: false, why: "No pool deep enough to trade in" };
  try { return { id: "pool", label: "Its pool", out: await quoteV4(c.pool, true, hypeIn), ok: true }; }
  catch { return { id: "pool", label: "Its pool", out: 0n, ok: false, why: "The pool would not quote this size" }; }
}

/** Buy through the zap: size the shares so the HYPE covers them, and read what each token cost. */
/** `exact` runs a second simulation at the final size: used right before sending. On screen one is enough (the size is scaled). */
export async function zapBuyQuote(c: Composite, hypeIn: bigint, to: Address, exact = false): Promise<Route> {
  if (c.inKindOnly) return { id: "zap", label: "Mint", out: 0n, ok: false, why: "A token inside has no path from HYPE" };
  const routes = c.legs.map((l) => l.route);
  // simulate from WHYPE's address (it holds HYPE); where a node refuses calls from a contract, from the visitor's own wallet
  let from: Address = WHYPE;
  const sim = async (shares: bigint): Promise<bigint[]> => {
    try { return await simFrom(shares, from); }
    catch (e) { if (from === WHYPE && to !== "0x000000000000000000000000000000000000bEEF") { from = to; return simFrom(shares, from); } throw e; }
  };
  const simFrom = async (shares: bigint, account: Address) => {
    const r = await pub.simulateContract({
      account, address: ZAP, abi: ZAP_ABI, functionName: "zapIn", value: hypeIn * 2n,
      args: [{ composite: c.address, shares, routes, maxSpend: routes.map(() => hypeIn * 2n), to, deadline: BigInt(Math.floor(Date.now() / 1000) + 900) }],
    });
    return r.result as bigint[];
  };
  try {
    const s0 = (hypeIn * 10n ** 18n) / parseEther(String((c.valueHype * 1.01).toFixed(12)));
    const [first, one] = await Promise.all([sim(s0), perShare(c)]);
    let spent = first, total = spent.reduce((a, b) => a + b, 0n);
    const shares = (s0 * hypeIn * 994n) / (total * 1000n); // land just under the HYPE sent, room for prices to move
    if (exact) { spent = await sim(shares); total = spent.reduce((a, b) => a + b, 0n); }
    else { spent = spent.map((x) => (x * shares) / s0); total = (total * shares) / s0; }
    const need = scale(one, shares);
    const detail = c.legs.map((l, i) => ({ symbol: l.symbol, image: l.image, valueHype: legValueHype(c, l, need[i]), costHype: E(spent[i]), venue: l.venues.filter((v) => v !== "wrap").join(" → ") || "wrap" }));
    return { id: "zap", label: "Mint from its tokens", out: shares, ok: total <= hypeIn, detail, extra: { spent, total } };
  } catch (e) {
    return { id: "zap", label: "Mint from its tokens", out: 0n, ok: false, why: "The zap would not quote this size" };
  }
}

export async function poolSellQuote(c: Composite, shares: bigint): Promise<Route> {
  if (!c.pool) return { id: "pool", label: "Sell in its pool", out: 0n, ok: false, why: "No pool deep enough to trade in" };
  try { return { id: "pool", label: "Sell in its pool", out: await quoteV4(c.pool, false, shares), ok: true }; }
  catch { return { id: "pool", label: "Sell in its pool", out: 0n, ok: false, why: "The pool would not quote this size" }; }
}

/** Redeem and sell each token (keepMask: tokens to take in kind instead). */
export async function redeemSellQuote(c: Composite, shares: bigint, keepMask = 0n): Promise<Route> {
  try {
    const out = scale(await perShare(c), shares);
    let total = 0n; let unq = 0;
    const detail: LegCost[] = await Promise.all(c.legs.map(async (l, i) => {
      const v = legValueHype(c, l, out[i]);
      if ((keepMask >> BigInt(i)) & 1n) return { symbol: l.symbol, image: l.image, valueHype: v, costHype: v, venue: "kept", note: "in kind" };
      if (l.address.toLowerCase() === WHYPE.toLowerCase()) { total += out[i]; return { symbol: l.symbol, image: l.image, valueHype: v, costHype: E(out[i]), venue: "unwrap" }; }
      if (!l.route.length || out[i] === 0n) { unq++; return { symbol: l.symbol, image: l.image, valueHype: v, costHype: 0, venue: "in kind", note: "no path to HYPE: sent as tokens" }; }
      try { const q = await quotePath(reversed(l.route), l.address, out[i]); total += q; return { symbol: l.symbol, image: l.image, valueHype: v, costHype: E(q), venue: l.venues.filter((x) => x !== "wrap").reverse().join(" → ") }; }
      catch { unq++; return { symbol: l.symbol, image: l.image, valueHype: v, costHype: 0, venue: "in kind", note: ROUTER ? "would not quote: sent as tokens" : "quoted once the router is live" }; }
    }));
    return { id: "redeem", label: "Redeem and sell its tokens", out: total, ok: total > 0n, detail, extra: { unquoted: unq, amounts: out } };
  } catch { return { id: "redeem", label: "Redeem and sell its tokens", out: 0n, ok: false, why: "Redeem would not quote" }; }
}

// ------------------------------------------------------------------ your bags

export type Bags = { have: bigint[]; full: bigint; coverPct: number };
/** What the wallet already holds of each token, and how many whole shares that covers. */
export async function bagsOf(c: Composite, who: Address): Promise<Bags> {
  const have = await Promise.all(c.legs.map((l) => pub.readContract({ address: l.address, abi: ERC20_ABI, functionName: "balanceOf", args: [who] }).catch(() => 0n)));
  const one = await perShare(c);
  let full = -1n;
  for (let i = 0; i < one.length; i++) { if (one[i] === 0n) continue; const s = (have[i] * 10n ** 18n) / one[i]; if (full < 0n || s < full) full = s; }
  const valShare = c.legs.reduce((a, l, i) => a + legValueHype(c, l, one[i]), 0);
  const valHave = c.legs.reduce((a, l, i) => a + Math.min(legValueHype(c, l, have[i]), legValueHype(c, l, one[i]) * 1e6), 0);
  return { have, full: full < 0n ? 0n : full, coverPct: valShare ? Math.min(1, valHave / valShare) : 0 };
}

/** Mint `shares` using what the wallet holds and buying the gap: how much HYPE each missing token needs, with a cushion (0.8% unless asked for more)
 *  (whatever is bought beyond the need comes back as tokens). */
export async function bagsQuote(c: Composite, shares: bigint, bags: Bags, headBps = 80): Promise<{ use: bigint[]; spend: bigint[]; hype: bigint; savedHype: number }> {
  const need = scale(await perShare(c), shares).map((x) => x + 1n);
  const use = need.map((n, i) => (bags.have[i] < n ? bags.have[i] : n));
  const spend = await Promise.all(c.legs.map(async (l, i) => {
    const gap = need[i] - use[i];
    if (gap <= 0n) return 0n;
    if (l.address.toLowerCase() === WHYPE.toLowerCase()) return gap;
    // ask what about the right amount buys, then size it to the gap plus the cushion for prices to move
    let s = parseEther(Math.max(legValueHype(c, l, gap) * 1.01, 1e-9).toFixed(18));
    for (let k = 0; k < 3; k++) {
      const got = await quotePath(l.route, NATIVE, s).catch(() => 0n);
      if (got === 0n) { s *= 2n; continue; }
      s = (s * gap * BigInt(10000 + headBps)) / (got * 10000n);
      break;
    }
    return s;
  }));
  const hype = spend.reduce((a, b) => a + b, 0n);
  const savedHype = c.legs.reduce((a, l, i) => a + legValueHype(c, l, use[i]), 0);
  return { use, spend, hype, savedHype };
}

// ------------------------------------------------------------------ arbitrage

export type Arb = { dir: "poolToRedeem" | "mintToPool"; hypeIn: bigint; out: bigint; profit: bigint; shares?: bigint; spent?: bigint[] } | null;
async function tryArb(c: Composite, s: bigint, to: Address, only?: "poolToRedeem" | "mintToPool"): Promise<Arb[]> {
  const out: Arb[] = [];
  if (!c.pool) return out;
  const down = async () => {
    // pool under value: buy in the pool, redeem, sell the tokens
    const sh = await quoteV4(c.pool!, true, s).catch(() => 0n);
    if (sh === 0n) return;
    const r = await redeemSellQuote(c, sh);
    if (r.ok && !(r.extra?.unquoted as number)) out.push({ dir: "poolToRedeem", hypeIn: s, out: r.out, profit: r.out - s });
  };
  const up = async () => {
    // pool over value: mint through the zap, sell in the pool
    const z = await zapBuyQuote(c, s, to);
    if (!z.ok) return;
    const o = await quoteV4(c.pool!, false, z.out).catch(() => 0n);
    out.push({ dir: "mintToPool", hypeIn: s, out: o, profit: o - s, shares: z.out, spent: z.extra?.spent as bigint[] });
  };
  await Promise.all([only !== "mintToPool" && down(), only !== "poolToRedeem" && up()]);
  return out;
}
/** Tries a few sizes in both directions and returns the best gain after costs (gas left out: about 0.002 HYPE). */
export async function findArb(c: Composite, to: Address): Promise<{ best: Arb; tried: number }> {
  if (!c.pool) return { best: null, tried: 0 };
  const sizes = ["0.05", "0.25", "1", "4"].map((x) => parseEther(x)).filter((x) => E(x) < c.pool!.depthHype * 1.5);
  const tries = await Promise.all(sizes.map((s) => tryArb(c, s, to)));
  let best: Arb = null;
  const both = tries.flat();
  // a gap was found: try sizes around the best one, where the gain is largest
  const lead = both.filter(Boolean).sort((x, y) => (y!.profit > x!.profit ? 1 : -1))[0];
  if (lead && lead.profit > 0n) both.push(...(await Promise.all([lead.hypeIn / 2n, (lead.hypeIn * 3n) / 2n, lead.hypeIn * 2n].map((s) => tryArb(c, s, to, lead.dir)))).flat());
  for (const a of both) if (a && (!best || a.profit > best.profit)) best = a;
  const tried = sizes.length;
  return { best, tried };
}

export const fmt = (x: bigint | number, d = 4) => {
  const n = typeof x === "bigint" ? Number(formatEther(x)) : x;
  if (n === 0) return "0";
  if (Math.abs(n) < 10 ** -d) return n.toExponential(1);
  return n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: Math.min(2, d) });
};

// ------------------------------------------------------------------ basket swap

export type SwapQuote = { sharesOut: bigint; spend: bigint[]; proceeds: bigint; spendTotal: bigint; back: bigint; shared: string[] };
/** Redeem `sharesIn` of `from`, keep the tokens `to` also holds, sell the rest, buy what is missing, mint `to`. */
export async function swapQuote(from: Composite, sharesIn: bigint, to: Composite, headBps = 80): Promise<SwapQuote> {
  const outA = scale(await perShare(from), sharesIn);
  const idxB = new Map(to.legs.map((l, j) => [l.address.toLowerCase(), j]));
  let shares = parseEther(((E(sharesIn) * from.valueHype) / to.valueHype * 0.985).toFixed(18));
  let q: Awaited<ReturnType<typeof bagsQuote>> | null = null; let proceeds = 0n;
  const one = await perShare(to), have = to.legs.map((l) => { const i = from.legs.findIndex((x) => x.address.toLowerCase() === l.address.toLowerCase()); return i < 0 ? 0n : outA[i]; });
  for (let pass = 0; pass < 4; pass++) {
    const need = scale(one, shares);
    const [sold, bought] = await Promise.all([
      Promise.all(from.legs.map((l, i) => {
        const j = idxB.get(l.address.toLowerCase()), keep = j == null ? 0n : need[j], sell = outA[i] > keep ? outA[i] - keep : 0n;
        if (sell === 0n) return 0n;
        if (l.address.toLowerCase() === WHYPE.toLowerCase()) return sell;
        return l.route.length ? quotePath(reversed(l.route), l.address, sell).catch(() => 0n) : 0n;
      })),
      bagsQuote(to, shares, { have, full: 0n, coverPct: 0 }, headBps),
    ]);
    proceeds = sold.reduce((x, y) => x + y, 0n); q = bought;
    // settle where what is bought costs just under what is sold (0.4% to 1% to spare)
    if (q.hype === 0n || (q.hype <= (proceeds * 996n) / 1000n && q.hype >= (proceeds * 990n) / 1000n)) break;
    const mine = E(proceeds - q.hype) * 0.994 / to.valueHype; // the HYPE left (or missing), in shares
    shares = pass === 3 ? shares : parseEther(Math.max(1e-9, E(shares) + mine - E(proceeds) * 0.007 / to.valueHype).toFixed(18));
  }
  const spendTotal = q!.hype;
  const back = proceeds > spendTotal ? proceeds - spendTotal : 0n;
  return {
    sharesOut: shares, spend: q!.spend, proceeds, spendTotal, back,
    shared: to.legs.filter((l) => from.legs.some((x) => x.address.toLowerCase() === l.address.toLowerCase())).map((l) => l.symbol),
  };
}
