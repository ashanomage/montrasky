// Composites, with Sextant: every Montra composite, and the cheapest way in and out of each, worked on chain.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { formatEther, getAddress, isAddress, parseEther, type Address } from "viem";
import { usd, usdShort, int, short, ago, trace, txUrl, type Place } from "../api";
import type { Sky } from "../sky/Sky";
import { COMPOSITE_ABI, ROUTER, pub, readable } from "../sextant/chain";
import * as chain from "../sextant/chain";
import {
  bagsOf, bagsQuote, findArb, fmt, loadComposite, poolBuyQuote, poolSellQuote, redeemSellQuote, swapQuote, zapBuyQuote,
  type Arb, type Bags, type Card, type Composite, type Feed, type LegCost, type TapeEvent, type Route, type SwapQuote,
} from "../sextant/quote";
import { Limit, limitNow, pctTxt as limitTxt, useLimit } from "./Slip";
import * as act from "../sextant/actions";
import { useWallet, wallet } from "../sextant/useWallet";
import { Close, Skeleton } from "./WalletPanel";
import { Inside } from "./CompositeIntel";
import { Flow, GapBar, GapDial } from "./CompositeViz";
import type { Nav } from "../App";

const DUMMY = "0x000000000000000000000000000000000000bEEF" as Address;
// tokens bought inside a swap, or to fill a gap, are bought with a cushion that comes back as loose tokens: never more than 2%
const HEAD_MAX = 200;
const up = (x: bigint, bps: number) => (x * BigInt(10000 + bps)) / 10000n, down = (x: bigint, bps: number) => (x * BigInt(10000 - bps)) / 10000n;
/** What a route costs against the value of what it gives, in words (a pool under value gives more than it takes). */
const costTxt = (x: number) => (x < -0.0005 ? `${pctTxt(-x)} better than value` : x < 0.0005 ? "at value" : `costs ${pctTxt(x)} against value`);
const pctTxt = (x: number) => (Math.abs(x) < 0.0005 ? "0.0%" : (x * 100).toFixed(Math.abs(x) < 0.1 ? 2 : 1) + "%");

const GAS_MIN = parseEther("0.003"); // always kept back when a cushion is added
const GAS = parseEther("0.01"); // left in the wallet by "Max", so the transaction itself can be paid for

export function Composites({ feed, sel, sky, nav, onOpen, onClose }: { feed: Feed | null; sel: string | null; sky: RefObject<Sky | null>; nav: Nav; onOpen: (c: Composite | null) => void; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key !== "Escape" || document.querySelector(".wp-scrim")) return; sel ? nav.composite(null) : onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [sel, onClose]);
  useEffect(() => { if (!sel) onOpen(null); }, [sel, onOpen]);
  return (
    <aside className="panel wide sx" aria-label="Composites">
      {sel ? (
        <Detail key={sel} a={sel} feed={feed} sky={sky} nav={nav} onOpen={onOpen} onClose={onClose} />
      ) : (
        <>
          <div className="panel-head">
            <div>
              <p className="label">Composites · Sextant</p>
              <h2 className="panel-title">One token, a whole basket.<br /><em>The cheapest way in and out.</em></h2>
            </div>
            <div className="head-actions"><button type="button" className="icon-btn" onClick={onClose} aria-label="Close composites"><Close /></button></div>
          </div>
          <div className="panel-body">
            <Explainer />
            {feed && <Tape feed={feed} nav={nav} />}
            {!feed ? <Skeleton n={7} /> : <List cards={feed.cards} sky={sky} onPick={(a) => nav.composite(a)} />}
          </div>
        </>
      )}
    </aside>
  );
}

const SAY: Record<string, string> = { mint: "minted", redeem: "redeemed", pool_buy: "bought in the pool", pool_sell: "sold in the pool", buy: "minted with HYPE", sell: "redeemed to HYPE", harvest: "rewards collected", create: "created" };
/** What is happening to composites on chain right now. */
function Tape({ feed, nav }: { feed: Feed; nav: Nav }) {
  const ev = feed.events.filter((e): e is TapeEvent => !!SAY[e.k]).slice(0, 3);
  if (!ev.length && !feed.stats) return null;
  return (
    <section className="tape" aria-label="Composites on chain, live">
      {feed.stats && feed.stats.day.n > 0 && <p className="tape-lead"><b className="mono">{int(feed.stats.day.n)}</b> arbitrages closed a gap in the last 24 hours, moving <b className="mono gold">{feed.stats.day.hype.toFixed(1)} HYPE</b>.</p>}
      <ul>{ev.map((e) => <li key={e.id}><button type="button" onClick={() => nav.composite(e.c)}><i className="live-pip" aria-hidden="true" /><b>{e.s}</b><span>{e.sh ? `${fmt(e.sh, 3)} ${SAY[e.k]}` : SAY[e.k]}</span><span className="mono dim r">{ago(e.t)}</span></button></li>)}</ul>
    </section>
  );
}

function Explainer() {
  const [hide, setHide] = useState(() => localStorage.getItem("sx.intro") === "1");
  if (hide) return null;
  return (
    <section className="sx-explain" aria-label="How Sextant works">
      <ol>
        <li><b>Pick a composite and look inside.</b> One token that holds a fixed mix of Montra tokens. The Inside tab x-rays who really holds each of them, from Sky's index of every transfer.</li>
        <li><b>Sextant prices every route.</b> Its pool, minting from its tokens, or the tokens you already hold, quoted on chain right now.</li>
        <li><b>Sign once.</b> The best route, a swap between two baskets or an arbitrage runs in one transaction from your wallet, and stops by itself if prices move past your limit (5% unless you change it).</li>
      </ol>
      <button type="button" className="link" onClick={() => { localStorage.setItem("sx.intro", "1"); setHide(true); }}>Got it</button>
    </section>
  );
}

function List({ cards, sky, onPick }: { cards: Card[]; sky: RefObject<Sky | null>; onPick: (a: string) => void }) {
  const point = (a: string | null) => { sky.current?.orrery?.glow(a); if (a) loadComposite(a).catch(() => {}); };
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"held" | "gap" | "holders">("held");
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    let r = cards.filter((c) => !t || c.symbol.toLowerCase().includes(t) || c.name.toLowerCase().includes(t) || c.legs.some((l) => l.symbol.toLowerCase().includes(t)));
    if (sort === "gap") r = [...r].sort((a, b) => Math.abs(b.pool?.premiumBps ?? 0) - Math.abs(a.pool?.premiumBps ?? 0));
    if (sort === "holders") r = [...r].sort((a, b) => b.holders - a.holders);
    return r;
  }, [cards, q, sort]);
  return (
    <>
      <div className="sx-tools">
        <input className="sx-search" placeholder="Search a composite or a token inside" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search composites" />
        <div className="seg sm" role="group" aria-label="Sort">
          {([["held", "Largest"], ["gap", "Price gap"], ["holders", "Holders"]] as const).map(([id, l]) => (
            <button key={id} type="button" className={sort === id ? "on" : ""} aria-pressed={sort === id} onClick={() => setSort(id)}>{l}</button>
          ))}
        </div>
      </div>
      <ul className="rows sx-list">
        {rows.map((c) => (
          <li key={c.address}>
            <button type="button" className="row sx-row" onClick={() => onPick(c.address)} onPointerEnter={() => point(c.address)} onPointerLeave={() => point(null)} onFocus={() => point(c.address)}>
              <Stack legs={c.legs} />
              <span className="sx-name">
                <span className="sym">{c.symbol}</span>
                <span className="dim sx-sub">{c.legs.length} tokens{c.byMontra ? " · by Montra" : ""}{c.house ? " · not Montra's" : ""}</span>
              </span>
              <GapBar bps={c.pool?.premiumBps ?? null} />
              <span className="sx-val">
                <span className="mono gold">{c.valueUsd != null ? usd(c.valueUsd, 2) : "—"}</span>
                <Gap bps={c.pool?.premiumBps ?? null} />
              </span>
            </button>
          </li>
        ))}
        {!rows.length && <li className="empty">No composite matches that.</li>}
      </ul>
    </>
  );
}

function Stack({ legs }: { legs: { symbol: string; image?: string }[] }) {
  return (
    <span className="stack" aria-hidden="true">
      {legs.slice(0, 4).map((l, i) => (l.image ? <img key={i} src={l.image} alt="" width={22} height={22} /> : <i key={i}>{l.symbol.slice(0, 1)}</i>))}
      {legs.length > 4 && <i className="more">+{legs.length - 4}</i>}
    </span>
  );
}

function Gap({ bps }: { bps: number | null }) {
  if (bps == null) return <span className="dim sx-gap">no pool</span>;
  if (Math.abs(bps) < 5) return <span className="dim sx-gap">at value</span>;
  return <span className={`sx-gap ${bps < 0 ? "pos" : "neg"}`}>{(Math.abs(bps) / 100).toFixed(2)}% {bps < 0 ? "under" : "over"}</span>;
}

// ------------------------------------------------------------------ one composite

type Tab = "inside" | "buy" | "sell" | "swap" | "arb";

function Detail({ a, feed, sky, nav, onOpen, onClose }: { a: string; feed: Feed | null; sky: RefObject<Sky | null>; nav: Nav; onOpen: (c: Composite | null) => void; onClose: () => void }) {
  const cards = feed?.cards ?? [];
  const [c, setC] = useState<Composite | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("buy");
  const [nonce, setNonce] = useState(0);
  const { session } = useWallet();
  const [held, setHeld] = useState<bigint | null>(null);
  useEffect(() => { let on = true; const get = () => loadComposite(a, nonce > 0).then((x) => on && setC(x)).catch((e) => on && setErr(readable(e))); get(); const t = setInterval(() => document.visibilityState === "visible" && get(), 30000); return () => { on = false; clearInterval(t); }; }, [a, nonce]);
  useEffect(() => { if (c) onOpen(c); }, [c?.address, onOpen]);
  useEffect(() => {
    if (!session || !c) { setHeld(null); return; }
    pub.readContract({ address: c.address, abi: COMPOSITE_ABI, functionName: "balanceOf", args: [session.address] }).then(setHeld).catch(() => setHeld(null));
  }, [session, c, nonce]);
  const done = () => { setNonce((n) => n + 1); wallet.refresh(); };

  return (
    <>
      <div className="panel-head">
        <div className="tok-head">
          <button type="button" className="icon-btn back" onClick={() => nav.composite(null)} aria-label="All composites">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M12 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
          {c && <span className="stack head-stack" aria-hidden="true">{c.legs.filter((l) => l.role === "core").slice(0, 3).map((l, i) => (l.image ? <img key={i} src={l.image} alt="" width={30} height={30} /> : <i key={i}>{l.symbol.slice(0, 1)}</i>))}</span>}
          <div>
            <p className="label">Composite{c?.byMontra ? " · by Montra" : ""}</p>
            <h2 className="tok-name">{c ? <>{c.symbol} <span className="dim sx-fullname">{c.name !== c.symbol ? c.name : ""}</span></> : err ?? "…"}</h2>
          </div>
        </div>
        <div className="head-actions"><button type="button" className="icon-btn" onClick={onClose} aria-label="Close composites"><Close /></button></div>
      </div>
      <div className="panel-body">
        {!c ? (err ? <p className="empty">{err}</p> : <Skeleton n={7} />) : (
          <>
            <Mix c={c} />
            <div className="sx-hero">
              <GapDial bps={c.pool?.premiumBps ?? null} price={c.pool?.price ?? null} value={c.valueHype} />
              <dl className="sx-nums">
                <div><dt>One share is worth</dt><dd className="mono gold">{c.valueUsd != null ? usd(c.valueUsd, 2) : "—"}</dd></div>
                <div><dt>{session ? "You hold" : "Held in it"}</dt><dd className="mono">{session ? (held != null ? fmt(held) : "…") : c.valueUsd != null ? usdShort(c.valueUsd * Number(formatEther(c.supply))) : "—"}</dd></div>
                <div><dt>Holders</dt><dd className="mono">{int(c.holders)}</dd></div>
              </dl>
            </div>
            {c.stranded.length > 0 && <p className="sx-note warn">{c.stranded.length} token{c.stranded.length > 1 ? "s" : ""} inside pay holder rewards this composite can never collect. Those rewards are lost for good.</p>}
            <div className="seg sx-tabs" role="tablist" aria-label="What to do">
              {([["buy", "Buy"], ["sell", "Sell"], ["swap", "Swap"], ["arb", "Arbitrage"], ["inside", "Inside"]] as const).map(([id, l]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{l}</button>
              ))}
            </div>
            {tab === "inside" && <Inside c={c} nav={nav} />}
            {tab === "buy" && <BuyTab c={c} sky={sky} onDone={done} />}
            {tab === "sell" && <SellTab c={c} held={held} onDone={done} />}
            {tab === "swap" && <SwapTab c={c} held={held} cards={cards} onDone={done} onPick={(x) => nav.composite(x)} />}
            {tab === "arb" && <ArbTab c={c} feed={feed} onDone={done} />}
          </>
        )}
      </div>
    </>
  );
}

function Mix({ c }: { c: Composite }) {
  const core = c.legs.filter((l) => l.role === "core");
  const total = core.reduce((a, l) => a + (l.weightBps ?? 0), 0) || 1;
  return (
    <div className="mix">
      <div className="mix-bar" aria-hidden="true">
        {core.map((l, i) => <span key={l.address} style={{ flexGrow: Math.max(0.01, (l.weightBps ?? 0) / total), opacity: 1 - (i % 4) * 0.18 }} />)}
      </div>
      <ul className="mix-legend">
        {core.map((l) => (
          <li key={l.address}>
            {l.image ? <img src={l.image} alt="" width={18} height={18} /> : <i aria-hidden="true" />}
            <span>{l.symbol}</span>
            <span className="mono dim">{l.weightBps != null ? (l.weightBps / 100).toFixed(1) + "%" : "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ shared bits

/** A quote that follows its inputs (`busy` while they change) and refreshes itself quietly every 20 s while the tab is seen. */
function useQuote<T>(fn: () => Promise<T>, deps: unknown[], delay = 300) {
  const [v, setV] = useState<T | null>(null);
  const [busy, setBusy] = useState(true);
  const seq = useRef(0), f = useRef(fn), ran = useRef(false); f.current = fn;
  useEffect(() => {
    const me = ++seq.current; setBusy(true);
    const run = () => f.current().then((x) => { if (seq.current === me) { setV(x); setBusy(false); } }).catch(() => { if (seq.current === me) { setV(null); setBusy(false); } });
    const t = setTimeout(run, ran.current ? delay : 0); ran.current = true;
    const again = setInterval(() => document.visibilityState === "visible" && !document.querySelector(".sx-go .btn-gold[data-run]") && run(), 20000);
    return () => { seq.current++; clearTimeout(t); clearInterval(again); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { v, busy };
}

type Tok = { symbol: string; logos: (string | undefined)[] };
const HYPE_TOK: Tok = { symbol: "HYPE", logos: ["/logos/HYPE.svg"] };
const compTok = (c: Composite): Tok => ({ symbol: c.symbol, logos: c.legs.filter((l) => l.role === "core").map((l) => l.image) });

function TokChip({ t }: { t: Tok }) {
  return (
    <span className="tokchip">
      <span className="stack sm" aria-hidden="true">
        {t.logos.slice(0, 3).map((u, i) => (u ? <img key={i} src={u} alt="" width={20} height={20} /> : <i key={i} className="tkb">{t.symbol.slice(0, 1)}</i>))}
      </span>
      <span>{t.symbol}</span>
    </span>
  );
}

function Amount({ value, onChange, token, max, label, usdEach, keep = 0n }: { value: string; onChange: (v: string) => void; token: Tok; max?: bigint | null; label: string; usdEach?: number | null; keep?: bigint }) {
  const n = Number(value || 0);
  return (
    <div className="xbox">
      <div className="xbox-top">
        <label className="xbox-label" htmlFor="sx-amt">{label}</label>
        {max != null && (
          <span className="xbox-bal">
            Balance <span className="mono">{fmt(max)}</span>
            <button type="button" className="xbox-max" onClick={() => onChange(formatEther(max > keep ? max - keep : 0n))}>Max</button>
          </span>
        )}
      </div>
      <div className="xbox-row">
        <input id="sx-amt" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))} placeholder="0" />
        <TokChip t={token} />
      </div>
      <div className="xbox-foot mono">{usdEach && n ? usd(n * usdEach, 2) : "\u00a0"}</div>
    </div>
  );
}

function Receive({ label, out, token, sub, busy }: { label: string; out: bigint | null; token: Tok; sub?: string; busy?: boolean }) {
  return (
    <div className="xbox out" aria-busy={busy}>
      <div className="xbox-top"><span className="xbox-label">{label}</span></div>
      <div className="xbox-row">
        <span className={`xbox-val mono${busy ? " busy" : ""}`}>{out != null ? fmt(out) : "0"}</span>
        <TokChip t={token} />
      </div>
      <div className="xbox-foot">{sub ?? "\u00a0"}</div>
    </div>
  );
}

/** One line per route: what it gives, best marked. Routes that cannot run are not offered as buttons. */
function RouteCard({ r, best, chosen, onPick, unit, sub, needsRouter }: { r: Route; best: boolean; chosen: boolean; onPick: () => void; unit: string; sub?: string; needsRouter?: boolean }) {
  if (needsRouter && !ROUTER) return null;
  if (!r.ok) return <div className="route off"><span className="route-radio" aria-hidden="true" /><span className="route-name">{r.label}</span><span className="dim route-why r">{r.why}</span></div>;
  return (
    <button type="button" className={`route${chosen ? " on" : ""}`} onClick={onPick} aria-pressed={chosen}>
      <span className="route-radio" aria-hidden="true" />
      <span className="route-main">
        <span className="route-name">{r.label}{best && <span className="route-best">Best</span>}</span>
        {sub && <span className="dim route-sub">{sub}</span>}
      </span>
      <span className="route-out r"><span className="mono">{fmt(r.out)}</span> <span className="dim">{unit}</span></span>
    </button>
  );
}

function Breakdown({ rows, title }: { rows: LegCost[]; title: string }) {
  return (
    <details className="sx-break">
      <summary>{title}</summary>
      <table>
        <thead><tr><th>Token</th><th>Path</th><th className="r">Worth</th><th className="r">Costs you</th></tr></thead>
        <tbody>
          {rows.map((x) => {
            const d = x.valueHype ? x.costHype / x.valueHype - 1 : 0;
            return (
              <tr key={x.symbol}>
                <td>{x.symbol}</td><td className="dim">{x.note ?? x.venue}</td>
                <td className="r mono">{x.valueHype.toFixed(4)}</td>
                <td className={`r mono ${Math.abs(d) > 0.01 ? "warnc" : ""}`}>{x.costHype.toFixed(4)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="dim sx-fine">In HYPE. "Worth" is the token at its market price; the gap is the pool fee plus price impact. A red figure is where most of your cost sits.</p>
    </details>
  );
}

function Go({ label, disabled, run, hint, done = "Done. It is in your wallet." }: { label: string; disabled?: boolean; run: (step: act.Step) => Promise<unknown>; hint?: string; done?: string }) {
  const { session } = useWallet();
  const [step, setStep] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string; h?: string | null } | null>(null);
  const click = async () => {
    setMsg(null);
    try {
      if (!session) { await wallet.need(); return; }
      await run(setStep);
      setMsg({ ok: true, t: done, h: chain.lastTx });
    } catch (e) { setMsg({ ok: false, t: readable(e) }); } finally { setStep(null); }
  };
  return (
    <div className="sx-go">
      <button type="button" className="btn-gold wide" onClick={click} disabled={(!!session && disabled) || !!step} data-run={step ? "" : undefined}>
        {step ?? (session ? label : "Connect a wallet to continue")}
      </button>
      {hint && !msg && <p className="dim sx-fine">{hint}</p>}
      {msg && <p className={`sx-msg ${msg.ok ? "ok" : "bad"}`} role="status">{msg.ok && <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" pathLength={1} /><path d="M7.5 12.4l3 3 6-6.6" pathLength={1} /></svg>}<span>{msg.t}{msg.h && <> <a href={txUrl(msg.h)} target="_blank" rel="noreferrer">See the transaction</a></>}</span></p>}
    </div>
  );
}

const valueOf = (c: Composite, shares: bigint) => Number(formatEther(shares)) * c.valueHype;

// ------------------------------------------------------------------ buy

type BagRoute = Route & { q: Awaited<ReturnType<typeof bagsQuote>> };
function BuyTab({ c, sky, onDone }: { c: Composite; sky: RefObject<Sky | null>; onDone: () => void }) {
  const { session, balance } = useWallet();
  const slip = useLimit(), head = Math.min(slip, HEAD_MAX);
  const [amt, setAmt] = useState("0.5");
  const hype = useMemo(() => { try { return parseEther(amt || "0"); } catch { return 0n; } }, [amt]);
  const [bags, setBags] = useState<Bags | null>(null);
  useEffect(() => { if (session) bagsOf(c, session.address).then(setBags).catch(() => setBags(null)); else setBags(null); }, [session, c.address]);
  const [gift, setGift] = useState<Gift>({ on: false, text: "", to: null, note: null, star: null });
  const who = session?.address ?? DUMMY;
  // each route is asked for on its own, so the first answer shows without waiting for the slowest
  const pool = useQuote<Route | null>(() => (hype > 0n ? poolBuyQuote(c, hype) : Promise.resolve(null)), [hype, c.address]);
  const zap = useQuote<Route | null>(() => (hype > 0n ? zapBuyQuote(c, hype, who) : Promise.resolve(null)), [hype, c.address, who]);
  const bag = useQuote<BagRoute | null>(async () => {
    if (hype <= 0n || !bags || bags.coverPct <= 0.02 || !zap.v?.ok) return null;
    // with your tokens: grow the share count until the HYPE you pay covers only the gap your tokens leave
    let shares = (zap.v.out * 12n) / 10n, q = await bagsQuote(c, shares, bags, head);
    for (let k = 0; k < 3 && q.hype > 0n; k++) {
      const next = (shares * hype * 99n) / (q.hype * 100n);
      if (next <= shares && q.hype <= hype) break;
      shares = next > shares * 4n ? shares * 4n : next;
      q = await bagsQuote(c, shares, bags, head);
    }
    return { id: "bags", label: "Mint with tokens you hold", out: shares, ok: q.hype <= hype && shares > 0n, q, why: "Not enough tokens to help" };
  }, [hype, c.address, bags, zap.v?.out, head]);
  const routes = (gift.on ? [zap.v] : [pool.v, zap.v]).filter(Boolean) as Route[];
  const busy = gift.on ? zap.busy : pool.busy && zap.busy, settling = !gift.on && (pool.busy || zap.busy);
  const bestId = routes.filter((r) => r.ok && (r.id === "zap" || !!ROUTER)).sort((x, y) => (y.out > x.out ? 1 : -1))[0]?.id;
  const [pick, setPick] = useState<string | null>(null);
  const bagOk = !gift.on && bag.v?.ok ? bag.v : null;
  const chosen = pick && ((pick === "bags" && bagOk) || routes.some((r) => r.id === pick && r.ok)) ? pick : bestId;
  const r = chosen === "bags" ? bagOk : routes.find((x) => x.id === chosen);
  const cost = r && hype > 0n && r.id !== "bags" ? 1 - valueOf(c, r.out) / Number(formatEther(hype)) : null;
  const tooBig = session && balance != null && hype > balance;
  // minting asks for an exact number of shares, so the room for prices to move is extra HYPE sent along; the zap hands back what it does not use
  const mintValue = (total: bigint) => { const want = up(total, slip), most = balance != null && balance > GAS_MIN ? balance - GAS_MIN : hype; const v = want < most ? want : most; return v > hype ? v : hype; };
  const zapTotal = r?.id === "zap" ? (r.extra?.total as bigint | undefined) : undefined, sends = zapTotal && !gift.on ? mintValue(zapTotal) : hype;
  return (
    <div className="sx-tab">
      <Amount label="You pay" value={amt} onChange={setAmt} token={HYPE_TOK} max={session ? balance : null} keep={GAS} usdEach={c.hypeUsd} />
      <Receive label={gift.on ? "They receive" : "You receive"} out={r?.ok ? r.out : null} token={compTok(c)} busy={busy} sub={r?.ok && cost != null ? `Worth ${usd(valueOf(c, r.out) * c.hypeUsd, 2)} · ${costTxt(cost)}` : undefined} />
      {r?.ok && (r.id === "pool" || r.id === "zap") && <Flow key={r.id} c={c} route={r.id} rows={r.detail} hype={Number(formatEther(hype))} />}
      <div className="routes" aria-busy={settling}>
        {!routes.length && <Skeleton n={2} />}
        {routes.map((x) => <RouteCard key={x.id} r={x} best={!settling && routes.length > 1 && x.id === bestId} chosen={x.id === chosen} onPick={() => setPick(x.id)} unit={`${c.symbol}`} sub={x.ok ? `worth ${(valueOf(c, x.out)).toFixed(4)} HYPE` : undefined} needsRouter={x.id === "pool"} />)}
        {bagOk && <RouteCard r={bagOk} best={false} chosen={chosen === "bags"} onPick={() => setPick("bags")} unit={c.symbol} sub={`uses ${bagOk.q.savedHype.toFixed(3)} HYPE of your tokens`} needsRouter />}
      </div>
      {r?.id === "zap" && r.detail && <Breakdown rows={r.detail} title="Where the cost sits, token by token" />}
      <GiftBox g={gift} set={setGift} c={c} me={session?.address ?? null} />
      <Limits c={c} />
      {!gift.on && <Limit />}
      <Go
        label={busy ? "Getting the latest quote…" : !r ? "Enter an amount" : gift.on ? (gift.to ? `Send ${fmt(r.out)} ${c.symbol} to ${short(gift.to)}` : "Paste the wallet it goes to") : `Buy ${fmt(r.out)} ${c.symbol}`}
        disabled={!r || !r.ok || busy || !!tooBig || (gift.on && !gift.to) || (r.id !== "zap" && !ROUTER)}
        hint={tooBig ? "That is more HYPE than this wallet holds." : gift.on ? "Check the address: a gift cannot be taken back. Any HYPE left over goes with it, so a gift keeps its own limit of about 0.6%." : !r?.ok ? undefined : r.id === "pool" ? `You get at least ${fmt(down(r.out, slip))} ${c.symbol}, or it stops and nothing is spent but gas.` : r.id === "zap" ? `You get exactly ${fmt(r.out)} ${c.symbol}. ${sends > hype ? `Your wallet will show up to ${fmt(sends)} HYPE: what is not needed comes straight back.` : "What is not needed comes straight back."}` : `You get exactly ${fmt(r.out)} ${c.symbol}. Each missing token may cost up to ${limitTxt(head)} more, or it stops.`}
        done={gift.on && gift.to ? `Sent. ${short(gift.to)} now holds it, and can redeem it for the tokens inside at any time.` : undefined}
        run={async (step) => {
          const s = await wallet.need();
          if (r!.id === "pool") await act.buyPool(s, c, hype, r!.out, slip, step);
          else if (r!.id === "zap") {
            const z = await zapBuyQuote(c, hype, s.address, true);
            if (!z.ok) throw new Error("Prices moved while you were deciding. Try again.");
            await act.buyZap(s, c, gift.on ? hype : mintValue(z.extra!.total as bigint), z.out, z.extra!.spent as bigint[], slip, step, gift.on ? gift.to! : s.address);
            if (gift.on) sky.current?.sendTo(c.address, sky.current.placePos(gift.star));
          } else if (bagOk) await act.buyWithBags(s, c, bagOk.out, bagOk.q, step);
          sky.current?.orrery?.pulse(c.address);
          onDone();
        }}
      />
    </div>
  );
}

type Gift = { on: boolean; text: string; to: Address | null; note: string | null; star: Place };
/** Mint a basket straight into someone else's wallet: one token that carries every token inside it. */
function GiftBox({ g, set, c, me }: { g: Gift; set: (f: (g: Gift) => Gift) => void; c: Composite; me: string | null }) {
  useEffect(() => {
    const t = g.text.trim(); let on = true;
    if (!g.on || !t) { set((x) => ({ ...x, to: null, note: null, star: null })); return; }
    if (!isAddress(t, { strict: false })) { set((x) => ({ ...x, to: null, star: null, note: t.length >= 42 ? "That is not a wallet address." : null })); return; }
    const a = getAddress(t.toLowerCase());
    if (me && a === me) { set((x) => ({ ...x, to: null, star: null, note: "That is your own wallet. Turn the gift off to buy for yourself." })); return; }
    set((x) => ({ ...x, to: null, note: "Looking for their star…" }));
    (async () => {
      const [code, tr] = await Promise.all([pub.getCode({ address: a }).catch(() => undefined), trace(a).catch(() => null)]);
      if (!on) return;
      if (/^0x0{40}$|dead$/i.test(a) || (code && code !== "0x" && !/^0xef0100/i.test(code))) { set((x) => ({ ...x, to: null, note: "That is a contract or a burn address, not a wallet. A gift sent there could be lost." })); return; }
      const i = tr?.star && tr.star.i >= 0 ? tr.star.i + 1 : null;
      set((x) => ({ ...x, to: a, star: tr?.star ?? null, note: i ? `Star ${int(i)} in the sky.` : "Not a star yet. This would be its first light." }));
    })();
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.text, g.on, me]);
  return (
    <div className={"gift" + (g.on ? " on" : "")}>
      <label className="sx-check"><input type="checkbox" checked={g.on} onChange={(e) => set((x) => ({ ...x, on: e.target.checked }))} /><span>Send it to another wallet <span className="dim">(a gift: one token carrying all {c.legs.filter((l) => l.role === "core").length})</span></span></label>
      {g.on && <div className="gift-in"><input className="sx-search mono" placeholder="0x… the wallet it goes to" value={g.text} spellCheck={false} autoComplete="off" onChange={(e) => set((x) => ({ ...x, text: e.target.value }))} aria-label="Wallet that receives the gift" />{g.note && <p className={"sx-fine" + (g.to ? "" : " wait")} role="status">{g.note}</p>}</div>}
    </div>
  );
}

/** "How big can I go?": the largest buy that stays under 1% and 2% cost, found by halving. */
function Limits({ c }: { c: Composite }) {
  const [res, setRes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const costAt = async (h: number) => {
      const x = parseEther(h.toFixed(6));
      const [p, z] = await Promise.all([poolBuyQuote(c, x), zapBuyQuote(c, x, DUMMY)]);
      const best = [p, z].filter((r) => r.ok).sort((a, b) => (b.out > a.out ? 1 : -1))[0];
      return best ? 1 - valueOf(c, best.out) / h : 1;
    };
    const find = async (limit: number) => {
      let lo = 0.01, hi = 200;
      if ((await costAt(lo)) > limit) return 0;
      for (let k = 0; k < 7; k++) { const mid = Math.sqrt(lo * hi); if ((await costAt(mid)) <= limit) lo = mid; else hi = mid; }
      return lo;
    };
    try {
      const [a, b] = [await find(0.01), await find(0.02)];
      const f = (x: number) => (x === 0 ? "none" : x >= 190 ? "200+ HYPE" : `~${x < 1 ? x.toFixed(2) : x.toFixed(1)} HYPE`);
      setRes(`Under 1% cost: up to ${f(a)}. Under 2%: up to ${f(b)}.`);
    } catch { setRes("Could not size it right now."); }
    setBusy(false);
  };
  return res ? <p className="sx-fine sx-limits">{res}</p> : <button type="button" className="link sx-limits" onClick={run} disabled={busy}>{busy ? "Sizing it on chain…" : "How big can I go before it gets expensive?"}</button>;
}

// ------------------------------------------------------------------ sell

function SellTab({ c, held, onDone }: { c: Composite; held: bigint | null; onDone: () => void }) {
  const { session } = useWallet();
  const slip = useLimit();
  const [amt, setAmt] = useState("1");
  const [keepAll, setKeepAll] = useState(false);
  useEffect(() => { if (held && held > 0n) setAmt(formatEther(held)); }, [held]);
  const shares = useMemo(() => { try { return parseEther(amt || "0"); } catch { return 0n; } }, [amt]);
  const { v, busy } = useQuote(async () => {
    if (shares <= 0n) return null;
    const [pool, red] = await Promise.all([poolSellQuote(c, shares), redeemSellQuote(c, shares)]);
    return { pool, red };
  }, [shares, c.address]);
  const routes = [v?.pool, v?.red].filter(Boolean) as Route[];
  const bestId = routes.filter((r) => r.ok).sort((x, y) => (y.out > x.out ? 1 : -1))[0]?.id;
  const [pick, setPick] = useState<string | null>(null);
  const chosen = keepAll ? "kind" : pick && routes.some((r) => r.id === pick && r.ok) ? pick : bestId;
  const r = routes.find((x) => x.id === chosen);
  const worth = valueOf(c, shares);
  const tooBig = session && held != null && shares > held;
  return (
    <div className="sx-tab">
      <Amount label="You sell" value={amt} onChange={setAmt} token={compTok(c)} max={session ? held : null} usdEach={c.valueUsd} />
      {keepAll
        ? <Receive label="You receive" out={null} token={{ symbol: `${c.legs.length} tokens`, logos: c.legs.map((l) => l.image) }} sub="Every token inside, pro rata, with no swaps" />
        : <Receive label="You receive" out={r?.ok ? r.out : null} token={HYPE_TOK} busy={busy} sub={r?.ok && worth ? `${usd(Number(formatEther(r.out)) * c.hypeUsd, 2)} · ${costTxt(1 - Number(formatEther(r.out)) / worth)}` : undefined} />}
      <label className="sx-check">
        <input type="checkbox" checked={keepAll} onChange={(e) => setKeepAll(e.target.checked)} />
        <span>Take the tokens inside instead of HYPE <span className="dim">(redeem in kind, no swaps, no price impact)</span></span>
      </label>
      {!keepAll && (
        <div className="routes" aria-busy={busy}>
          {!v && busy && <Skeleton n={2} />}
          {v && routes.map((x) => <RouteCard key={x.id} r={x} best={x.id === bestId} chosen={x.id === chosen} onPick={() => setPick(x.id)} unit="HYPE" sub={x.ok && worth ? costTxt(1 - Number(formatEther(x.out)) / worth) : undefined} needsRouter />)}
        </div>
      )}
      {!keepAll && r?.id === "redeem" && r.detail && <Breakdown rows={r.detail} title="What each token sells for" />}
      {c.claimMask > 0n && <p className="sx-fine">Rewards waiting in it are collected first, in the same transaction, so they are counted in what you get.</p>}
      {!keepAll && <Limit />}
      <Go
        label={keepAll ? `Redeem ${fmt(shares)} ${c.symbol} for its tokens` : busy ? "Getting the latest quote…" : r ? `Sell for ${fmt(r.out)} HYPE` : "Enter an amount"}
        disabled={shares <= 0n || !!tooBig || busy || (!keepAll && (!r || !r.ok)) || (!keepAll && !ROUTER)}
        hint={tooBig ? "That is more than this wallet holds." : keepAll ? "You receive every token inside, pro rata." : r?.ok ? `You get at least ${fmt(down(r.out, slip))} HYPE, or it stops and nothing is spent but gas.` : undefined}
        run={async (step) => {
          const s = await wallet.need();
          if (keepAll) {
            if (ROUTER) await act.sellRedeem(s, c, shares, (1n << BigInt(c.legs.length)) - 1n, 0n, 0, step);
            else await act.redeemDirect(s, c, shares, step);
          } else if (r!.id === "pool") await act.sellPool(s, c, shares, r!.out, slip, step);
          else await act.sellRedeem(s, c, shares, 0n, r!.out, slip, step);
          onDone();
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------------ swap one composite for another

function SwapTab({ c, held, cards, onDone, onPick }: { c: Composite; held: bigint | null; cards: Card[]; onDone: () => void; onPick: (a: string) => void }) {
  const { session, balance } = useWallet();
  const slip = useLimit(), head = Math.min(slip, HEAD_MAX);
  const options = cards.filter((x) => x.address.toLowerCase() !== c.address.toLowerCase() && !x.inKindOnly && x.valueUsd != null);
  const first = options.find((x) => x.byMontra && x.legs.some((l) => c.legs.some((m) => m.address.toLowerCase() === l.address)))?.address ?? options[0]?.address ?? "";
  const [picked, setTo] = useState<string | null>(null);
  const to = picked ?? first; // the list may arrive after this tab opens
  const [target, setTarget] = useState<Composite | null>(null);
  useEffect(() => { setTarget(null); if (to) loadComposite(to).then(setTarget).catch(() => {}); }, [to]);
  const [amt, setAmt] = useState("1");
  useEffect(() => { if (held && held > 0n) setAmt(formatEther(held)); }, [held]);
  const shares = useMemo(() => { try { return parseEther(amt || "0"); } catch { return 0n; } }, [amt]);
  const { v, busy } = useQuote<SwapQuote | null>(async () => (target && shares > 0n ? swapQuote(c, shares, target, head) : null), [shares, target?.address, c.address, head], 600);
  // what the sold tokens may fall short by, sent along in HYPE and returned with the rest
  const cushion = v ? (() => { const want = v.proceeds * BigInt(slip) / 10000n, most = balance != null && balance > GAS_MIN ? balance - GAS_MIN : 0n; return want < most ? want : most; })() : 0n;
  const direct = v && target ? valueOf(target, v.sharesOut) : 0;
  return (
    <div className="sx-tab">
      <Amount label="You swap" value={amt} onChange={setAmt} token={compTok(c)} max={session ? held : null} usdEach={c.valueUsd} />
      <label className="label" htmlFor="sx-to">Into</label>
      <select id="sx-to" className="sx-select" value={to} onChange={(e) => setTo(e.target.value)}>
        {options.map((x) => <option key={x.address} value={x.address}>{x.symbol} · {x.legs.map((l) => l.symbol).join(", ")}</option>)}
      </select>
      {busy && !v && <Skeleton n={2} />}
      {v && target && (
        <div className="sx-swapq">
          <p className="route-out"><span className="mono">{fmt(v.sharesOut)}</span> <span className="dim">{target.symbol}</span> <span className="dim route-sub">· worth {direct.toFixed(4)} HYPE</span></p>
          {v.shared.length ? <p className="sx-fine">{v.shared.join(", ")} {v.shared.length > 1 ? "are" : "is"} in both, so {v.shared.length > 1 ? "they are" : "it is"} kept, not sold and bought back. That saves two pool fees on {v.shared.length > 1 ? "them" : "it"}.</p>
            : <p className="sx-fine">No token is in both, so everything is sold and bought. It still runs as one transaction with one limit.</p>}
          <p className="sx-fine">Comes back to you: about <span className="mono">{fmt(v.proceeds > v.spendTotal ? v.proceeds - v.spendTotal : 0n)}</span> HYPE, plus any spare tokens.</p>
          <button type="button" className="link" onClick={() => onPick(target.address)}>Open {target.symbol}</button>
        </div>
      )}
      <Limit />
      <Go
        label={v && target ? `Swap into ${fmt(v.sharesOut)} ${target.symbol}` : "Pick a composite"}
        disabled={!v || !target || busy || !ROUTER || (held != null && shares > held)}
        hint={!ROUTER ? "Opens when Sextant's router is live." : v && target ? `You get exactly ${fmt(v.sharesOut)} ${target.symbol}, or it stops.${cushion > 0n ? ` Your wallet will show ${fmt(cushion)} HYPE going along as a cushion: what is not needed comes straight back.` : ""}` : undefined}
        run={async (step) => { const s = await wallet.need(); await act.swapBasket(s, c, shares, target!, v!.sharesOut, v!.spend, cushion, (() => { const lost = v!.proceeds * BigInt(slip) / 10000n, all = cushion + v!.back; return all > lost ? all - lost : 0n; })(), step); onDone(); }}
      />
    </div>
  );
}

// ------------------------------------------------------------------ arbitrage

function ArbTab({ c, feed, onDone }: { c: Composite; feed: Feed | null; onDone: () => void }) {
  const { session } = useWallet();
  const [res, setRes] = useState<{ best: Arb; tried: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const live = useRef(true), running = useRef(false);
  const scan = async () => {
    if (running.current) return; running.current = true; setBusy(true);
    try { const r = await findArb(c, session?.address ?? DUMMY); if (live.current) { setRes(r); setAt(Date.now()); } } catch { if (live.current) setRes(null); }
    running.current = false; if (live.current) setBusy(false);
  };
  // watch: look again every 30 s while this tab is on screen and nothing is being signed
  useEffect(() => {
    live.current = true; if (!c.pool) return;
    scan(); const t = setInterval(() => document.visibilityState === "visible" && !document.querySelector(".sx-go .btn-gold[data-run]") && scan(), 30000);
    return () => { live.current = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.address, session?.address]);
  const took = (feed?.arbs ?? []).filter((x) => x.c.toLowerCase() === c.address.toLowerCase()).slice(0, 6);
  if (!c.pool) return <div className="sx-tab"><p className="sx-note">Arbitrage needs a pool for the composite to trade in, and {c.symbol} has none yet. Its price is set only by minting and redeeming, so it always trades at value.</p></div>;
  const b = res?.best;
  const gas = 0.002;
  const net = b ? Number(formatEther(b.profit)) - gas : 0;
  const steps = b?.dir === "mintToPool" ? ["HYPE", "buy its tokens", "mint", "sell in the pool", "HYPE"] : ["HYPE", "buy in the pool", "redeem", "sell its tokens", "HYPE"];
  return (
    <div className="sx-tab">
      <div className={"watch" + (net > 0 ? " hit" : "")} aria-live="polite">
        <span className="watch-scope" aria-hidden="true"><i /><i /><i /></span>
        <div>
          <p className="watch-t">{!res ? "Reading both sides of the gap…" : net > 0 ? <>A gap is open: <b className="mono gold">+{net.toFixed(4)} HYPE</b> after gas</> : "No gap worth taking right now"}</p>
          <p className="sx-fine">{!res || !b ? "Four sizes, both directions, quoted on chain." : net > 0 ? `Put in ${fmt(b.hypeIn)} HYPE, get back ${fmt(b.out)}.` : `The closest trade would end ${Math.abs(net).toFixed(4)} HYPE short once fees and gas are paid.`}{at ? ` ${busy ? "Looking again…" : "Looks again every 30 s."}` : ""}</p>
        </div>
      </div>
      {b && <ol className={"loop" + (net > 0 ? " hit" : "")} aria-label="The steps, in one transaction">{steps.map((x, i) => <li key={i}>{x}</li>)}</ol>}
      <Go
        label={net > 0 ? `Take the gap: +${net.toFixed(4)} HYPE` : "Nothing to take yet"}
        disabled={!b || net <= 0 || !ROUTER}
        hint="All the steps run in one transaction. If the gap closes first, it cancels itself and you lose only gas."
        done="Done. The HYPE is back in your wallet."
        run={async (step) => { const s = await wallet.need(); await act.runArb(s, c, b!, 1, limitNow(), step); onDone(); scan(); }}
      />
      {took.length > 0 && (
        <section>
          <h3 className="sub">Arbitrages others took here</h3>
          <ul className="rows">{took.map((x) => (
            <li key={x.tx}><a className="row" href={txUrl(x.tx)} target="_blank" rel="noreferrer"><span className={"tag " + (x.dir === "poolToRedeem" ? "buy" : "sell")}>{x.dir === "poolToRedeem" ? "Under" : "Over"}</span><span>{x.dir === "poolToRedeem" ? "bought, redeemed" : "minted, sold"} <span className="mono">{fmt(x.shares, 3)}</span></span><span className="mono r">{x.hype != null ? x.hype.toFixed(3) + " HYPE" : ""}</span><span className="mono dim">{ago(x.t)}</span></a></li>))}
          </ul>
          <p className="sx-fine">One transaction that buys shares in the pool and redeems them, or mints shares and sells them.</p>
        </section>
      )}
    </div>
  );
}

export type { Card };
