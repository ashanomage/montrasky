// One wallet session for the whole app, with a tiny subscribe store (no extra state library).
import { useEffect, useSyncExternalStore } from "react";
import { getAddress } from "viem";
import { connectWith, forget, pub, resume, type Session, type WalletInfo } from "./chain";

let session: Session | null = null;
let balance: bigint | null = null;
let pickerOpen = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
let snap: { session: Session | null; balance: bigint | null; pickerOpen: boolean } = { session, balance, pickerOpen };
const refreshSnap = () => { snap = { session, balance, pickerOpen }; emit(); };

export const wallet = {
  get: () => snap,
  subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); },
  open: () => { pickerOpen = true; refreshSnap(); },
  close: () => { pickerOpen = false; refreshSnap(); },
  async connect(w: WalletInfo) {
    session = await connectWith(w);
    pickerOpen = false;
    watch(session);
    refreshSnap();
    await wallet.refresh();
  },
  disconnect() { session = null; balance = null; forget(); refreshSnap(); },
  async refresh() {
    if (!session) return;
    try { balance = await pub.getBalance({ address: session.address }); refreshSnap(); } catch {}
  },
  /** Resolves with a session, opening the picker first if there is none. */
  async need(): Promise<Session> {
    if (session) return session;
    wallet.open();
    return new Promise((res, rej) => {
      const off = wallet.subscribe(() => {
        if (session) { off(); res(session); }
        else if (!pickerOpen) { off(); rej(new Error("No wallet connected.")); }
      });
    });
  },
};

function watch(s: Session) {
  const p = s.provider as unknown as { on?: (e: string, f: (x: unknown) => void) => void };
  p.on?.("accountsChanged", (a) => {
    const list = a as string[];
    if (!list?.length) wallet.disconnect();
    else if (session) { session = { ...session, address: getAddress(list[0]) }; refreshSnap(); wallet.refresh(); }
  });
}

let resumed = false;
export function useWallet() {
  const s = useSyncExternalStore(wallet.subscribe, wallet.get);
  useEffect(() => {
    if (resumed) return; resumed = true;
    resume().then((r) => { if (r) { session = r; watch(r); refreshSnap(); wallet.refresh(); } }).catch(() => {});
    const t = setInterval(() => wallet.refresh(), 20000);
    return () => clearInterval(t);
  }, []);
  return s;
}
