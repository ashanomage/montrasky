// Elysium chain, Montra's composite contracts and the visitor's wallet.
// Every address below was read from Montra's registry (0xF1E2…2aa7) on 2026-12-19; the app checks the zap and
// pool manager against the registry again at start (see verifyRegistry) and refuses to send value if they moved.
import { type Abi, getAddress, createPublicClient, createWalletClient, custom, defineChain, http, parseAbi, stringToHex, type Address, type EIP1193Provider } from "viem";

export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [(import.meta.env.VITE_RPC as string | undefined) ?? "https://rpc.montramarkets.xyz"] } },
});

export const REGISTRY = "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7" as Address;
export const ZAP = "0x8D92c4691A737840C7555Fc00FbbB84df5190490" as Address;
export const POOL_MANAGER = "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1" as Address;
export const QUOTER = "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5" as Address;
export const WHYPE = "0xbA876237B0F021A6c6D852d6c26E107997cC5E81" as Address;
export const NATIVE = "0x0000000000000000000000000000000000000000" as Address;
/** SextantRouter, once deployed (set at build time with VITE_SEXTANT, or in public/sextant.json). */
export let ROUTER: Address | null = (import.meta.env.VITE_SEXTANT as Address | undefined) ?? "0xa7a5ad16b896028725fa398b94d3e8fe66ea9908";
/** WalletConnect (Reown) project id, from public/sextant.json "wc". */
export let WC_PROJECT: string | null = (import.meta.env.VITE_WC as string | undefined) ?? null;
export async function loadRouter() {
  try {
    const j = await fetch("/sextant.json", { cache: "no-store" }).then((r) => r.json());
    if (/^0x[0-9a-fA-F]{40}$/.test(j.router)) ROUTER = j.router;
    if (typeof j.wc === "string" && /^[0-9a-f]{32}$/.test(j.wc)) WC_PROJECT = j.wc;
  } catch {}
  return ROUTER;
}

/** WalletConnect: phone wallets by QR code (or deep link on a phone). Loaded only when someone picks it. */
export async function walletConnect(): Promise<WalletInfo> {
  if (!WC_PROJECT) throw new Error("WalletConnect is not set up yet.");
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const provider = await EthereumProvider.init({
    projectId: WC_PROJECT,
    optionalChains: [elysium.id],
    rpcMap: { [elysium.id]: elysium.rpcUrls.default.http[0] },
    showQrModal: true,
    qrModalOptions: { themeMode: "dark", themeVariables: { "--wcm-accent-color": "#d6b26a", "--wcm-background-color": "#0d0c0b", "--wcm-z-index": "80" } as never },
    metadata: { name: "Montra Sky", description: "Every Montra holder is a star. Sextant routes Montra composites.", url: location.origin, icons: [location.origin + "/mark-light.svg"] },
  });
  await provider.connect();
  return { id: "walletconnect", name: "WalletConnect", icon: "/logos/walletconnect.svg", provider: provider as unknown as EIP1193Provider };
}

export const pub = createPublicClient({ chain: elysium, transport: http(undefined, { batch: { wait: 16 } }) });

export const COMPOSITE_ABI = parseAbi([
  "function assets() view returns (address[])",
  "function claimMask() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function previewMint(uint256 shares) view returns (uint256[])",
  "function previewRedeem(uint256 shares) view returns (uint256[])",
  "function harvest(uint256 mask)",
  "function redeem(uint256 shares, address to, uint256 skipMask, uint256[] minOut) returns (uint256[])",
]);
export const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
]);
export const ZAP_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct Buy { address composite; uint256 shares; PoolKey[][] routes; uint256[] maxSpend; address to; uint256 deadline; }",
  "function zapIn(Buy b) payable returns (uint256[] spent)",
]);
export const QUOTER_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct QS { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }",
  "function quoteExactInputSingle(QS params) returns (uint256 amountOut, uint256 gasEstimate)",
]);
export const ROUTER_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct Basket { address from; uint256 sharesIn; PoolKey[][] sellRoutes; address to; uint256 sharesOut; PoolKey[][] buyRoutes; uint256[] spend; uint256 minHypeBack; }",
  "function poolBuy(address composite, PoolKey pool, uint256 minShares, uint256 deadline) payable returns (uint256 shares)",
  "function poolSell(address composite, PoolKey pool, uint256 shares, uint256 minOut, uint256 deadline) returns (uint256 out)",
  "function redeemSell(address composite, uint256 shares, PoolKey[][] routes, uint256 keepMask, uint256 minOut, uint256 deadline) returns (uint256 out)",
  "function arbPoolToRedeem(address composite, PoolKey pool, PoolKey[][] routes, uint256 minOut, uint256 deadline) payable returns (uint256 out)",
  "function arbMintToPool(address composite, uint256 shares, PoolKey[][] routes, uint256[] maxSpend, PoolKey pool, uint256 minOut, uint256 deadline) payable returns (uint256 out)",
  "function mintWithBags(address composite, uint256 shares, uint256[] use, uint256[] spend, PoolKey[][] routes, uint256 deadline) payable",
  "function swapBasket(Basket s, uint256 deadline) payable",
  "function quoteOutside(address pool, bool zeroForOne, uint256 amountIn)",
  "error Quote(uint256 amountOut)",
  "error BelowMin(uint256 out, uint256 min)",
  "error Expired()",
  "error NoRoute(address asset)",
  "error BadRoute(address asset)",
]);

/** The zap and pool manager the app trusts must still be what Montra's registry names. */
export async function verifyRegistry() {
  const abi = parseAbi(["function get(bytes32) view returns (address)"]);
  const [zap, pm] = await Promise.all(
    ["compositeZap", "poolManager"].map((k) => pub.readContract({ address: REGISTRY, abi, functionName: "get", args: [stringToHex(k, { size: 32 })] })),
  );
  return zap.toLowerCase() === ZAP.toLowerCase() && pm.toLowerCase() === POOL_MANAGER.toLowerCase();
}

// ------------------------------------------------------------------ wallets (EIP-6963 discovery, then window.ethereum)

export type WalletInfo = { id: string; name: string; icon: string; provider: EIP1193Provider };
const found = new Map<string, WalletInfo>();
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e: Event) => {
    const d = (e as CustomEvent).detail as { info: { uuid: string; name: string; icon: string; rdns: string }; provider: EIP1193Provider };
    found.set(d.info.rdns || d.info.uuid, { id: d.info.rdns || d.info.uuid, name: d.info.name, icon: d.info.icon, provider: d.provider });
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
export function wallets(): WalletInfo[] {
  const list = [...found.values()];
  const eth = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
  if (!list.length && eth) list.push({ id: "injected", name: "Browser wallet", icon: "", provider: eth });
  return list;
}

export type Session = { address: Address; provider: EIP1193Provider; name: string };
const KEY = "sky.wallet";

export async function connectWith(w: WalletInfo): Promise<Session> {
  const [a] = (await w.provider.request({ method: "eth_requestAccounts" })) as Address[];
  await ensureChain(w.provider);
  localStorage.setItem(KEY, w.id);
  return { address: getAddress(a), provider: w.provider, name: w.name };
}
/** Reconnect silently to the wallet used last time, if it is still authorised. */
export async function resume(): Promise<Session | null> {
  const id = localStorage.getItem(KEY); if (!id) return null;
  await new Promise((r) => setTimeout(r, 300)); // let wallets announce
  const w = wallets().find((x) => x.id === id); if (!w) return null;
  const [a] = (await w.provider.request({ method: "eth_accounts" })) as Address[];
  return a ? { address: getAddress(a), provider: w.provider, name: w.name } : null;
}
export function forget() { localStorage.removeItem(KEY); }

export async function ensureChain(p: EIP1193Provider) {
  const hex = ("0x" + elysium.id.toString(16)) as `0x${string}`;
  const cur = (await p.request({ method: "eth_chainId" })) as string;
  if (cur?.toLowerCase() === hex) return;
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (err) {
    const code = (err as { code?: number; data?: { originalError?: { code?: number } } }).code ?? (err as { data?: { originalError?: { code?: number } } }).data?.originalError?.code;
    if (code !== 4902 && code !== -32603) throw err;
    await p.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hex, chainName: "Elysium", nativeCurrency: elysium.nativeCurrency, rpcUrls: [...elysium.rpcUrls.default.http], blockExplorerUrls: null }],
    } as never);
  }
}

export async function walletClient(s: Session) {
  await ensureChain(s.provider);
  return createWalletClient({ chain: elysium, transport: custom(s.provider), account: s.address });
}

/** Send one transaction and wait for it; returns the receipt or throws a readable error. */
/** The hash of the last transaction this app sent, for the confirmation line. */
export let lastTx: string | null = null;
export type WriteReq = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint; chain?: undefined; account?: Address };
export async function sendTx(s: Session, req: WriteReq) {
  const wc = await walletClient(s);
  const hash = await wc.writeContract(req as never);
  lastTx = hash;
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The transaction reverted on chain. Nothing was spent but gas.");
  return r;
}

export function readable(e: unknown): string {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
  if (/user rejected|denied|rejected the request/i.test(m)) return "You cancelled it in your wallet. Nothing was sent.";
  if (/insufficient funds/i.test(m)) return "Not enough HYPE in this wallet for that amount plus gas.";
  if (/BelowMin|Slipped|UnderMin|OverMax/i.test(m)) return "Prices moved past your limit, so it stopped and nothing changed. Get a new quote and try again.";
  if (/Expired/i.test(m)) return "The quote expired before it landed. Get a new quote and try again.";
  return m.length > 180 ? m.slice(0, 177) + "…" : m;
}
