// Montra Sky API (pm2 montrasky-api, 127.0.0.1:8794, behind Caddy at /api/*).
// Reads the index the indexer writes. Everything here is an on-chain heuristic: wallets are "linked by transfers", never "the same person".
import { createServer } from "node:http";
import { fork } from "node:child_process";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { open, kvGet, call, api as montra, log, starPos, spreadFor, ZERO, DEAD, PM, DIR, WWW } from "./lib.mjs";

const PORT = 8794;
// This file runs twice: the API itself, and a worker child (SKY_WORKER=1) that does the heavy index reads. SQLite reads are
// synchronous, so a bubble map built inside the API would hold every other request until it finished.
const WORKER = process.env.SKY_WORKER === "1";
const db = open(DIR + "/sky.db", true);
const q = (sql) => db.prepare(sql);
const isAddr = (s) => /^0x[0-9a-f]{40}$/.test(s);

// ------------------------------------------------------------------ the current star set (reverse map: wallet id -> star index)
let snap = { ver: null, order: null, rev: null, centers: null, homecount: null, meta: null };
function loadSnap() {
  try {
    const { ver } = JSON.parse(readFileSync(`${WWW}/data/latest.json`, "utf8"));
    if (ver === snap.ver) return;
    const ob = readFileSync(`${DIR}/snap/${ver}.order`);
    const order = new Int32Array(ob.buffer, ob.byteOffset, ob.length / 4);
    let max = 0; for (const w of order) if (w > max) max = w;
    const rev = new Int32Array(max + 1).fill(-1);
    order.forEach((w, i) => (rev[w] = i));
    const cb = readFileSync(`${DIR}/snap/${ver}.centers`), hb = readFileSync(`${DIR}/snap/${ver}.homecount`);
    const meta = JSON.parse(readFileSync(`${WWW}/data/${ver}/meta.json`, "utf8"));
    const pos = new Int16Array(order.length * 3);
    let at = 0;
    meta.chunks.forEach((n, k) => { const b = readFileSync(`${WWW}/data/${ver}/s${k}.bin`); pos.set(new Int16Array(b.buffer, b.byteOffset, n * 3), at * 3); at += n; });
    snap = { ver, order, rev, pos, centers: new Float32Array(cb.buffer, cb.byteOffset, cb.length / 4), homecount: new Uint32Array(hb.buffer, hb.byteOffset, hb.length / 4), meta };
    log("star set", ver, order.length);
  } catch (e) { if (snap.ver == null) log("no star set yet:", e.message); }
}
const orders = new Map(); // older sets, for pages still showing them (the Pages build carries its own)
function orderFor(ver) {
  if (ver === snap.ver) return snap.order;
  if (orders.has(ver)) return orders.get(ver);
  const p = `${DIR}/snap/${ver}.order`;
  if (!/^\d{12}$/.test(ver) || !existsSync(p)) return null;
  const b = readFileSync(p); const o = new Int32Array(b.buffer, b.byteOffset, b.length / 4);
  if (orders.size > 6) orders.delete(orders.keys().next().value);
  orders.set(ver, o); return o;
}
loadSnap(); setInterval(loadSnap, 60e3);

// ------------------------------------------------------------------ helpers
const feed = () => kvGet(db, "feed", { tokens: {} }).tokens;
let feedCache = { at: 0, v: {} };
const F = () => { if (Date.now() - feedCache.at > 60e3) feedCache = { at: Date.now(), v: feed() }; return feedCache.v; };
const addrId = (a) => q("SELECT id, a, first_block, first_ts, last_block, kind FROM addr WHERE a=?").get(a);
const addrOf = (id) => q("SELECT a, kind FROM addr WHERE id=?").get(id);
const tokRow = (id) => q("SELECT id, a, block, ts, creator FROM token WHERE id=?").get(id);
const tokMeta = (a) => { const f = F()[a]; return f ? { s: f.s, n: f.n, i: f.i, p: f.p, m: f.m, h: f.h, g: f.g } : null; };
const hex = (b) => (b ? "0x" + Buffer.from(b).toString("hex") : null);
const PM_ID = q("SELECT id FROM addr WHERE a=?").get(PM)?.id ?? -1;
const NOT_STARS = [PM_ID, q("SELECT id FROM addr WHERE a=?").get(ZERO)?.id ?? -1, q("SELECT id FROM addr WHERE a=?").get(DEAD)?.id ?? -1].join(",");

/** Wallet or contract? eth_getCode in one batch for the unknown ones; cached in memory (the indexer owns the table). */
const kinds = new Map();
let kindsPausedUntil = 0;
/** kindsOf with a time budget: whatever is not known within `ms` counts as unknown (a wallet unless it is a hub); the checks
 *  keep running and land in the cache for next time. */
async function kindsQuick(list, ms = 700) {
  const fn = (a) => (a === ZERO || a === DEAD ? 3 : kinds.get(a) ?? 0);
  return Promise.race([kindsOf(list), new Promise((r) => setTimeout(() => r(fn), ms))]);
}
async function kindsOf(list) {
  const need = list.filter((x) => !kinds.has(x.a) && !(x.kind > 0));
  for (const x of list) if (x.kind > 0) kinds.set(x.a, x.kind);
  // small batches; the RPC rate-limits per client, so stop at the first 429 and leave the rest unknown (unknown = wallet)
  if (Date.now() < kindsPausedUntil) return (a) => (a === ZERO || a === DEAD ? 3 : kinds.get(a) ?? 0);
  for (let i = 0; i < need.length; i += 20) {
    const part = need.slice(i, i + 20);
    try {
      const r = await fetch("https://rpc.montramarkets.xyz", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(part.map((x, k) => ({ jsonrpc: "2.0", id: k, method: "eth_getCode", params: [x.a, "latest"] }))), signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (r.status === 429 || !Array.isArray(j)) { kindsPausedUntil = Date.now() + 1000 * (Number(j?.retryAfter ?? j?.error?.data?.retryAfter) || 30); break; }
      for (const res of Array.isArray(j) ? j : []) { const x = part[res.id]; if (x && typeof res.result === "string") kinds.set(x.a, isContractCode(res.result) ? 2 : 1); }
    } catch {}
  }
  if (kinds.size > 300000) kinds.clear();
  return (a) => (a === ZERO || a === DEAD ? 3 : kinds.get(a) ?? 0);
}

// EIP-7702 wallets carry a 23-byte delegation designator (0xef0100 + address): they are people, not contracts
const isContractCode = (c) => !!c && c !== "0x" && !/^0xef0100[0-9a-f]{40}$/i.test(c);
// unknown kind (getCode not answered yet): a wallet unless it is a hub (routers and pools touch hundreds of wallets)
const degStmt = () => q("SELECT COUNT(*) d FROM (SELECT DISTINCT t o FROM xfer WHERE f=? LIMIT 201)");
const isPersonish = (kindFn, a, id) => { const k = kindFn(a); if (k === 1) return true; if (k !== 0 || a === PM) return false; return degStmt().get(id).d <= 200; };
const cache = new Map();
/** Serve the last answer at once while a fresh one is worked out (answers older than `maxStale` wait for the new one). */
const pending = new Map();
async function swr(key, fresh, maxStale, fn) {
  const hit = cache.get(key);
  const refresh = () => { if (!pending.has(key)) pending.set(key, fn().then((v) => { cache.set(key, { at: Date.now(), v }); return v; }).finally(() => pending.delete(key))); return pending.get(key); };
  if (hit && Date.now() - hit.at < fresh) return hit.v;
  if (hit && Date.now() - hit.at < maxStale) { refresh().catch(() => {}); return hit.v; }
  return refresh();
}
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.v;
  const v = await fn();
  cache.set(key, { at: Date.now(), v });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return v;
}

// ------------------------------------------------------------------ a wallet, traced
const placeCache = new Map();
function placeOf(id) {
  if (!snap.ver || id == null || id === PM_ID) return null;
  if (id < snap.rev.length && snap.rev[id] >= 0) {
    const i = snap.rev[id], k = snap.meta.scale;
    return { ver: snap.ver, i, pos: [snap.pos[i * 3] * k, snap.pos[i * 3 + 1] * k, snap.pos[i * 3 + 2] * k].map((v) => Math.round(v * 100) / 100) };
  }
  const key = snap.ver + ":" + id;
  if (placeCache.has(key)) return placeCache.get(key);
  // not in the star set yet: place it the way the snapshot would (contracts holding thousands of tokens are not stars)
  const rows = q("SELECT b.tok, b.b, t.a FROM bal b JOIN token t ON t.id=b.tok WHERE b.w=? AND b.b > 1e-6 LIMIT 2001").all(id);
  let out = null;
  if (rows.length && rows.length <= 2000) {
    const toks = F();
    let best = -1, home = -1;
    for (const r of rows) { const v = r.b * (toks[r.a]?.p ?? 0) + r.b * 1e-15; if (v > best) { best = v; home = r.tok; } }
    if (home >= 0 && home * 3 + 2 < snap.centers.length) {
      const c = [snap.centers[home * 3], snap.centers[home * 3 + 1], snap.centers[home * 3 + 2]];
      out = { ver: snap.ver, i: -1, pos: starPos(id, c, spreadFor(snap.homecount[home] ?? 1), 1).map((v) => Math.round(v * 100) / 100) };
    }
  }
  if (placeCache.size > 50000) placeCache.clear();
  placeCache.set(key, out);
  return out;
}

function centerOf(tok) {
  if (!snap.centers || tok * 3 + 2 >= snap.centers.length) return null;
  return [snap.centers[tok * 3], snap.centers[tok * 3 + 1], snap.centers[tok * 3 + 2]].map((v) => Math.round(v * 10) / 10);
}

async function wallet(a) {
  const me = addrId(a);
  if (!me) return { a, known: false, progress: kvGet(db, "progress", null) };
  const toks = F();
  const holdings = q("SELECT b.tok, b.b, t.a, t.ts FROM bal b JOIN token t ON t.id=b.tok WHERE b.w=? AND b.b > 1e-6").all(me.id)
    .map((r) => { const m = toks[r.a]; return { a: r.a, b: r.b, usd: r.b * (m?.p ?? 0), s: m?.s ?? null, n: m?.n ?? null, i: m?.i ?? null, l: r.ts }; })
    .sort((x, y) => y.usd - x.usd || y.b - x.b);
  const xs = q(`SELECT x.tok, x.f, x.t, x.amt, x.block, x.ts, x.tx, t.a ta FROM xfer x JOIN token t ON t.id=x.tok WHERE x.f=? OR x.t=? ORDER BY x.block DESC LIMIT 400`).all(me.id, me.id);
  const ids = new Set(); for (const x of xs) { ids.add(x.f); ids.add(x.t); }
  const A = new Map([...ids].map((i) => [i, addrOf(i)]));
  const kind = await kindsQuick([...A.values()].filter(Boolean).slice(0, 240));
  const transfers = xs.map((x) => {
    const out = x.f === me.id, other = A.get(out ? x.t : x.f)?.a;
    const m = toks[x.ta];
    return { dir: out ? "out" : "in", tok: x.ta, s: m?.s ?? null, i: m?.i ?? null, amt: x.amt, usd: x.amt * (m?.p ?? 0), other, otherKind: kind(other), ts: x.ts, tx: hex(x.tx) };
  });
  // counterparts that are wallets (not pools, routers or contracts): who it trades tokens with directly
  const cp = q(`SELECT o, SUM(n) n, SUM(outn) outn, MIN(first) first FROM (
      SELECT t o, COUNT(*) n, COUNT(*) outn, MIN(ts) first FROM (SELECT t, ts FROM xfer WHERE f=? ORDER BY block DESC LIMIT 4000) GROUP BY t
      UNION ALL SELECT f o, COUNT(*) n, 0 outn, MIN(ts) first FROM (SELECT f, ts FROM xfer WHERE t=? ORDER BY block DESC LIMIT 4000) GROUP BY f) GROUP BY o ORDER BY n DESC LIMIT 60`).all(me.id, me.id);
  const cpA = cp.map((r) => ({ ...r, a: addrOf(r.o)?.a })).filter((r) => r.a && r.a !== a);
  const k2 = await kindsQuick(cpA.map((r) => ({ a: r.a, kind: 0 })));
  const linked = cpA.filter((r) => isPersonish(k2, r.a, r.o)).slice(0, 24).map((r) => ({ a: r.a, n: r.n, sent: r.outn, received: r.n - r.outn, first: r.first, star: placeOf(r.o) }));
  // first wallet that sent it Elysium tokens (an on-chain hint of who set it up), and the wallets whose first tokens came from it
  const firstIn = q("SELECT f, ts, tok FROM xfer WHERE t=? ORDER BY block ASC LIMIT 40").all(me.id);
  let fundedBy = null;
  if (firstIn.length) {
    const cand = firstIn.map((r) => ({ ...r, a: addrOf(r.f)?.a })).filter((r) => r.a);
    const k3 = await kindsQuick(cand.map((r) => ({ a: r.a, kind: 0 })));
    const r = cand.find((c) => isPersonish(k3, c.a, c.f));
    if (r) fundedBy = { a: r.a, ts: r.ts, tok: tokRow(r.tok)?.a, star: placeOf(r.f) };
  }
  const outs = q("SELECT t, MIN(block) b FROM (SELECT t, block FROM xfer WHERE f=? ORDER BY block ASC LIMIT 4000) GROUP BY t ORDER BY b ASC LIMIT 300").all(me.id);
  const funded = [];
  for (const o of outs) {
    const first = q("SELECT f FROM xfer WHERE t=? ORDER BY block ASC LIMIT 1").get(o.t);
    if (first?.f === me.id) funded.push(o.t);
    if (funded.length >= 40) break;
  }
  const fA = funded.map((id) => ({ id, a: addrOf(id)?.a })).filter((x) => x.a);
  const k4 = await kindsQuick(fA.map((x) => ({ a: x.a, kind: 0 })));
  const fundedList = fA.filter((x) => isPersonish(k4, x.a, x.id)).map((x) => ({ a: x.a, star: placeOf(x.id) }));
  // launches it created, and launches it bought inside the first ~10 seconds
  const created = q("SELECT a, ts FROM token WHERE creator=? ORDER BY ts DESC LIMIT 60").all(me.id).map((t) => ({ a: t.a, l: t.ts, ...(tokMeta(t.a) ?? {}) }));
  const early = q(`SELECT t.a, t.ts l, MIN(x.block) - t.block d FROM (SELECT tok, block FROM xfer WHERE t=? ORDER BY block DESC LIMIT 4000) x JOIN token t ON t.id=x.tok WHERE x.block <= t.block + 80 GROUP BY x.tok ORDER BY t.ts DESC LIMIT 60`).all(me.id)
    .map((r) => ({ a: r.a, l: r.l, blocks: r.d, ...(tokMeta(r.a) ?? {}) }));
  const tok = (q("SELECT COUNT(*) c FROM (SELECT 1 FROM xfer WHERE f=? LIMIT 50001)").get(me.id).c + q("SELECT COUNT(*) c FROM (SELECT 1 FROM xfer WHERE t=? LIMIT 50001)").get(me.id).c);
  return {
    a, known: true, firstSeen: me.first_ts, firstBlock: me.first_block, lastBlock: me.last_block, transfersTotal: tok,
    star: placeOf(me.id), holdings: holdings.slice(0, 150), holdingsCount: holdings.length,
    transfers, linked, fundedBy, funded: fundedList, created, early, progress: kvGet(db, "progress", null),
  };
}

// ------------------------------------------------------------------ bubble map for a token
// ------------------------------------------------------------------ composite x-ray: who really holds each token inside a basket
async function xray(c) {
  const j = await montra(`/api/composites/${c}`);
  const legs = (j.recipe ?? []).filter((l) => l.role !== "reward");
  const out = [];
  for (const l of legs) {
    const a = l.address.toLowerCase();
    let b = null;
    if (l.launch || l.kind === "launch") { try { b = await bubbleAny(a); } catch {} }
    const cl = (b?.clusters ?? []).slice().sort((x, y) => y.pct - x.pct)[0];
    out.push({
      a, s: l.symbol, kind: l.kind, w: l.weightBps ?? null, rewards: l.rewards ?? "none",
      holders: b?.count ?? null, top10: b?.top10Pct ?? null, creator: b?.creatorPct ?? null, pool: b?.inPoolPct ?? null,
      linked: cl ? { pct: cl.pct, wallets: cl.members.length } : null, indexed: !!b?.indexed,
    });
  }
  return { a: c, at: Date.now(), legs: out };
}

async function bubble(a) {
  const t = q("SELECT id, a, block, ts, creator FROM token WHERE a=?").get(a);
  const T = [Date.now()]; const mark = () => T.push(Date.now());
  const h = await montra(`/api/tokens/${a}/holders?limit=200`); mark();
  const list = (h.holders ?? []).map((x) => ({ a: x.address.toLowerCase(), pct: x.pct, bal: Number(BigInt(x.balance)) / 1e18, creator: !!x.isCreator }));
  const kind = await kindsOf(list.map((x) => ({ a: x.a, kind: 0 }))); mark();
  const rows = list.map((x) => ({ ...x, id: addrId(x.a)?.id ?? null }));
  const byId = new Map(rows.filter((r) => r.id).map((r) => [r.id, r]));
  const idList = [...byId.keys()];
  const links = [];
  const parent = new Map(idList.map((i) => [i, i]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const unite = (x, y) => { const a1 = find(x), b1 = find(y); if (a1 !== b1) parent.set(a1, b1); };
  const isWallet = (r) => r.a !== PM && kind(r.a) !== 2 && kind(r.a) !== 3;
  // Busy addresses (pools, contracts, wallets with thousands of transfers) are left out of the link search: a hub links
  // everyone and proves nothing, and walking its history is what made this slow (12M+ transfers on a small disk).
  const busy = new Set();
  const nOut = q("SELECT COUNT(*) n FROM (SELECT 1 FROM xfer WHERE f=? LIMIT 3001)"), nIn = q("SELECT COUNT(*) n FROM (SELECT 1 FROM xfer WHERE t=? LIMIT 3001)");
  for (const id of idList) { const r = byId.get(id); if (!isWallet(r) || r.a === PM || id === PM_ID || nOut.get(id).n > 3000 || nIn.get(id).n > 3000) busy.add(id); }
  const light = idList.filter((i) => !busy.has(i)); mark();
  const wallets = idList.filter((i) => isWallet(byId.get(i)) && i !== PM_ID);
  if (wallets.length) {
    const inList = wallets.join(",");
    // direct transfers between two holders (any Elysium token)
    const direct = q(`SELECT f, t, COUNT(*) n, SUM(amt) amt, MIN(ts) first, GROUP_CONCAT(DISTINCT tok) toks FROM xfer WHERE f IN (${inList}) AND t IN (${inList}) AND f != t GROUP BY f, t`).all();
    for (const d of direct) {
      const A = byId.get(d.f), B = byId.get(d.t);
      if (!isWallet(A) || !isWallet(B)) continue;
      const toks = String(d.toks).split(",").slice(0, 6).map((x) => tokRow(Number(x))?.a).filter(Boolean).map((x) => F()[x]?.s ?? x.slice(0, 8));
      links.push({ s: A.a, t: B.a, n: d.n, first: d.first, via: null, toks });
      unite(d.f, d.t);
    }
    // one hop through a quiet wallet that is not a holder (sent to or received from 2+ holders, and touches few wallets overall)
    const outs = q("SELECT t o FROM xfer WHERE f=? ORDER BY block DESC LIMIT 3000"), ins = q("SELECT f o FROM xfer WHERE t=? ORDER BY block DESC LIMIT 3000");
    const lightSet = new Set(light), via = new Map();
    for (const h of light) for (const r of [...outs.all(h), ...ins.all(h)]) { if (lightSet.has(r.o) || byId.has(r.o) || r.o === PM_ID) continue; let set = via.get(r.o); if (!set) via.set(r.o, (set = new Set())); set.add(h); }
    const hops = [...via.entries()].filter(([, hs]) => hs.size >= 2).sort((x, y) => y[1].size - x[1].size).slice(0, 120);
    const mids = hops.map(([o, hs]) => ({ o, hs: [...hs], a: addrOf(o)?.a })).filter((r) => r.a);
    mark(); const k2 = await kindsOf(mids.map((r) => ({ a: r.a, kind: 0 }))); mark();
    // a quiet wallet: at most 40 different counterparties; anything with 400+ transfers a side is a hub without counting
    const distinct = q("SELECT COUNT(*) d FROM (SELECT t o FROM xfer WHERE f=? UNION SELECT f o FROM xfer WHERE t=?)");
    const degQ = { get: (o) => (nOut.get(o).n > 400 || nIn.get(o).n > 400 ? { d: 999 } : distinct.get(o, o)) };
    for (const m of mids) {
      if (k2(m.a) === 2 || k2(m.a) === 3) continue;
      if (degQ.get(m.o, m.o).d > 40) continue; // a busy hub (exchange-like) proves nothing
      const hs = m.hs.filter((x) => byId.has(x) && isWallet(byId.get(x)));
      for (let i = 1; i < hs.length; i++) { links.push({ s: byId.get(hs[0]).a, t: byId.get(hs[i]).a, n: 1, via: m.a, toks: [] }); unite(hs[0], hs[i]); }
    }
  }
  mark();
  // clusters of 2+ linked wallets and their combined share
  const groups = new Map();
  for (const id of idList) { if (!isWallet(byId.get(id))) continue; const r = find(id); const g = groups.get(r) ?? []; g.push(byId.get(id).a); groups.set(r, g); }
  const pctOf = new Map(rows.map((r) => [r.a, r.pct]));
  const clusters = [...groups.values()].filter((g) => g.length >= 2).map((g) => ({ members: g, pct: g.reduce((s, x) => s + (pctOf.get(x) ?? 0), 0) })).sort((x, y) => y.pct - x.pct);
  // launch-window buyers and fresh wallets
  const early = new Map(), firstGet = new Map();
  if (t && idList.length) {
    for (const r of q(`SELECT t w, MIN(block) b FROM xfer WHERE tok=? AND t IN (${idList.join(",")}) GROUP BY t`).all(t.id)) firstGet.set(r.w, r.b);
    for (const [w, b] of firstGet) if (b <= t.block + 80) early.set(w, b - t.block);
  }
  const holders = rows.map((r) => {
    const k = kind(r.a);
    const fs = r.id ? q("SELECT first_block FROM addr WHERE id=?").get(r.id)?.first_block : null;
    const fg = r.id ? firstGet.get(r.id) : null;
    return {
      a: r.a, pct: r.pct, bal: r.bal, kind: k === 2 ? "contract" : k === 3 ? "burn" : "wallet", creator: r.creator || (t && r.id === t.creator),
      sniper: r.id != null && early.has(r.id), sniperBlocks: r.id != null ? early.get(r.id) ?? null : null,
      // new to Elysium: its first Elysium transfer came <~1 h before it got this token, inside the token's first day, and it holds 0.3%+
      fresh: fs != null && fg != null && t != null && fg - fs < 27000 && fg - t.block < 660000 && r.pct >= 0.3,
      pool: r.a === PM, star: r.id ? placeOf(r.id) : null,
    };
  });
  mark(); log("bubble", a.slice(0, 8), T.slice(1).map((x, i) => x - T[i]).join("/"), "ms");
  return {
    a, meta: tokMeta(a), launchTs: t?.ts ?? null, center: t ? centerOf(t.id) : null, count: h.count, top10Pct: h.top10Pct, inPoolPct: h.inPoolPct, creatorPct: h.creatorPct,
    holders, links, clusters, indexed: !!t, progress: kvGet(db, "progress", null),
  };
}

// ------------------------------------------------------------------ overlap of two communities
function overlap(a, b) {
  const ta = q("SELECT id FROM token WHERE a=?").get(a), tb = q("SELECT id FROM token WHERE a=?").get(b);
  if (!ta || !tb) return { a, b, error: "not indexed" };
  const count = q("SELECT COUNT(*) c FROM bal WHERE tok=? AND b > 1e-6");
  const na = count.get(ta.id).c, nb = count.get(tb.id).c;
  // walk the smaller community and look each wallet up in the larger one
  const flip = nb < na, small = flip ? tb.id : ta.id, large = flip ? ta.id : tb.id;
  const hit = q("SELECT b FROM bal WHERE tok=? AND w=?");
  const shared = [];
  for (const r of q("SELECT w, b FROM bal WHERE tok=? AND b > 1e-6").all(small)) { const o = hit.get(large, r.w); if (o && o.b > 1e-6) shared.push({ w: r.w, ba: flip ? o.b : r.b, bb: flip ? r.b : o.b }); }
  const skip = new Set(NOT_STARS.split(",").map(Number));
  const top = shared.filter((r) => !skip.has(r.w)).sort((x, y) => y.ba - x.ba).slice(0, 12).map((r) => ({ a: addrOf(r.w)?.a, ba: r.ba, bb: r.bb, star: placeOf(r.w) }));
  return { a, b, ma: tokMeta(a), mb: tokMeta(b), na, nb, both: shared.length, shared: top };
}

// ------------------------------------------------------------------ wallets like mine: shared holdings, rare tokens count more
function similar(a) {
  const me = addrId(a);
  if (!me) return { a, list: [] };
  const mine = q("SELECT tok FROM bal WHERE w=? AND b > 1e-6").all(me.id).map((r) => r.tok);
  if (!mine.length) return { a, list: [] };
  const score = new Map(), shared = new Map();
  const toks = mine.map((tok) => ({ tok, n: q("SELECT COUNT(*) c FROM bal WHERE tok=? AND b > 1e-6").get(tok).c })).sort((x, y) => x.n - y.n).slice(0, 40);
  for (const { tok, n } of toks) {
    if (n > 25000 || n < 2) continue;
    const idf = Math.log(1 + 200000 / n);
    for (const r of q("SELECT w FROM bal WHERE tok=? AND b > 1e-6 LIMIT 25000").all(tok)) {
      if (r.w === me.id) continue;
      score.set(r.w, (score.get(r.w) ?? 0) + idf);
      shared.set(r.w, (shared.get(r.w) ?? 0) + 1);
    }
  }
  const top = [...score.entries()].sort((x, y) => y[1] - x[1]).slice(0, 60);
  const skip = new Set(NOT_STARS.split(",").map(Number));
  const list = top.map(([w, s]) => ({ w, s, a: addrOf(w)?.a, shared: shared.get(w) })).filter((x) => x.a && !skip.has(x.w));
  return { a, mineCount: mine.length, list: list.slice(0, 16).map((x) => {
    const total = q("SELECT COUNT(*) c FROM bal WHERE w=? AND b > 1e-6").get(x.w).c;
    return { a: x.a, shared: x.shared, theirs: total, score: Math.round(x.s * 10) / 10, star: placeOf(x.w) };
  }) };
}

// ------------------------------------------------------------------ live: buys, sells and sends for the shooting stars
function live(after) {
  // the same exact trades as the whale radar (USD at trade time), newest first, each placed in the sky
  const rows = [];
  for (const [id, r] of radar) if (id > after) rows.push([id, r]);
  rows.sort((x, y) => y[0] - x[0]);
  return rows.slice(0, 120).reverse().map(([id, r]) => {
    const me = addrId(r.a), tk = q("SELECT id FROM token WHERE a=?").get(r.tok);
    const place = me ? placeOf(me.id) : null;
    return { id, ts: r.ts, kind: r.kind, tok: r.tok, s: r.s, i: r.i, amt: r.amt, usd: r.usd, tx: r.tx,
      f: r.kind === "sell" ? r.a : r.tok, t: r.kind === "buy" ? r.a : r.tok, fs: r.kind === "sell" ? place : null, ts2: r.kind === "buy" ? place : null, tc: tk ? centerOf(tk.id) : null };
  });
}

// ------------------------------------------------------------------ whale radar: Montra's own trade history (exact USD at trade time,
// a full 24 h from the first minute, no gaps even if the indexer pauses). Top ~200 tokens by 24 h volume, new trades every 60 s.
const BOTS = new Set(["0xd679c6d3946887a88a43787a9a957b96dc1598e6", "0x458657cde163dc8f6a633a6efd443a2aa4714b51"]); // Montra's filler and buyback bots
const radar = new Map(); // trade id -> trade
let radarToks = [], radarReady = false;
async function radarTokens() {
  const out = [];
  for (let p = 1; p <= 2; p++) { try { const r = await montra(`/api/tokens?sort=volume&limit=100&page=${p}`, 2); out.push(...(r.tokens ?? [])); } catch {} }
  if (out.length) radarToks = out.filter((t) => (t.volume24hUsd ?? 0) > 50);
}
async function radarPull(full) {
  const since = Date.now() - 864e5;
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < radarToks.length) {
      const t = radarToks[i++];
      const dec = t.quote?.decimals ?? 18, qusd = t.quote?.usd ?? 0;
      let before = "";
      for (let page = 0; page < (full ? 20 : 2); page++) {
        let r; try { r = await montra(`/api/tokens/${t.address}/trades?limit=100${before ? `&before=${before}` : ""}`, 2); } catch { break; }
        const tr = r.trades ?? [];
        if (!tr.length) break;
        let stop = false;
        for (const x of tr) {
          if (x.t < since) { stop = true; break; }
          if (radar.has(x.id)) { if (!full) stop = true; continue; }
          const a = (x.sender ?? "").toLowerCase();
          if (!a || BOTS.has(a)) continue;
          let usd = 0, amt = 0; try { usd = (Number(BigInt(x.quoteAmount)) / 10 ** dec) * qusd; amt = Number(BigInt(x.tokenAmount)) / 1e18; } catch {}
          radar.set(x.id, { ts: x.t, kind: x.isBuy ? "buy" : "sell", a, tok: t.address.toLowerCase(), s: t.symbol, i: t.imageUrl, usd, amt, tx: x.txHash });
        }
        if (stop) break;
        before = tr[tr.length - 1].id;
      }
    }
  }));
  for (const [k, v] of radar) if (v.ts < since) radar.delete(k);
  radarReady = true;
}
// the radar is saved every minute and loaded at start, so a restart never leaves the whale radar empty while it refills
const RADAR_FILE = `${DIR}/cache/radar.json`;
try {
  const saved = JSON.parse(readFileSync(RADAR_FILE, "utf8")), since = Date.now() - 864e5;
  for (const [k, v] of saved.trades ?? []) if (v.ts >= since) radar.set(k, v);
  if (radar.size) radarReady = true;
} catch {}
const saveRadar = () => { try { mkdirSync(`${DIR}/cache`, { recursive: true }); writeFileSync(RADAR_FILE, JSON.stringify({ at: Date.now(), trades: [...radar] })); } catch {} };
if (!WORKER) (async () => { await radarTokens(); await radarPull(!radarReady); saveRadar(); log("whale radar:", radar.size, "trades in 24 h"); })();
if (!WORKER) setInterval(() => radarPull(false).then(saveRadar).catch(() => {}), 60e3);
if (!WORKER) setInterval(() => radarTokens().catch(() => {}), 10 * 60e3);

function whales() {
  const list = [...radar.values()].sort((x, y) => y.usd - x.usd).slice(0, 25);
  return list.map((w) => { const me = addrId(w.a); return { ...w, star: me ? placeOf(me.id) : null }; });
}

// ------------------------------------------------------------------ Montra-wide: buybacks and graduations (polled, cached)
let world = { at: 0 };
async function refreshWorld() {
  try {
    const [bb, grads, stats] = await Promise.all([montra("/api/buyback"), montra("/api/tokens?sort=graduated&limit=24"), montra("/api/stats")]);
    const big = (s) => { try { return BigInt(s ?? "0"); } catch { return 0n; } };
    const burned = big(bb.totals?.bought) + big(bb.treasury?.burned);
    world = {
      at: Date.now(),
      buyback: { burned: Number(burned / 10n ** 15n) / 1e3, montraUsd: bb.token?.priceUsd ?? null, status: bb.status },
      graduations: (grads.tokens ?? []).map((t) => ({ a: t.address, s: t.symbol, n: t.name, i: t.imageUrl, at: t.graduation?.graduatedAt, m: t.marketCapUsd })),
      stats: { holders: stats.holders, tokens: stats.tokensLaunched, swaps: stats.swaps, volumeUsd: stats.volumeUsd, launched24h: stats.launched24h },
    };
  } catch (e) { log("world:", e.message); }
}
if (!WORKER) { refreshWorld(); setInterval(refreshWorld, 120e3); }

// ------------------------------------------------------------------ http
const hits = new Map();
function limited(ip, cost) {
  const now = Date.now(); const b = hits.get(ip) ?? { t: now, n: 0 };
  b.n = Math.max(0, b.n - ((now - b.t) / 1000) * 2); b.t = now; b.n += cost; hits.set(ip, b);
  if (hits.size > 50000) hits.clear();
  return b.n > 240;
}
function send(res, code, body, maxAge = 0) {
  res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-store" });
  res.end(JSON.stringify(body));
}
const server = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const p = u.pathname.replace(/^\/api/, "");
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ?? req.socket.remoteAddress;
  try {
    if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }).end(); return; }
    let m;
    if (p === "/health") return send(res, 200, { ok: true, ver: snap.ver, progress: kvGet(db, "progress", null), backfilled: kvGet(db, "backfilled", false), tail: kvGet(db, "tail", null) });
    if (p === "/live") { const after = Number(u.searchParams.get("after") ?? 0) || 0; return send(res, 200, await cached("l" + after, 3000, async () => ({ events: live(after) }))); }
    if (p === "/world") return send(res, 200, world, 30);
    if (p === "/composites") return send(res, 200, comps, 10);
    if (p === "/search") {
      const s = (u.searchParams.get("q") ?? "").trim().toLowerCase().replace(/^\$/, "");
      if (s.length < 1) return send(res, 200, { tokens: [] });
      const list = Object.entries(F()).filter(([, t]) => t.s?.toLowerCase().startsWith(s) || t.n?.toLowerCase().includes(s))
        .sort((x, y) => (x[1].s?.toLowerCase() === s ? -1 : 0) - (y[1].s?.toLowerCase() === s ? -1 : 0) || y[1].m - x[1].m).slice(0, 8)
        .map(([a, t]) => ({ a, s: t.s, n: t.n, i: t.i, m: t.m, h: t.h, p: t.p, g: t.g, l: t.l }));
      return send(res, 200, { tokens: list }, 60);
    }
    if (p === "/whales") return send(res, 200, await cached("whales", 20e3, async () => ({ list: whales(), ready: radarReady, trades24h: radar.size, source: "montra trades, USD at trade time" })), 20);
    if ((m = p.match(/^\/star\/(\d{12})\/(\d+)$/))) {
      const o = orderFor(m[1]); const i = Number(m[2]);
      if (!o || i >= o.length) return send(res, 404, { error: "unknown star" });
      return send(res, 200, { a: addrOf(o[i])?.a ?? null }, 3600);
    }
    const local = !req.headers["x-forwarded-for"] && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? "");
    if (!local && limited(ip, p.startsWith("/wallet") || p.startsWith("/bubble") || p.startsWith("/xray") || p.startsWith("/similar") || p.startsWith("/overlap") ? 3 : 1)) return send(res, 429, { error: "slow down a little" });
    if ((m = p.match(/^\/wallet\/(0x[0-9a-fA-F]{40})$/))) { const a = m[1].toLowerCase(); return send(res, 200, await cached("w" + a, 60e3, () => wallet(a)), 30); }
    if ((m = p.match(/^\/bubble\/(0x[0-9a-fA-F]{40})$/))) { const a = m[1].toLowerCase(); return send(res, 200, await bubbleFast(a), 30); }
    if ((m = p.match(/^\/similar\/(0x[0-9a-fA-F]{40})$/))) { const a = m[1].toLowerCase(); return send(res, 200, await cached("s" + a, 600e3, async () => similar(a)), 300); }
    if ((m = p.match(/^\/xray\/(0x[0-9a-fA-F]{40})$/))) { const a = m[1].toLowerCase(); return send(res, 200, await cached("x" + a, 600e3, () => xray(a)), 300); }
    if (p === "/overlap") {
      const a = (u.searchParams.get("a") ?? "").toLowerCase(), b = (u.searchParams.get("b") ?? "").toLowerCase();
      if (!isAddr(a) || !isAddr(b)) return send(res, 400, { error: "two token addresses" });
      return send(res, 200, await swr("o" + a + b, 900e3, 24 * 3600e3, () => job("overlap", a, b)), 300);
    }
    send(res, 404, { error: "not found" });
  } catch (e) { log("err", p, e.message); if (!res.headersSent) send(res, 500, { error: "something went wrong" }); }
});
if (!WORKER) server.listen(PORT, "127.0.0.1", () => log("montrasky api on", PORT));

// ------------------------------------------------------------------ bubble maps: built ahead of time, kept on disk, served at once
// Building one reads 200 holders' histories from a 2 GB index (5-15 s cold), so every constellation and the busiest tokens are
// built in the background and stored under cache/bubble. A click reads the stored map (milliseconds). A token not built yet
// answers within 1.8 s: the full map if it is ready by then, else the holders alone (partial: true), while the build finishes.
const BDIR = `${DIR}/cache/bubble`; mkdirSync(BDIR, { recursive: true });
const bFile = (a) => `${BDIR}/${a}.json`;
const bAge = (a) => { try { return Date.now() - statSync(bFile(a)).mtimeMs; } catch { return Infinity; } };
const building = new Map();
/** Ask the worker for a heavy read. If the worker dies, its open jobs fail and it is started again. */
let child = null, jobN = 0; const jobs = new Map();
function startWorker() {
  child = fork(process.argv[1].endsWith("api.mjs") ? process.argv[1] : `${DIR}/api.mjs`, [], { env: { ...process.env, SKY_WORKER: "1" }, execArgv: [...process.execArgv.filter((x) => !/max-old/.test(x)), "--max-old-space-size=300"] });
  child.on("message", (m) => { const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id); m.err ? j.rej(new Error(m.err)) : j.res(m.v); });
  child.on("exit", (code) => { log("worker exit", code); child = null; for (const j of jobs.values()) j.rej(new Error("worker restarted")); jobs.clear(); setTimeout(startWorker, 2000); });
}
function job(kind, ...args) {
  return new Promise((res, rej) => { if (!child?.connected) return rej(new Error("worker starting")); const id = ++jobN; jobs.set(id, { res, rej }); child.send({ id, kind, args }); });
}
function buildBubble(a) {
  if (building.has(a)) return building.get(a);
  const p = job("bubble", a).then((v) => { cache.set("b" + a, { at: Date.now(), v }); return v; }).finally(() => building.delete(a));
  building.set(a, p); return p;
}
/** The full map, however old, else wait for the build. */
async function bubbleAny(a) {
  const mem = cache.get("b" + a); if (mem) return mem.v;
  try { return JSON.parse(readFileSync(bFile(a), "utf8")); } catch { return buildBubble(a); }
}
async function quickBubble(a) {
  const h = await montra(`/api/tokens/${a}/holders?limit=200`);
  const t = q("SELECT id, ts FROM token WHERE a=?").get(a);
  return {
    a, meta: tokMeta(a), launchTs: t?.ts ?? null, center: t ? centerOf(t.id) : null, count: h.count, top10Pct: h.top10Pct, inPoolPct: h.inPoolPct, creatorPct: h.creatorPct,
    holders: (h.holders ?? []).map((x) => { const w = x.address.toLowerCase(); return { a: w, pct: x.pct, bal: Number(BigInt(x.balance)) / 1e18, kind: w === PM ? "contract" : "wallet", creator: !!x.isCreator, sniper: false, sniperBlocks: null, fresh: false, pool: w === PM, star: null }; }),
    links: [], clusters: [], indexed: !!t, partial: true, progress: kvGet(db, "progress", null),
  };
}
async function bubbleFast(a) {
  const mem = cache.get("b" + a);
  const age = mem ? Date.now() - mem.at : bAge(a);
  if (age > 30 * 60e3) buildBubble(a).catch(() => {}); // stale or missing: rebuild in the background
  if (mem) return mem.v;
  if (age !== Infinity) { try { const v = JSON.parse(readFileSync(bFile(a), "utf8")); cache.set("b" + a, { at: Date.now() - age, v }); return v; } catch {} }
  const full = buildBubble(a).catch(() => null);
  const r = await Promise.race([full, new Promise((res) => setTimeout(() => res(null), 1800))]);
  return r ?? (await quickBubble(a));
}
async function warmBubbles() {
  const list = new Set();
  try { const j = await montra("/api/tokens?sort=volume&limit=60"); for (const t of j.tokens ?? []) list.add(String(t.address).toLowerCase()); } catch {}
  for (const c of snap.meta?.constellations ?? []) list.add(c.a);
  for (const a of list) {
    if (!/^0x[0-9a-f]{40}$/.test(a) || bAge(a) < 30 * 60e3) continue;
    try { writeFileSync(bFile(a), JSON.stringify(await bubble(a))); } catch (e) { log("warm", a.slice(0, 8), e.message); }
    await new Promise((r) => setTimeout(r, 400));
  }
}
if (WORKER) {
  // jobs asked for by a visitor go first: the warm loop yields between tokens
  process.on("message", async (m) => {
    try {
      const v = m.kind === "bubble" ? await bubble(m.args[0]) : m.kind === "overlap" ? overlap(m.args[0], m.args[1]) : null;
      if (m.kind === "bubble") try { writeFileSync(bFile(m.args[0]), JSON.stringify(v)); } catch {}
      process.send({ id: m.id, v });
    } catch (e) { process.send({ id: m.id, err: e.message }); }
  });
  process.on("disconnect", () => process.exit(0));
  (async () => { await new Promise((r) => setTimeout(r, 15e3)); for (;;) { try { await warmBubbles(); } catch (e) { log("warm", e.message); } await new Promise((r) => setTimeout(r, 60e3)); } })();
} else startWorker();

// ------------------------------------------------------------------ composites: the list, the live tape and the arbitrages others took
// Montra's own public API, read here once for everyone (its list takes ~3 s) and kept warm. An arbitrage is one transaction that
// buys shares in the pool and redeems them, or mints shares and sells them in the pool. Only what the
// chain shows is given (shares, HYPE, wallet): the value series is hourly, too coarse to say what each one earned.
const COMP_FILE = `${DIR}/cache/composites.json`;
let comps = { at: 0, cards: [], events: [], arbs: [], stats: null };
const compEvents = new Map();
if (!WORKER) try { const o = JSON.parse(readFileSync(COMP_FILE, "utf8")); for (const e of o.events ?? []) compEvents.set(e.id, e); comps = o.comps ?? comps; } catch {}
const E18 = (x) => (x == null ? null : Number(x) / 1e18);
async function compCards() {
  const cards = []; let cur = null;
  for (let k = 0; k < 5; k++) { const j = await montra(`/api/composites?show=priced&limit=100${cur ? `&cursor=${cur}` : ""}`); cards.push(...(j.composites ?? [])); cur = j.next; if (!cur) break; }
  if (cards.length) comps = { ...comps, at: Date.now(), cards: cards.map((c) => ({ address: c.address, symbol: c.symbol, name: c.name, byMontra: c.byMontra, house: c.house, holders: c.holders, supply: c.supply, createdAt: c.createdAt, value: c.value && { usd: c.value.usd, hype: c.value.hype, change24hPct: c.value.change24hPct }, heldUsd: c.heldUsd, inKindOnly: c.inKindOnly, stranded: c.stranded ?? [], legs: (c.legs ?? []).map((l) => ({ address: l.address, symbol: l.symbol, weightBps: l.weightBps, imageUrl: l.imageUrl })), pool: c.pool && { premiumBps: c.pool.premiumBps, depthHype: c.pool.depthHype, price: c.pool.price, volume24hHype: c.pool.volume24hHype } })) };
}
async function compTape(full) {
  let cur = null;
  for (let k = 0; k < (full ? 25 : 3); k++) {
    const j = await montra(`/api/composites/activity?limit=100${cur ? `&cursor=${cur}` : ""}`);
    let known = 0;
    for (const e of j.activity ?? []) { if (compEvents.has(e.id)) { known++; continue; } compEvents.set(e.id, { id: e.id, c: e.composite, s: e.symbol, k: e.kind, sh: E18(e.shares), h: E18(e.hype), tx: e.txHash, t: e.t, a: e.account }); }
    cur = j.next; if (!cur || (known && !full)) break;
  }
  const all = [...compEvents.values()].sort((x, y) => y.t - x.t).slice(0, 3000);
  if (compEvents.size > 4000) { compEvents.clear(); for (const e of all) compEvents.set(e.id, e); }
  const byTx = new Map(); for (const e of all) { const l = byTx.get(e.tx + e.c) ?? []; l.push(e); byTx.set(e.tx + e.c, l); }
  const arbs = [];
  for (const l of byTx.values()) {
    const pb = l.find((e) => e.k === "pool_buy"), rd = l.find((e) => e.k === "redeem" || e.k === "sell"), mt = l.find((e) => e.k === "mint" || e.k === "buy"), ps = l.find((e) => e.k === "pool_sell");
    const dir = pb && rd ? "poolToRedeem" : mt && ps ? "mintToPool" : null; if (!dir) continue;
    const trade = dir === "poolToRedeem" ? pb : ps;
    arbs.push({ c: trade.c, s: trade.s, dir, shares: trade.sh, hype: trade.h, tx: trade.tx, t: trade.t, a: (rd ?? mt).a });
  }
  const day = Date.now() - 864e5, wk = Date.now() - 7 * 864e5;
  const sum = (from) => { const x = arbs.filter((a) => a.t > from); return { n: x.length, hype: x.reduce((s, a) => s + (a.hype ?? 0), 0)}; };
  comps = { ...comps, events: all.slice(0, 60), arbs: arbs.slice(0, 40), stats: { day: sum(day), week: sum(wk), since: all.at(-1)?.t ?? null } };
  try { writeFileSync(COMP_FILE, JSON.stringify({ comps, events: all })); } catch {}
}
if (!WORKER) {
  const tick = (fn, ms) => { const go = () => fn().catch((e) => log("composites", e.message)).finally(() => setTimeout(go, ms)); go(); };
  tick(compCards, 30e3); let first = compEvents.size < 300; tick(() => compTape(first).then(() => { first = false; }), 15e3);
}
