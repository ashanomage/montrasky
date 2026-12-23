// What Sextant sends. Every call is signed in the visitor's own wallet; approvals are for the exact amount, never unlimited.
import type { Address } from "viem";
import { COMPOSITE_ABI, ERC20_ABI, ROUTER, ROUTER_ABI, ZAP, ZAP_ABI, pub, sendTx, type Session } from "./chain";
import type { Arb, Bags, Composite } from "./quote";

const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600);
const less = (x: bigint, bps: number) => (x * BigInt(10000 - bps)) / 10000n;
const more = (x: bigint, bps: number) => (x * BigInt(10000 + bps)) / 10000n + 1n;
export type Step = (label: string) => void;

function router(): Address { if (!ROUTER) throw new Error("Sextant's router is not live yet."); return ROUTER; }

export async function approveExact(s: Session, token: Address, spender: Address, amount: bigint, label: string, step: Step) {
  if (amount === 0n) return;
  const cur = await pub.readContract({ address: token, abi: ERC20_ABI, functionName: "allowance", args: [s.address, spender] });
  if (cur >= amount) return;
  step(`Approve ${label}`);
  await sendTx(s, { address: token, abi: ERC20_ABI, functionName: "approve", args: [spender, amount], chain: undefined, account: s.address });
}

export async function buyPool(s: Session, c: Composite, hypeIn: bigint, quoted: bigint, slipBps: number, step: Step) {
  step("Confirm the buy in your wallet");
  return sendTx(s, { address: router(), abi: ROUTER_ABI, functionName: "poolBuy", args: [c.address, c.pool!, less(quoted, slipBps), deadline()], value: hypeIn, chain: undefined, account: s.address });
}

/** Mint through the zap; `to` may be another wallet (a gift: the shares go there, unspent HYPE too, so it is kept under 1%).
 *  `value` is what the wallet sends: the quoted cost plus the cushion the visitor allowed. The zap returns what it does not use. */
export async function buyZap(s: Session, c: Composite, value: bigint, shares: bigint, spent: bigint[], slipBps: number, step: Step, to: Address = s.address) {
  step("Confirm the mint in your wallet");
  const maxSpend = spent.map((x) => more(x, slipBps));
  return sendTx(s, {
    address: ZAP, abi: ZAP_ABI, functionName: "zapIn", value, chain: undefined, account: s.address,
    args: [{ composite: c.address, shares, routes: c.legs.map((l) => l.route), maxSpend, to, deadline: deadline() }],
  });
}

export async function buyWithBags(s: Session, c: Composite, shares: bigint, q: { use: bigint[]; spend: bigint[]; hype: bigint }, step: Step) {
  const R = router();
  for (let i = 0; i < c.legs.length; i++) await approveExact(s, c.legs[i].address, R, q.use[i], c.legs[i].symbol, step);
  step("Confirm the mint in your wallet");
  return sendTx(s, { address: R, abi: ROUTER_ABI, functionName: "mintWithBags", args: [c.address, shares, q.use, q.spend, c.legs.map((l) => l.route), deadline()], value: q.hype, chain: undefined, account: s.address });
}

export async function sellPool(s: Session, c: Composite, shares: bigint, quoted: bigint, slipBps: number, step: Step) {
  const R = router();
  await approveExact(s, c.address, R, shares, c.symbol, step);
  step("Confirm the sale in your wallet");
  return sendTx(s, { address: R, abi: ROUTER_ABI, functionName: "poolSell", args: [c.address, c.pool!, shares, less(quoted, slipBps), deadline()], chain: undefined, account: s.address });
}

/** Collect rewards, redeem, sell every token not kept. keepMask = every bit takes everything in kind. */
export async function sellRedeem(s: Session, c: Composite, shares: bigint, keepMask: bigint, quoted: bigint, slipBps: number, step: Step) {
  const R = router();
  await approveExact(s, c.address, R, shares, c.symbol, step);
  step("Confirm in your wallet");
  return sendTx(s, { address: R, abi: ROUTER_ABI, functionName: "redeemSell", args: [c.address, shares, c.legs.map((l) => l.route), keepMask, less(quoted, slipBps), deadline()], chain: undefined, account: s.address });
}

/** Without the router: collect rewards, then redeem in kind straight on the composite (two signatures). */
export async function redeemDirect(s: Session, c: Composite, shares: bigint, step: Step) {
  if (c.claimMask > 0n) { step("Collect rewards first (1 of 2)"); await sendTx(s, { address: c.address, abi: COMPOSITE_ABI, functionName: "harvest", args: [c.claimMask], chain: undefined, account: s.address }); }
  step(c.claimMask > 0n ? "Redeem (2 of 2)" : "Confirm the redeem in your wallet");
  return sendTx(s, { address: c.address, abi: COMPOSITE_ABI, functionName: "redeem", args: [shares, s.address, 0n, c.legs.map(() => 0n)], chain: undefined, account: s.address });
}

export async function harvest(s: Session, c: Composite, step: Step) {
  step("Confirm in your wallet");
  return sendTx(s, { address: c.address, abi: COMPOSITE_ABI, functionName: "harvest", args: [c.claimMask], chain: undefined, account: s.address });
}

export async function runArb(s: Session, c: Composite, a: NonNullable<Arb>, minProfitBps: number, slipBps: number, step: Step) {
  const R = router();
  const minOut = a.hypeIn + (a.hypeIn * BigInt(minProfitBps)) / 10000n;
  step("Confirm the arbitrage in your wallet");
  if (a.dir === "poolToRedeem")
    return sendTx(s, { address: R, abi: ROUTER_ABI, functionName: "arbPoolToRedeem", args: [c.address, c.pool!, c.legs.map((l) => l.route), minOut, deadline()], value: a.hypeIn, chain: undefined, account: s.address });
  return sendTx(s, {
    address: R, abi: ROUTER_ABI, functionName: "arbMintToPool", value: a.hypeIn, chain: undefined, account: s.address,
    args: [c.address, a.shares!, c.legs.map((l) => l.route), a.spent!.map((x) => more(x, slipBps)), c.pool!, minOut, deadline()],
  });
}

export async function swapBasket(
  s: Session, from: Composite, sharesIn: bigint, to: Composite, sharesOut: bigint, spend: bigint[], extraHype: bigint, minBack: bigint, step: Step,
) {
  const R = router();
  await approveExact(s, from.address, R, sharesIn, from.symbol, step);
  step("Confirm the swap in your wallet");
  return sendTx(s, {
    address: R, abi: ROUTER_ABI, functionName: "swapBasket", value: extraHype, chain: undefined, account: s.address,
    args: [{ from: from.address, sharesIn, sellRoutes: from.legs.map((l) => l.route), to: to.address, sharesOut, buyRoutes: to.legs.map((l) => l.route), spend, minHypeBack: minBack }, deadline()],
  });
}

export type { Bags };
