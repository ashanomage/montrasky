// Drawings for the composites panel: the gap dial, the money-flow of a buy, and value against pool over time.
import { useEffect, useMemo, useRef, useState } from "react";
import { loadSeries, type Composite, type LegCost, type Point } from "../sextant/quote";

/** The sextant's dial: how far the pool price stands from the value of what a share holds. */
export function GapDial({ bps, price, value }: { bps: number | null; price: number | null; value: number }) {
  const [a, setA] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => setA(bps == null ? 0 : (Math.max(-150, Math.min(150, bps)) / 150) * 78)); return () => cancelAnimationFrame(t); }, [bps]);
  const at = (deg: number, r: number) => [100 + Math.sin((deg * Math.PI) / 180) * r, 100 - Math.cos((deg * Math.PI) / 180) * r];
  const arc = (from: number, to: number, r: number) => { const [x0, y0] = at(from, r), [x1, y1] = at(to, r); return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`; };
  const label = bps == null ? "No pool yet" : Math.abs(bps) < 5 ? "At value" : `${(Math.abs(bps) / 100).toFixed(2)}% ${bps < 0 ? "under" : "over"}`;
  return (
    <figure className="dialg">
      <svg viewBox="0 0 200 112" role="img" aria-label={bps == null ? "This composite has no pool" : `Its pool trades ${label.toLowerCase()} ${Math.abs(bps) < 5 ? "" : "value"}`}>
        <path d={arc(-78, 78, 84)} className="dg-arc" />
        <path d={arc(-78, -3, 74)} className="dg-under" /><path d={arc(3, 78, 74)} className="dg-over" />
        {Array.from({ length: 25 }, (_, i) => -78 + i * 6.5).map((d, i) => { const [x0, y0] = at(d, 84), [x1, y1] = at(d, i % 4 === 0 ? 91 : 87.5); return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={i % 4 === 0 ? "dg-t maj" : "dg-t"} />; })}
        <text x={at(-78, 101)[0] + 8} y={at(-78, 101)[1] + 12} className="dg-n">−1.5%</text><text x={at(78, 101)[0] - 8} y={at(78, 101)[1] + 12} className="dg-n" textAnchor="end">+1.5%</text>
        {bps != null && <g className="dg-needle" style={{ transform: `rotate(${a}deg)` }}><path d="M98.9 100L100 22L101.1 100Z" /></g>}
        <circle cx="100" cy="100" r="5" className="dg-hub" />
      </svg>
      <figcaption><b className="mono">{label}</b><span className="dim">{price != null ? `pool ${price.toFixed(4)} · value ${value.toFixed(4)} HYPE` : "it trades at value, by minting and redeeming"}</span></figcaption>
    </figure>
  );
}

/** A small needle for list rows: left of centre is under value, right is over. */
export function GapBar({ bps }: { bps: number | null }) {
  if (bps == null) return <span className="gapbar none" aria-hidden="true" />;
  return <span className="gapbar" aria-hidden="true"><i style={{ left: `${50 + (Math.max(-100, Math.min(100, bps)) / 100) * 46}%` }} /></span>;
}

/** Where the HYPE goes: every token bought on the way to a share, drawn as wide as its cost. */
export function Flow({ c, route, rows, hype }: { c: Composite; route: "pool" | "zap"; rows?: LegCost[]; hype: number }) {
  const legs = route === "zap" ? (rows ?? []).filter((r) => r.costHype > hype * 0.002) : [];
  const H = route === "zap" ? Math.max(104, legs.length * 34 + 14) : 56, mid = H / 2, total = legs.reduce((s, l) => s + l.costHype, 0) || 1;
  const core = c.legs.filter((l) => l.role === "core").slice(0, 3);
  const Img = ({ href, x, y, r, t }: { href?: string; x: number; y: number; r: number; t: string }) => (
    <g>
      <circle cx={x} cy={y} r={r + 1.5} className="fl-rim" />
      {href ? <image href={href} x={x - r} y={y - r} width={r * 2} height={r * 2} style={{ clipPath: "circle(50%)" }} preserveAspectRatio="xMidYMid slice" /> : <text x={x} y={y + 3.5} textAnchor="middle" className="fl-l">{t.slice(0, 1)}</text>}
    </g>
  );
  const S = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
  const line = (d: string, w: number, k: string) => <g key={k}><path d={d} className="fl-bed" strokeWidth={w} /><path d={d} className="fl-run" strokeWidth={Math.max(1.2, w * 0.45)} /></g>;
  return (
    <svg className="flow" viewBox={`0 0 460 ${H}`} role="img" aria-label={route === "pool" ? `HYPE goes through the pool into ${c.symbol}` : `HYPE buys ${legs.map((l) => l.symbol).join(", ")}, which mint ${c.symbol}`}>
      {route === "pool" ? line(S(40, mid, 190, mid), 7, "a") : legs.map((l, i) => line(S(40, mid, 176, 24 + i * 34), 1.5 + (l.costHype / total) * 9, l.symbol))}
      {route === "pool" ? line(S(270, mid, 410, mid), 7, "b") : legs.map((l, i) => line(S(292, 24 + i * 34, 410, mid), 1.5 + (l.costHype / total) * 9, "x" + l.symbol))}
      <Img href="/logos/HYPE.svg" x={26} y={mid} r={14} t="H" />
      {route === "pool" ? <g><rect x={190} y={mid - 19} width={80} height={38} rx={6} className="fl-box" /><text x={230} y={mid - 2} textAnchor="middle" className="fl-t">Its pool</text><text x={230} y={mid + 11} textAnchor="middle" className="fl-s">{((c.pool?.fee ?? 3000) / 10000).toFixed(2)}% fee</text></g>
        : legs.map((l, i) => <g key={l.symbol}><Img href={l.image} x={190} y={24 + i * 34} r={11} t={l.symbol} /><text x={208} y={22 + i * 34} className="fl-t">{l.symbol}</text><text x={208} y={34 + i * 34} className="fl-s">{l.costHype.toFixed(4)}</text></g>)}
      {core.map((l, i) => <Img key={l.address} href={l.image} x={424 + (i - (core.length - 1) / 2) * 13} y={mid} r={11} t={l.symbol} />)}
    </svg>
  );
}

const RANGES = [["24h", "24 h"], ["7d", "7 days"], ["30d", "30 days"]] as const;
/** Value of a share against its pool's price. One axis, both in HYPE; the space between the lines is what arbitrage closes. */
export function ValueChart({ c }: { c: Composite }) {
  const [range, setRange] = useState<"24h" | "7d" | "30d">("7d");
  const [pts, setPts] = useState<Point[] | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  useEffect(() => { let on = true; setPts(null); setAt(null); loadSeries(c.address, range).then((p) => on && setPts(p)).catch(() => on && setPts([])); return () => { on = false; }; }, [c.address, range]);
  const W = 460, H = 168, L = 46, R = 8, T = 10, B = 22;
  const g = useMemo(() => {
    if (!pts || pts.length < 2) return null;
    const vs = pts.flatMap((p) => (p.pool != null ? [p.value, p.pool] : [p.value]));
    let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo || hi * 0.02) * 0.08; lo -= pad; hi += pad;
    const x = (t: number) => L + ((t - pts[0].t) / (pts[pts.length - 1].t - pts[0].t || 1)) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const path = (f: (p: Point) => number | null) => { let d = "", pen = false; for (const p of pts) { const v = f(p); if (v == null) { pen = false; continue; } d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; } return d; };
    const step = 10 ** Math.floor(Math.log10((hi - lo) / 2)), mult = [1, 2, 5, 10].find((m) => (hi - lo) / (step * m) <= 4) ?? 10, st = step * mult, ticks: number[] = [];
    for (let v = Math.ceil(lo / st) * st; v < hi; v += st) ticks.push(v);
    return { x, y, value: path((p) => p.value), pool: path((p) => p.pool), ticks, dec: Math.max(0, Math.min(5, -Math.floor(Math.log10(st)))) };
  }, [pts]);
  const day = (t: number) => new Date(t).toLocaleString("en-GB", range === "24h" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });
  const p = pts && at != null ? pts[at] : null, last = pts?.[pts.length - 1], hasPool = !!pts?.some((q) => q.pool != null);
  const move = (cx: number) => { if (!pts?.length || !box.current) return; const r = box.current.getBoundingClientRect(), u = (((cx - r.left) / r.width) * W - L) / (W - L - R), t = pts[0].t + u * (pts[pts.length - 1].t - pts[0].t); let b = 0; pts.forEach((q, i) => { if (Math.abs(q.t - t) < Math.abs(pts[b].t - t)) b = i; }); setAt(b); };
  const show = p ?? last;
  return (
    <figure className="vchart">
      <div className="vc-top">
        <figcaption>One share, in HYPE</figcaption>
        <div className="seg sm" role="group" aria-label="Time range">{RANGES.map(([id, l]) => <button key={id} type="button" className={range === id ? "on" : ""} aria-pressed={range === id} onClick={() => setRange(id)}>{l}</button>)}</div>
      </div>
      <div className="vc-key" aria-live="off">
        <span><i className="k-v" />Value <b className="mono">{show ? show.value.toFixed(4) : "…"}</b></span>
        {hasPool && <span><i className="k-p" />Pool <b className="mono">{show?.pool != null ? show.pool.toFixed(4) : "—"}</b></span>}
        <span className="dim r">{show ? (p ? day(p.t) : "now") : ""}</span>
      </div>
      {g && pts ? (
        <svg ref={box} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`Value of one ${c.symbol} share${hasPool ? " and its pool price" : ""} over ${range}`}
          onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setAt((k) => Math.max(0, Math.min(pts.length - 1, (k ?? pts.length - 1) + (e.key === "ArrowLeft" ? -1 : 1)))); } }}>
          {g.ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={g.y(v)} y2={g.y(v)} className="vc-grid" /><text x={L - 7} y={g.y(v) + 3.5} textAnchor="end" className="vc-t">{v.toFixed(g.dec)}</text></g>)}
          <text x={L} y={H - 5} className="vc-t">{day(pts[0].t)}</text><text x={W - R} y={H - 5} textAnchor="end" className="vc-t">{day(pts[pts.length - 1].t)}</text>
          {hasPool && <path d={g.pool} pathLength={1} className="vc-p" key={"p" + range} />}
          <path d={g.value} pathLength={1} className="vc-v" key={"v" + range} />
          {p && <g><line x1={g.x(p.t)} x2={g.x(p.t)} y1={T} y2={H - B} className="vc-x" />{p.pool != null && <circle cx={g.x(p.t)} cy={g.y(p.pool)} r={4} className="vc-dp" />}<circle cx={g.x(p.t)} cy={g.y(p.value)} r={4} className="vc-dv" /></g>}
        </svg>
      ) : <div className="vc-wait">{pts ? "Not enough history yet." : ""}</div>}
      {pts && pts.length > 1 && <details className="sx-break"><summary>Show the numbers</summary><table><thead><tr><th>Time</th><th className="r">Value</th><th className="r">Pool</th></tr></thead><tbody>
        {pts.filter((_, i) => i % Math.ceil(pts.length / 12) === 0 || i === pts.length - 1).reverse().map((q) => <tr key={q.t}><td className="dim">{new Date(q.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td className="r mono">{q.value.toFixed(5)}</td><td className="r mono">{q.pool != null ? q.pool.toFixed(5) : "—"}</td></tr>)}
      </tbody></table></details>}
    </figure>
  );
}
