// The price limit: how far a price may move against the visitor before a trade stops by itself. 5% unless they change it.
import { useState, useSyncExternalStore } from "react";

const KEY = "sky.limit", DEFAULT = 500, MIN = 10, MAX = 5000; // basis points
const read = () => { try { const n = Number(localStorage.getItem(KEY)); return Number.isInteger(n) && n >= MIN && n <= MAX ? n : DEFAULT; } catch { return DEFAULT; } };
let now = read(); const subs = new Set<() => void>();
const set = (bps: number) => { now = bps; try { localStorage.setItem(KEY, String(bps)); } catch { /* private mode: kept for this visit */ } subs.forEach((f) => f()); };
export const useLimit = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => now);
export const limitNow = () => now;
export const pctTxt = (bps: number) => `${+(bps / 100).toFixed(2)}%`;

export function Limit() {
  const bps = useLimit();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const n = Math.round(Number(text.replace(",", ".")) * 100), bad = text.trim() !== "" && !(n >= MIN && n <= MAX);
  const preset = [100, 300, 500, 1000];
  return (
    <div className="limit">
      <button type="button" className="limit-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Price limit</span><span className="mono">{pctTxt(bps)}</span><span className="link">{open ? "Close" : "Change"}</span>
      </button>
      {open && (
        <div className="limit-in">
          <div className="seg" role="group" aria-label="Price limit">
            {preset.map((x) => <button key={x} type="button" className={x === bps ? "on" : ""} aria-pressed={x === bps} onClick={() => { set(x); setText(""); }}>{pctTxt(x)}</button>)}
          </div>
          <label className="limit-own"><input inputMode="decimal" placeholder="Your own" value={text} aria-invalid={bad} aria-label="Your own price limit in percent"
            onChange={(e) => { const t = e.target.value.replace(/[^\d.,]/g, "").slice(0, 5); setText(t); const v = Math.round(Number(t.replace(",", ".")) * 100); if (v >= MIN && v <= MAX) set(v); }} /><span>%</span></label>
          <p className="sx-fine" role="status">{bad ? "Pick anything from 0.1% to 50%." : bps > 1000 ? `At ${pctTxt(bps)} a bot can trade around you and take most of that. Use it only for thin tokens.` : bps < 100 ? "Very tight. Trades will often stop before they land." : "The most a price may move against you before the trade stops by itself. You then lose only gas."}</p>
        </div>
      )}
    </div>
  );
}
