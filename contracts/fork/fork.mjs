// Fork test for SextantRouter against a local anvil fork of Elysium (port 8547).
// node contracts/fork/fork.mjs   (from videos/sky, with anvil --fork-url https://rpc.montramarkets.xyz --port 8547 running)
import { createPublicClient, createWalletClient, http, parseAbi, parseEther, formatEther, maxUint256 } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import fs from "node:fs";

const RPC = "http://127.0.0.1:8547";
const chain = { id: 99901, name: "fork", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
// A fresh key: anvil's default accounts are EIP-7702-delegated to a sweeper on Elysium, which forwards any HYPE they receive.
const acct = privateKeyToAccount(generatePrivateKey());
const pub = createPublicClient({ chain, transport: http(RPC, { timeout: 180000 }) });
const wal = createWalletClient({ chain, transport: http(RPC, { timeout: 180000 }), account: acct });
const PM = "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1", ZAP = "0x8D92c4691A737840C7555Fc00FbbB84df5190490", WHYPE = "0xbA876237B0F021A6c6D852d6c26E107997cC5E81";
const COMPUTE = "0x78dcc3cd151357faf207bdc126bef46ef5d01df1", MEGACAP = "0xc76051ec06d24f434d8cca2929c90af32fee3a66";
const art = JSON.parse(fs.readFileSync(new URL("../out/SextantRouter.sol/SextantRouter.json", import.meta.url)));
const abi = art.abi;
const ERC = parseAbi(["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function assets() view returns (address[])", "function redeem(uint256,address,uint256,uint256[]) returns (uint256[])"]);
const ZA = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct Buy { address composite; uint256 shares; PoolKey[][] routes; uint256[] maxSpend; address to; uint256 deadline; }",
  "function zapIn(Buy b) payable returns (uint256[] spent)",
]);
const info = async (a) => {
  const j = await fetch("https://api.montramarkets.xyz/api/composites/" + a).then((r) => r.json());
  const legs = [...j.recipe].sort((x, y) => x.position - y.position);
  const routes = legs.map((l) => (l.kind === "wrapped" ? [] : (l.route?.hops ?? []).map((h) => ({ currency0: h.currency0, currency1: h.currency1, fee: h.fee, tickSpacing: h.tickSpacing, hooks: h.hooks }))));
  const p = j.pools.find((p) => p.main) ?? j.pools[0];
  const pool = p && { currency0: "0x0000000000000000000000000000000000000000", currency1: a, fee: p.fee, tickSpacing: p.tickSpacing, hooks: "0x0000000000000000000000000000000000000000" };
  return { j, legs, routes, pool };
};
const send = async (args) => { const h = await wal.writeContract(args); const r = await pub.waitForTransactionReceipt({ hash: h }); if (r.status !== "success") throw new Error("reverted " + args.functionName); return r; };
const dl = () => BigInt(Math.floor(Date.now() / 1000) + 3600);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };

// Elysium has an ArbSys-style precompile at 0x64 (arbBlockNumber) that Aero Slipstream hooks call; anvil lacks it, so stand in
// with code that returns block.number for any call (NUMBER PUSH1 0 MSTORE PUSH1 32 PUSH1 0 RETURN).
await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "anvil_setCode", params: ["0x0000000000000000000000000000000000000064", "0x4360005260206000f3"] }) });
await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "anvil_setBalance", params: [acct.address, "0x" + parseEther("1000").toString(16)] }) });
// ROUTER=0x… tests the router already deployed on Elysium (present in the fork); otherwise a fresh one is deployed
let R = process.env.ROUTER;
if (!R) { const hash = await wal.deployContract({ abi, bytecode: art.bytecode.object, args: [PM, ZAP, WHYPE] }); R = (await pub.waitForTransactionReceipt({ hash })).contractAddress; }
console.log("router", R);
const empty = async (assets) => {
  const hype = await pub.getBalance({ address: R });
  let toks = 0n; for (const a of assets) toks += await pub.readContract({ address: a, abi: ERC, functionName: "balanceOf", args: [R] });
  return hype === 0n && toks === 0n;
};

const C = await info(COMPUTE), M = await info(MEGACAP);
const cAssets = await pub.readContract({ address: COMPUTE, abi: ERC, functionName: "assets" });
const mAssets = await pub.readContract({ address: MEGACAP, abi: ERC, functionName: "assets" });

console.log("1. arbPoolToRedeem COMPUTE, 1 HYPE");
{ const sim = await pub.simulateContract({ account: acct, address: R, abi, functionName: "arbPoolToRedeem", args: [COMPUTE, C.pool, C.routes, 0n, dl()], value: parseEther("1") });
  console.log("     out", formatEther(sim.result)); ok(sim.result > parseEther("0.95") && sim.result < parseEther("1.01"), "returns ~1 HYPE less costs");
  await send({ address: R, abi, functionName: "arbPoolToRedeem", args: [COMPUTE, C.pool, C.routes, 0n, dl()], value: parseEther("1") });
  ok(await empty(cAssets.concat([COMPUTE])), "router keeps nothing");
  let reverted = false; try { await pub.simulateContract({ account: acct, address: R, abi, functionName: "arbPoolToRedeem", args: [COMPUTE, C.pool, C.routes, parseEther("1"), dl()], value: parseEther("1") }); } catch { reverted = true; }
  ok(reverted, "reverts when minOut not met (no free profit)"); }

console.log("2. arbMintToPool COMPUTE, 1 share for 1 HYPE");
{ const args = [COMPUTE, parseEther("1"), C.routes, C.routes.map(() => parseEther("1")), C.pool, 0n, dl()];
  const sim = await pub.simulateContract({ account: acct, address: R, abi, functionName: "arbMintToPool", args, value: parseEther("1") });
  console.log("     out", formatEther(sim.result)); ok(sim.result > parseEther("0.95"), "returns HYPE");
  await send({ address: R, abi, functionName: "arbMintToPool", args, value: parseEther("1") });
  ok(await empty(cAssets.concat([COMPUTE])), "router keeps nothing"); }

console.log("3. mintWithBags COMPUTE");
{ await send({ address: ZAP, abi: ZA, functionName: "zapIn", value: parseEther("5"), args: [{ composite: COMPUTE, shares: parseEther("3"), routes: C.routes, maxSpend: C.routes.map(() => parseEther("5")), to: acct.address, deadline: dl() }] });
  await send({ address: COMPUTE, abi: ERC, functionName: "redeem", args: [parseEther("3"), acct.address, 0n, cAssets.map(() => 0n)] });
  const bal = []; for (const a of cAssets) bal.push(await pub.readContract({ address: a, abi: ERC, functionName: "balanceOf", args: [acct.address] }));
  for (const a of cAssets) await send({ address: a, abi: ERC, functionName: "approve", args: [R, maxUint256] });
  const before = await pub.readContract({ address: COMPUTE, abi: ERC, functionName: "balanceOf", args: [acct.address] });
  const hypeBefore = await pub.getBalance({ address: acct.address });
  const rc = await send({ address: R, abi, functionName: "mintWithBags", args: [COMPUTE, parseEther("4"), bal, C.routes.map(() => parseEther("0.4")), C.routes, dl()], value: parseEther("2") });
  const { parseEventLogs } = await import("viem");
  for (const ev of parseEventLogs({ abi, logs: rc.logs })) console.log("     event", ev.eventName, Object.values(ev.args).map(String).join(" "));
  console.log("     bal used", bal.map((x) => formatEther(x)).join(", "), "gas", formatEther(rc.gasUsed * rc.effectiveGasPrice));
  const after = await pub.readContract({ address: COMPUTE, abi: ERC, functionName: "balanceOf", args: [acct.address] });
  const spent = hypeBefore - (await pub.getBalance({ address: acct.address }));
  console.log("     minted", formatEther(after - before), "spent HYPE (incl gas)", formatEther(spent));
  ok(after - before === parseEther("4"), "minted exactly 4 shares");
  ok(spent < parseEther("1.7") && spent > parseEther("0.5"), "paid only for the missing ~1 share (overbuy comes back as tokens)");
  ok(await empty(cAssets.concat([COMPUTE])), "router keeps nothing");
  const bal2 = []; for (const a of cAssets) bal2.push(await pub.readContract({ address: a, abi: ERC, functionName: "balanceOf", args: [acct.address] }));
  console.log("     leftover legs returned:", bal2.map((x) => formatEther(x)).join(", ")); }

console.log("4. swapBasket COMPUTE -> MEGACAP (they share wNVDAx)");
{ await send({ address: COMPUTE, abi: ERC, functionName: "approve", args: [R, maxUint256] });
  const mBefore = await pub.readContract({ address: MEGACAP, abi: ERC, functionName: "balanceOf", args: [acct.address] });
  const hypeBefore = await pub.getBalance({ address: acct.address });
  await send({ address: R, abi, functionName: "swapBasket", args: [{ from: COMPUTE, sharesIn: parseEther("1"), sellRoutes: C.routes, to: MEGACAP, sharesOut: parseEther("4"), buyRoutes: M.routes, spend: M.routes.map(() => parseEther("0.3")), minHypeBack: 0n }, dl()], value: parseEther("0.3") });
  const got = (await pub.readContract({ address: MEGACAP, abi: ERC, functionName: "balanceOf", args: [acct.address] })) - mBefore;
  const back = (await pub.getBalance({ address: acct.address })) - hypeBefore;
  console.log("     MEGACAP", formatEther(got), "HYPE back (after gas)", formatEther(back));
  ok(got === parseEther("4"), "got exactly 4 MEGACAP");
  ok(back > 0n, "leftover HYPE returned");
  ok(await empty(cAssets.concat(mAssets, [COMPUTE, MEGACAP])), "router keeps nothing"); }

console.log("5. quoteOutside (Aero Slipstream WHYPE->KNTQ)");
{ try { await pub.simulateContract({ account: acct, address: R, abi, functionName: "quoteOutside", args: ["0x97796d80b6a1db78632f7451196b04f307329eb6", false, parseEther("1")] }); ok(false, "should revert"); }
  catch (e) { const d = e.cause?.data ?? e.cause?.cause?.data; console.log("     ", d?.errorName, d?.args?.map((x) => formatEther(x)), String(e.shortMessage).slice(0,200), e.cause?.signature, e.cause?.raw); ok(d?.errorName === "Quote" && d.args[0] > 0n, "quote returns amount"); } }

console.log("6. poolBuy / poolSell / redeemSell");
{ const b0 = await pub.readContract({ address: COMPUTE, abi: ERC, functionName: "balanceOf", args: [acct.address] });
  const sim = await pub.simulateContract({ account: acct, address: R, abi, functionName: "poolBuy", args: [COMPUTE, C.pool, 0n, dl()], value: parseEther("1") });
  await send({ address: R, abi, functionName: "poolBuy", args: [COMPUTE, C.pool, sim.result, dl()], value: parseEther("1") });
  const b1 = await pub.readContract({ address: COMPUTE, abi: ERC, functionName: "balanceOf", args: [acct.address] });
  console.log("     poolBuy shares", formatEther(b1 - b0)); ok(b1 - b0 === sim.result, "poolBuy delivers the quoted shares");
  const h0 = await pub.getBalance({ address: acct.address });
  const s2 = await pub.simulateContract({ account: acct, address: R, abi, functionName: "poolSell", args: [COMPUTE, C.pool, parseEther("0.5"), 0n, dl()] });
  const r2 = await send({ address: R, abi, functionName: "poolSell", args: [COMPUTE, C.pool, parseEther("0.5"), s2.result, dl()] });
  const got = (await pub.getBalance({ address: acct.address })) - h0 + r2.gasUsed * r2.effectiveGasPrice;
  console.log("     poolSell HYPE", formatEther(got)); ok(got === s2.result, "poolSell pays the quoted HYPE");
  const wn0 = await pub.readContract({ address: cAssets[0], abi: ERC, functionName: "balanceOf", args: [acct.address] });
  const s3 = await pub.simulateContract({ account: acct, address: R, abi, functionName: "redeemSell", args: [COMPUTE, parseEther("1"), C.routes, 1n, 0n, dl()] });
  await send({ address: R, abi, functionName: "redeemSell", args: [COMPUTE, parseEther("1"), C.routes, 1n, s3.result * 99n / 100n, dl()] });
  const wn1 = await pub.readContract({ address: cAssets[0], abi: ERC, functionName: "balanceOf", args: [acct.address] });
  console.log("     redeemSell HYPE", formatEther(s3.result), "kept leg 0:", formatEther(wn1 - wn0));
  ok(wn1 > wn0 && s3.result > parseEther("0.4"), "redeemSell sells the rest and keeps the masked leg");
  ok(await empty(cAssets.concat([COMPUTE])), "router keeps nothing"); }

console.log("7. guards");
{ let r = false; try { await pub.simulateContract({ account: acct, address: R, abi, functionName: "arbPoolToRedeem", args: [COMPUTE, C.pool, C.routes, 0n, 1n], value: parseEther("1") }); } catch { r = true; } ok(r, "expired deadline reverts");
  r = false; try { await wal.sendTransaction({ to: R, value: 1n }); } catch { r = true; } ok(r, "refuses stray HYPE");
  r = false; try { await pub.simulateContract({ account: acct, address: R, abi, functionName: "arbPoolToRedeem", args: [COMPUTE, M.pool, C.routes, 0n, dl()], value: parseEther("1") }); } catch { r = true; } ok(r, "rejects a pool of another composite"); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
