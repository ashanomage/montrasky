import { useEffect, useRef, useState } from "react";
import { formatEther } from "viem";
import { short } from "../api";
import { WC_PROJECT, readable, walletConnect, wallets, type WalletInfo } from "../sextant/chain";
import { useWallet, wallet } from "../sextant/useWallet";

/** Top-right: "Connect wallet", or the connected address and its HYPE. */
export function WalletButton() {
  const { session, balance, pickerOpen } = useWallet();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    addEventListener("pointerdown", f); return () => removeEventListener("pointerdown", f);
  }, [menu]);
  return (
    <div className="wbtn-wrap" ref={ref}>
      {session ? (
        <button type="button" className="wbtn on" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
          <i className="wdot" aria-hidden="true" />
          <span className="mono">{short(session.address)}</span>
          {balance != null && <span className="mono dim wbal">{Number(formatEther(balance)).toFixed(3)} HYPE</span>}
        </button>
      ) : (
        <button type="button" className="wbtn" onClick={() => wallet.open()}><span className="wfull-label">Connect wallet</span><span className="wshort-label">Connect</span></button>
      )}
      {menu && session && (
        <div className="wmenu" role="menu">
          <p className="label">Connected · {session.name}</p>
          <p className="mono wfull">{session.address}</p>
          <button type="button" role="menuitem" className="row" onClick={() => { navigator.clipboard?.writeText(session.address); setMenu(false); }}>Copy address</button>
          <button type="button" role="menuitem" className="row" onClick={() => { wallet.disconnect(); setMenu(false); }}>Disconnect</button>
        </div>
      )}
      {pickerOpen && <WalletPicker />}
    </div>
  );
}

function WalletPicker() {
  const [list, setList] = useState<WalletInfo[]>(() => wallets());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const t = setTimeout(() => setList(wallets()), 250);
    const k = (e: KeyboardEvent) => e.key === "Escape" && wallet.close();
    addEventListener("keydown", k);
    return () => { clearTimeout(t); removeEventListener("keydown", k); };
  }, []);
  const go = async (w: WalletInfo) => {
    setBusy(w.id); setErr(null);
    try { await wallet.connect(w); } catch (e) { setErr(readable(e)); } finally { setBusy(null); }
  };
  return (
    <div className="wp-scrim" onPointerDown={(e) => e.target === e.currentTarget && wallet.close()}>
      <div className="wp" role="dialog" aria-modal="true" aria-labelledby="wp-title">
        <div className="wp-head">
          <div>
            <p className="label">Elysium · chain 99901</p>
            <h2 id="wp-title" className="wp-title">Connect a wallet</h2>
          </div>
          <button type="button" className="icon-btn" onClick={() => wallet.close()} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </div>
        {(list.length > 0 || WC_PROJECT) ? (
          <ul className="wlist">
            {WC_PROJECT && (
              <li>
                <button type="button" className="wopt" disabled={!!busy} onClick={async () => {
                  setBusy("walletconnect"); setErr(null);
                  try { const w = await walletConnect(); await wallet.connect(w); } catch (e) { setErr(readable(e)); } finally { setBusy(null); }
                }}>
                  <img src="/logos/walletconnect.svg" alt="" width={28} height={28} />
                  <span>WalletConnect</span>
                  <span className="dim r">{busy === "walletconnect" ? "Scan the code…" : "Phone wallets"}</span>
                </button>
              </li>
            )}
            {list.map((w) => (
              <li key={w.id}>
                <button type="button" className="wopt" onClick={() => go(w)} disabled={!!busy}>
                  {w.icon ? <img src={w.icon} alt="" width={28} height={28} /> : <span className="wicon-blank" aria-hidden="true" />}
                  <span>{w.name}</span>
                  <span className="dim r">{busy === w.id ? "Check your wallet…" : "Browser"}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="wp-note">No browser wallet found here. Install Rabby or MetaMask, or open this page inside your wallet app's browser.</p>
        )}
        {err && <p className="wp-err" role="alert">{err}</p>}
        <p className="wp-foot">Sky only asks your wallet to sign what you choose. It never holds your keys or your funds. If Elysium is missing from your wallet, it is added for you.</p>
      </div>
    </div>
  );
}
