// /?deploy: the owner deploys SextantRouter from their own wallet (no owner, no admin: nobody controls it afterwards).
import { useState } from "react";
import { formatEther, parseAbi, parseEther, decodeErrorResult, encodeFunctionData, type Address } from "viem";
import { POOL_MANAGER, ROUTER_ABI, WHYPE, ZAP, pub, readable, walletClient } from "../sextant/chain";
import { wallet, useWallet } from "../sextant/useWallet";
import code from "../sextant/router.bytecode.json";

const CTOR = parseAbi(["constructor(address poolManager, address zap, address wrapped)"]);

export function Deploy() {
  const { session, balance } = useWallet();
  const [step, setStep] = useState<string | null>(null);
  const [addr, setAddr] = useState<Address | null>(null);
  const [check, setCheck] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setErr(null);
    try {
      const s = await wallet.need();
      setStep("Confirm the deploy in your wallet");
      const wc = await walletClient(s);
      const hash = await wc.deployContract({ abi: CTOR, bytecode: code.bytecode as `0x${string}`, args: [POOL_MANAGER, ZAP, WHYPE] });
      setStep("Waiting for the block…");
      const r = await pub.waitForTransactionReceipt({ hash });
      if (r.status !== "success" || !r.contractAddress) throw new Error("The deploy reverted.");
      setAddr(r.contractAddress);
      setStep("Checking it on chain…");
      // live check: quote 0.01 WHYPE through the Aero Slipstream pool that KNTQ routes use
      try {
        await pub.call({ to: r.contractAddress, data: encodeFunctionData({ abi: ROUTER_ABI, functionName: "quoteOutside", args: ["0x97796d80b6a1db78632f7451196b04f307329eb6", false, parseEther("0.01")] }) });
        setCheck("The router answered, but not with a quote. Tell Claude.");
      } catch (e) {
        const data = (e as { data?: `0x${string}` }).data ?? (e as { cause?: { data?: `0x${string}` } }).cause?.data;
        try { const d = decodeErrorResult({ abi: ROUTER_ABI, data: data! }); setCheck(d.errorName === "Quote" ? `Live check passed: 0.01 WHYPE quotes ${Number(formatEther(d.args[0] as bigint)).toFixed(6)} KNTQ on Aero Slipstream.` : `Check answered ${d.errorName}.`); }
        catch { setCheck("Deployed. The live quote check could not be read; Claude will check it."); }
      }
    } catch (e) { setErr(readable(e)); } finally { setStep(null); }
  };
  return (
    <div className="deploy">
      <div className="wp">
        <p className="label">Montra Sky · one-time setup</p>
        <h1 className="wp-title">Deploy Sextant's router</h1>
        <p className="wp-note">This puts the SextantRouter contract on Elysium from your wallet. It has no owner, no admin key and no fee: once it is deployed nobody, including you or Claude, can change it, pause it or take funds from it. It costs about 2.8M gas, around 0.003 HYPE.</p>
        <dl className="stats" style={{ marginTop: 16 }}>
          <div><dt>Pool manager</dt><dd className="mono" style={{ fontSize: 12 }}>{POOL_MANAGER}</dd></div>
          <div><dt>Zap</dt><dd className="mono" style={{ fontSize: 12 }}>{ZAP}</dd></div>
        </dl>
        {session && <p className="wp-foot">From <span className="mono">{session.address}</span>{balance != null && <> · {Number(formatEther(balance)).toFixed(4)} HYPE</>}</p>}
        {!addr ? (
          <button type="button" className="btn-gold wide" onClick={go} disabled={!!step} style={{ marginTop: 14 }}>{step ?? (session ? "Deploy the router" : "Connect a wallet to deploy")}</button>
        ) : (
          <div className="sx-swapq" style={{ marginTop: 14 }}>
            <p className="label">Deployed at</p>
            <p className="mono" style={{ wordBreak: "break-all", margin: 0 }}>{addr}</p>
            <button type="button" className="btn-ghost" onClick={() => navigator.clipboard?.writeText(addr)}>Copy the address</button>
            <p className="sx-fine">{check ?? step}</p>
            <p className="sx-fine">Send this address to Claude in chat. It goes live on the site with the next deploy.</p>
          </div>
        )}
        {err && <p className="wp-err" role="alert">{err}</p>}
      </div>
    </div>
  );
}
