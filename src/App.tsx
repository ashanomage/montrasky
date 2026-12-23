import { useCallback, useEffect, useRef, useState } from "react";
import { loadComposite, loadFeed, type Feed } from "./sextant/quote";
import * as THREE from "three";
import { Sky } from "./sky/Sky";
import { loadMeta, loadChunk, live, world, starAddr, int, type Meta, type World, type LiveEvent, type Place } from "./api";
import { Search } from "./ui/Search";
import { WalletPanel } from "./ui/WalletPanel";
import { TokenPanel } from "./ui/TokenPanel";
import { Bubblemap } from "./ui/Bubblemap";
import { Observatory } from "./ui/Observatory";
import { Timelapse } from "./ui/Timelapse";
import { LiveFeed } from "./ui/LiveFeed";
import { Composites } from "./ui/Composites";
import { WalletButton } from "./ui/WalletButton";
import { Safe } from "./ui/Safe";
import { Deploy } from "./ui/Deploy";
import { loadRouter } from "./sextant/chain";
import { Dock, Icons, Ticker, Dial, Minimap } from "./ui/fx";

export type Mode = "sky" | "composites" | "bubble" | "observatory" | "timelapse";
export type Sel = { kind: "wallet"; a: string } | { kind: "token"; a: string } | null;
export type Nav = {
  openWallet: (a: string, place?: Place) => void;
  openToken: (a: string) => void;
  bubble: (a: string) => void;
  composite: (a: string | null) => void;
  focus: (p: Place | [number, number, number] | null | undefined, dist?: number, star?: boolean) => void;
};

const mobile = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
// phones draw the brightest ~260k stars; desktops draw every one
const STAR_BUDGET = mobile ? 262144 : Infinity;
const q0 = new URLSearchParams(location.search);
const MONTRA = "0x063f7cc5339f92a5fd7baf3d22233044fda1f327";

/** What is on screen. It lives in the address bar, so a link opens it and the browser's Back button walks through it. */
type View = { mode: Mode; sel: Sel; bubble: string | null; comp: string | null; intro: boolean };
const SKY: View = { mode: "sky", sel: null, bubble: null, comp: null, intro: false };
function readUrl(): View {
  const q = new URLSearchParams(location.search), addr = (k: string) => { const v = q.get(k); return v && /^0x[0-9a-fA-F]{40}$/.test(v) ? v.toLowerCase() : null; };
  if (q.has("c")) return { ...SKY, mode: "composites", comp: addr("c") };
  if (addr("b")) return { ...SKY, mode: "bubble", bubble: addr("b") };
  if (addr("w")) return { ...SKY, sel: { kind: "wallet", a: addr("w")! } };
  if (addr("t")) return { ...SKY, sel: { kind: "token", a: addr("t")! } };
  if (q.has("observatory")) return { ...SKY, mode: "observatory" };
  if (q.has("grow")) return { ...SKY, mode: "timelapse" };
  return { ...SKY, intro: !q.has("sky") && !q.has("film") };
}
const urlOf = (v: View) => location.pathname + (v.intro ? "" : v.mode === "composites" ? (v.comp ? `?c=${v.comp}` : "?c") : v.mode === "bubble" ? `?b=${v.bubble}` : v.sel ? `?${v.sel.kind === "wallet" ? "w" : "t"}=${v.sel.a}` : v.mode === "observatory" ? "?observatory" : v.mode === "timelapse" ? "?grow" : "?sky");

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const sky = useRef<Sky | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>(readUrl);
  const { mode, sel, bubble: bubbleTok, comp, intro } = view;
  const viewRef = useRef(view); viewRef.current = view;
  const go = useCallback((next: Partial<View>, replace = false) => {
    const v = { ...SKY, ...next }, now = viewRef.current;
    if (urlOf(v) === urlOf(now) && v.intro === now.intro) return;
    history[replace ? "replaceState" : "pushState"](null, "", urlOf(v)); viewRef.current = v; setView(v);
  }, []);
  useEffect(() => { const f = () => { const v = readUrl(); viewRef.current = v; setView(v); }; addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const [w, setW] = useState<World>({});
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const lastId = useRef(0);
  const metaRef = useRef<Meta | null>(null);
  useEffect(() => { loadRouter(); }, []);

  // ------------------------------------------------------------------ boot: the engine, then the star files brightest first
  useEffect(() => {
    let dead = false, s!: Sky;
    (async () => {
      try {
        // the words first: setting up the galaxy takes a moment, so it starts once the page has been painted
        const got = loadMeta(); got.catch(() => {});
        if (!q0.has("film")) await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
        // a link to one composite: its panel first, then the galaxy behind it (never held up longer than 0.9 s)
        if (viewRef.current.comp) await Promise.race([loadComposite(viewRef.current.comp).catch(() => {}).then(() => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)))), new Promise<void>((r) => setTimeout(r, 900))]);
        if (dead) return;
        s = new Sky(canvas.current!, labels.current!); sky.current = s;
        s.onPick = (i) => pickRef.current(i); s.onLabel = (c) => navRef.current.openToken(c.a); s.onHover = setHover;
        if (viewRef.current.intro) s.setInset(mobile ? 0 : -innerWidth * 0.36, mobile ? innerHeight * 0.55 : 0);
        setReady(true);
        const { meta, base } = await got;
        if (dead) return;
        metaRef.current = meta;
        setMeta(meta);
        s.setMeta(meta);
        let total = 0;
        for (let k = 0; k < meta.chunks.length && total < STAR_BUDGET; k++) {
          const c = await loadChunk(base, k, meta.chunks[k]);
          if (dead) return;
          s.addChunk(c);
          total += c.n;
          setLoaded(total);
        }
        if (s.film) {
          // film mode: a frame-exact capture API for the launch film (no interface is drawn)
          const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
          Object.assign(window as unknown as Record<string, unknown>, { __film: {
            ready: () => true, meta,
            frame: (o: Parameters<Sky["filmFrame"]>[0]) => s.filmFrame(o),
            shoot: (a: number[], b: number[], k: "buy" | "sell" | "send", st = 0.6) => s.shoot(V(a), V(b), k, st),
            nova: (p: number[]) => s.supernova(V(p)),
            pulse: () => s.pulseCore(),
            star: (i: number) => s.starPos(i)?.toArray() ?? null,
          } });
        }
      } catch (e) { setErr("The star map could not load. Refresh to try again."); console.error(e); }
    })();
    return () => { dead = true; s?.dispose(); };
  }, []);

  const focus = useCallback<Nav["focus"]>((p, dist = 46, star = true) => {
    const s = sky.current; if (!s || !p) return;
    let v: THREE.Vector3 | null = null;
    if (Array.isArray(p)) v = new THREE.Vector3(...p);
    else if (p.pos) v = new THREE.Vector3(...p.pos);
    else if (p.i >= 0) v = s.starPos(p.i);
    if (!v) return;
    s.flyTo(v, dist);
    s.mark(v, 2.5, star);
  }, []);

  const nav: Nav = {
    openWallet: (a, place) => { sky.current?.remember(); go({ sel: { kind: "wallet", a: a.toLowerCase() } }); if (place) focus(place); },
    openToken: (a) => { sky.current?.remember(); go({ sel: { kind: "token", a: a.toLowerCase() } }); },
    bubble: (a) => go({ mode: "bubble", bubble: a.toLowerCase() }),
    composite: (a) => go({ mode: "composites", comp: a?.toLowerCase() ?? null }),
    focus,
  };
  const navRef = useRef(nav); navRef.current = nav;

  // the sky follows the view: where the camera goes, how dark the stars are, whether the composites are in orbit
  const prev = useRef<View>({ ...SKY, intro: true });
  useEffect(() => {
    const s = sky.current; if (!s || !meta) return;
    const was = prev.current; prev.current = view;
    s.setDim(mode === "bubble" ? 1 : mode === "composites" ? 0.55 : 0);
    s.orrery?.setVisible(mode === "composites");
    if (mode === "composites") {
      if (was.mode !== "composites") s.remember();
      s.mark(null); s.showLinks(null, []);
      if (comp) s.flyToNode(comp); else s.flyToOrrery();
      return;
    }
    if (sel?.kind === "token") {
      const c = meta.constellations.find((x) => x.a === sel.a);
      if (c) focus(c.c, c.c[0] === 0 && c.c[2] === 0 ? 620 : 70 + Math.sqrt(c.homed) * 2.2, false); // MONTRA: stand back from the core
    }
    if (!sel && mode !== "timelapse" && (was.sel || was.mode === "composites")) s.back();
  }, [view, meta, focus]);
  // composites: fetched once the sky is up (so the view opens at once), then every 12 s while it is open
  useEffect(() => {
    if (!meta) return; let stop = false, timer = 0; const seen = new Set<string>();
    const tick = async () => {
      try {
        const f = await loadFeed(); if (stop) return;
        const first = seen.size === 0, fresh = f.events.filter((e) => !seen.has(e.id)); f.events.forEach((e) => seen.add(e.id));
        const o = sky.current?.orrery; if (o) { const had = o.nodes.length; o.setCards(f.cards); if (!had && viewRef.current.comp) { sky.current!.flyToNode(viewRef.current.comp); loadComposite(viewRef.current.comp).then((c) => openMoons(c)).catch(() => {}); } }
        if (!first) fresh.slice(0, 6).forEach((e, k) => setTimeout(() => sky.current?.orrery?.pulse(e.c), k * 350));
        setFeed(f);
      } catch {}
      if (!stop) timer = window.setTimeout(tick, viewRef.current.mode === "composites" ? 12000 : 90000);
    };
    timer = window.setTimeout(tick, mode === "composites" ? 0 : 1500);
    return () => { stop = true; clearTimeout(timer); };
  }, [meta, mode === "composites"]);
  const openMoons = useCallback((c: Parameters<NonNullable<Sky["orrery"]>["openComposite"]>[0]) => {
    const m = metaRef.current; sky.current?.orrery?.openComposite(c, (a) => { const k = m?.constellations.find((x) => x.a === a); return k ? new THREE.Vector3(...k.c) : null; });
  }, []);

  // star taps
  const pickRef = useRef<(i: number) => void>(() => {});
  pickRef.current = async (i) => {
    const m = metaRef.current, s = sky.current; if (!m || !s) return;
    const p = s.starPos(i); if (p) s.mark(p, 2.5);
    try { const r = await starAddr(m.ver, i); if (r.a) navRef.current.openWallet(r.a, { ver: m.ver, i }); } catch {}
  };
  useEffect(() => { const o = sky.current?.orrery; if (o) o.onPick = (a) => navRef.current.composite(a); }, [meta]);

  // ------------------------------------------------------------------ live: trades as shooting stars, graduations as supernovas, buybacks pulse the core
  useEffect(() => {
    let stop = false;
    const seenGrad = new Set<string>();
    let lastBurn = 0;
    const tickWorld = async () => {
      try {
        const x = await world();
        if (stop) return;
        setW(x);
        const s = sky.current, m = metaRef.current;
        for (const g of x.graduations ?? []) {
          if (seenGrad.has(g.a)) continue;
          const fresh = seenGrad.size > 0 && g.at > Date.now() - 15 * 60e3;
          seenGrad.add(g.a);
          const c = m?.constellations.find((k) => k.a === g.a.toLowerCase());
          if (fresh && s && c) s.supernova(new THREE.Vector3(...c.c));
        }
        if (x.buyback?.burned && lastBurn && x.buyback.burned > lastBurn) s?.pulseCore();
        lastBurn = x.buyback?.burned ?? lastBurn;
      } catch {}
    };
    const tickLive = async () => {
      try {
        const r = await live(lastId.current);
        if (stop || !r.events.length) return;
        const first = lastId.current === 0;
        lastId.current = r.events[r.events.length - 1].id;
        setEvents((old) => [...r.events.slice().reverse(), ...old].slice(0, 60));
        const s = sky.current; if (!s || first) return;
        const v = (p: Place | [number, number, number] | null | undefined) => (!p ? null : Array.isArray(p) ? new THREE.Vector3(...p) : p.pos ? new THREE.Vector3(...p.pos) : s.starPos(p.i));
        r.events.slice(-14).forEach((e, k) => setTimeout(() => {
          const strength = Math.min(1, Math.log10(Math.max(1, e.usd)) / 4);
          const a = e.kind === "buy" ? v(e.tc) : v(e.fs), b = e.kind === "sell" ? v(e.tc) : v(e.ts2);
          if (a && b && a.distanceTo(b) > 1) s.shoot(a, b, e.kind, strength);
        }, k * 260));
      } catch {}
    };
    tickWorld(); tickLive();
    const a = setInterval(tickWorld, 60e3), b = setInterval(tickLive, 4000);
    return () => { stop = true; clearInterval(a); clearInterval(b); };
  }, []);

  useEffect(() => { sky.current?.setCursor(null); }, [mode !== "timelapse"]);
  // phones: an open sheet owns the bottom of the screen
  useEffect(() => {
    const open = !!sel || mode === "observatory" || mode === "composites";
    document.body.classList.toggle("has-panel", open);
    document.body.classList.toggle("in-intro", intro);
    const s = sky.current; if (!s) return;
    if (intro) s.setInset(mobile ? 0 : -innerWidth * 0.36, mobile ? innerHeight * 0.55 : 0);
    else if (!open || mode === "bubble") s.setInset(0, 0);
    else if (mobile) s.setInset(0, innerHeight * 0.72);
    else s.setInset((mode === "observatory" || mode === "composites" ? 520 : 440) + 28, 0);
  }, [sel, mode, intro, ready]);
  const home = () => go({}); // back to the plain sky

  const pct = meta ? Math.min(100, Math.round((loaded / Math.min(meta.stars, STAR_BUDGET)) * 100)) : 0;
  const holders = w.stats?.holders ?? meta?.stars ?? 0;

  if (q0.has("deploy")) return <><canvas ref={canvas} className="stage" /><div ref={labels} className="labels" /><Deploy /><div className="deploy-top"><WalletButton /></div></>;
  if (q0.has("film")) return <><canvas ref={canvas} className="stage" /><div ref={labels} className="labels" style={{ display: "none" }} /></>;
  return (
    <>
      <canvas ref={canvas} className="stage" aria-label="A map of every Montra holder wallet as a star. Drag to turn, scroll or pinch to zoom, tap a star to trace it." />
      <div ref={labels} className="labels" />

      <header className="top">
        <button className="brand" type="button" onClick={() => { go({}); sky.current?.overview(); }} aria-label="Montra Sky: back to the whole sky">
          <img src="/mark-light.svg" alt="" width={22} height={22} />
          <span className="wordmark">Montra <em>Sky</em></span>
        </button>
        {!intro && <Search nav={nav} constellations={meta?.constellations ?? []} />}
        <div className="top-right">
          <span className="live-dot" aria-live="off" title="Live: trades and new stars stream in as they happen"><i /><span className="live-txt">Live</span></span>
          {!intro && <WalletButton />}
        </div>
      </header>

      {!intro && mode !== "timelapse" && (
        <Dock<Mode>
          value={mode}
          items={[
            { id: "sky", label: "Sky", icon: Icons.sky },
            { id: "composites", label: "Composites", icon: Icons.comp, badge: "New" },
            { id: "bubble", label: "Bubble map", icon: Icons.bubble },
            { id: "observatory", label: "Observatory", icon: Icons.scope },
          ]}
          onChange={(m) => {
            if (m === "bubble") nav.bubble(sel?.kind === "token" ? sel.a : bubbleTok ?? MONTRA);
            else go({ mode: m });
          }}
        />
      )}

      {!intro && mode !== "timelapse" && mode !== "bubble" && mode !== "composites" && (
        <aside className="readout" aria-label="The sky in numbers">
          {!mobile && <Minimap sky={sky} meta={meta} />}
          <dl>
            <div><dt>Holder wallets</dt><dd><Ticker value={int(holders)} /></dd></div>
            <div><dt>Launches</dt><dd><Ticker value={int(w.stats?.tokens ?? meta?.tokens ?? 0)} /></dd></div>
            {w.buyback && <div title="MONTRA bought back and burned (automatic buybacks plus treasury buys), from Montra's buyback page"><dt>MONTRA burned by buybacks</dt><dd className="gold"><Ticker value={int(w.buyback.burned)} /></dd></div>}
            {meta && loaded < meta.stars && <div><dt>Stars drawn</dt><dd className="dim"><Ticker value={int(loaded)} />{mobile ? " brightest" : ""}</dd></div>}
          </dl>
          <button type="button" className="readout-tl" onClick={() => go({ mode: "timelapse" })}>{Icons.time}<span>Watch the sky grow</span></button>
        </aside>
      )}

      {hover && !intro && mode !== "bubble" && mode !== "composites" && meta && (
        <div className="star-tip" style={{ left: hover.x, top: hover.y }} role="status">
          <b className="mono">Star {int(hover.i + 1)}</b><span>brighter than {Math.min(99.99, (1 - hover.i / meta.stars) * 100).toFixed(hover.i < meta.stars * 0.01 ? 2 : 0)}% · click to trace</span>
        </div>
      )}
      {!intro && mode === "sky" && !sel && <LiveFeed events={events} nav={nav} />}

      <Safe key={mode === "composites" ? "c" : urlOf(view)} onClose={home}>
      {sel?.kind === "wallet" && mode !== "bubble" && <WalletPanel key={sel.a} a={sel.a} meta={meta} sky={sky} nav={nav} onClose={home} />}
      {sel?.kind === "token" && mode !== "bubble" && <TokenPanel key={sel.a} a={sel.a} meta={meta} nav={nav} onClose={home} />}
      {mode === "bubble" && bubbleTok && <Bubblemap key={bubbleTok} a={bubbleTok} meta={meta} nav={nav} onClose={home} onPickToken={(a) => go({ mode: "bubble", bubble: a }, true)} />}
      {mode === "composites" && <Composites feed={feed} sel={comp} sky={sky} nav={nav} onOpen={openMoons} onClose={home} />}
      {mode === "observatory" && <Observatory meta={meta} world={w} nav={nav} onClose={home} />}
      </Safe>
      {mode === "timelapse" && meta && <Timelapse meta={meta} sky={sky} onClose={home} />}

      {intro && (
        <section className="intro" aria-labelledby="intro-title">
          <Dial meta={meta} />
          <div className="intro-inner">
            <h1 id="intro-title" className="intro-title">Every Montra holder<br />is a star. <em>Find yours.</em></h1>
            <p className="intro-sub">An on-chain map of Montra. Each wallet sits beside the token it holds most. The brighter the star, the more it holds. Launches spiral out from MONTRA at the core, oldest first.</p>
            <dl className="intro-stats">
              <div><dt>Stars</dt><dd><Ticker value={int(holders)} /></dd></div>
              <div><dt>Launches</dt><dd><Ticker value={int(w.stats?.tokens ?? meta?.tokens ?? 0)} /></dd></div>
              <div><dt>MONTRA burned</dt><dd className="gold"><Ticker value={w.buyback ? (w.buyback.burned / 1e6).toFixed(2) + "M" : "0.00M"} /></dd></div>
            </dl>
            <Search nav={nav} constellations={meta?.constellations ?? []} big autoFocus={!mobile} />
            <div className="intro-row">
              <button type="button" className="btn-ghost" onClick={() => go({})}>Explore the sky</button>
              <button type="button" className="link" onClick={() => go({ mode: "timelapse" })}>Watch it grow</button>
            </div>
            <button type="button" className="intro-new" onClick={() => nav.composite(null)}>
              <span className="chip warm sm">New</span>
              <span><b>Sextant</b> for Montra composites: see who really holds every token inside a basket, get the cheapest route in and out, and take the arbitrage when a pool drifts.</span>
              <span aria-hidden="true" className="arrow">→</span>
            </button>
            <div className="intro-progress" aria-label={`Stars loaded: ${pct}%`}>
              <span className="bar"><i style={{ transform: `scaleX(${pct / 100})` }} /></span>
              <span className="mono">{err ?? (meta ? `${int(loaded)} stars` : "…")}</span>
            </div>
          </div>
          <p className="intro-foot">Wallets are linked by on-chain transfers only. A link is never proof that two wallets share an owner.</p>
        </section>
      )}
    </>
  );
}
