// What only Montra Sky can show about a composite: who really holds each token inside it (wallets linked by transfers,
// read from Sky's own index), who holds the composite itself as stars in the sky, and its uncollected holder rewards.
import { useEffect, useState } from "react";
import { MONTRA_API, SKY_API, short } from "../api";
import type { Nav } from "../App";
import type { Composite } from "../sextant/quote";
import { fmt } from "../sextant/quote";
import * as act from "../sextant/actions";
import { readable } from "../sextant/chain";
import { wallet, useWallet } from "../sextant/useWallet";
import { Skeleton } from "./WalletPanel";
import { ValueChart } from "./CompositeViz";

type XLeg = { a: string; s: string; kind: string; w: number | null; rewards: string; holders: number | null; top10: number | null; creator: number | null; pool: number | null; linked: { pct: number; wallets: number } | null };
type Holder = { address: string; balance: string; pct: number; label?: string | null };

const risk = (x: XLeg) => {
  if (x.holders == null) return null;
  const linked = x.linked?.pct ?? 0, top = x.top10 ?? 0;
  if (linked >= 15 || top >= 60) return { t: "Concentrated", cls: "neg" };
  if (linked >= 5 || top >= 35) return { t: "Watch", cls: "warnc" };
  return { t: "Spread out", cls: "pos" };
};

export function Inside({ c, nav }: { c: Composite; nav: Nav }) {
  const [x, setX] = useState<XLeg[] | null>(null);
  const [xErr, setXErr] = useState(false);
  const [h, setH] = useState<Holder[] | null>(null);
  useEffect(() => {
    fetch(`${SKY_API}/xray/${c.address}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => setX(j.legs)).catch(() => setXErr(true));
    fetch(`${MONTRA_API}/api/composites/${c.address}/holders?limit=8`).then((r) => r.json()).then((j) => setH(j.holders ?? [])).catch(() => setH([]));
  }, [c.address]);
  const logo = (a: string) => c.legs.find((l) => l.address.toLowerCase() === a)?.image;

  return (
    <div className="sx-tab">
      <ValueChart c={c} />
      <section>
        <h3 className="sub">Who really holds what is inside</h3>
        <p className="sx-fine">From Montra Sky's own index of every transfer: for each token in the basket, how much its top 10 holders own, and the largest group of wallets linked by transfers. A link is never proof of one owner.</p>
        {!x ? (xErr ? <p className="empty">Sky's index did not answer. Try again in a minute.</p> : <Skeleton n={c.legs.length} />) : (
          <table className="xr">
            <thead><tr><th>Token</th><th className="r">Weight</th><th className="r">Holders</th><th className="r">Top 10</th><th className="r">Linked group</th><th className="r">Read</th></tr></thead>
            <tbody>
              {x.map((l) => {
                const r = risk(l); const img = logo(l.a);
                return (
                  <tr key={l.a}>
                    <td><span className="xr-tok">{img ? <img src={img} alt="" width={18} height={18} /> : <i className="tkb">{l.s.slice(0, 1)}</i>}{l.s}</span></td>
                    <td className="r mono">{l.w != null ? (l.w / 100).toFixed(1) + "%" : "—"}</td>
                    {l.holders == null ? (
                      <td className="r dim" colSpan={4}>{l.kind === "quote" || l.kind === "wrapped" ? "Listed asset, not a Montra launch" : "Not in Sky's index yet"}</td>
                    ) : (
                      <>
                        <td className="r mono">{l.holders.toLocaleString("en-US")}</td>
                        <td className="r mono">{l.top10?.toFixed(1)}%</td>
                        <td className="r mono">{l.linked ? `${l.linked.pct.toFixed(1)}% · ${l.linked.wallets}` : "none"}</td>
                        <td className={`r ${r?.cls ?? ""}`}>{r?.t}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {x && x.some((l) => l.holders != null) && (
          <div className="sx-row-actions">
            {x.filter((l) => l.holders != null).slice(0, 3).map((l) => <button key={l.a} type="button" className="btn-ghost sm" onClick={() => nav.bubble(l.a)}>Bubble map of {l.s}</button>)}
          </div>
        )}
      </section>

      <section>
        <h3 className="sub">Its holders in the sky</h3>
        {!h ? <Skeleton n={4} /> : !h.length ? <p className="empty">No holders yet beyond its creator's first share.</p> : (
          <ol className="rows">
            {h.filter((x) => !/dead/i.test(x.address.slice(-4)) && x.address.toLowerCase() !== "0x000000000000000000000000000000000000dead").map((x, k) => (
              <li key={x.address}>
                <button type="button" className="row" onClick={() => nav.openWallet(x.address)}>
                  <span className="mono dim rank">{k + 1}</span>
                  <span className="mono">{short(x.address)}</span>
                  {x.label && <span className="chip sm dimchip">{x.label}</span>}
                  <span className="mono r">{fmt(BigInt(x.balance), 3)} · {x.pct.toFixed(1)}%</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className="sx-fine">Tap a holder to fly to their star and trace the wallet.</p>
      </section>

      {c.claimMask > 0n && <Collect c={c} />}
    </div>
  );
}

/** Anyone may collect a composite's holder rewards for every holder at once; the caller pays only gas. */
function Collect({ c }: { c: Composite }) {
  const { session } = useWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const n = c.legs.filter((l) => l.claims).length;
  return (
    <section>
      <h3 className="sub">Holder rewards</h3>
      <p className="sx-fine">{c.symbol} collects the holder rewards of {n} token{n > 1 ? "s" : ""} inside, but Montra never pushes them to a contract: someone has to collect. Collecting adds them to every share at once, for every holder. It costs only gas, about 0.0003 HYPE.</p>
      <button type="button" className="btn-ghost" disabled={!!busy} onClick={async () => {
        setMsg(null);
        try { const s = session ?? (await wallet.need()); await act.harvest(s, c, setBusy); setMsg("Collected. Every share now holds them."); }
        catch (e) { setMsg(readable(e)); } finally { setBusy(null); }
      }}>{busy ?? "Collect rewards for every holder"}</button>
      {msg && <p className="sx-fine" role="status">{msg}</p>}
    </section>
  );
}

