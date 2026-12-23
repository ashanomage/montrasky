// Runs the Sky API on this machine against a small made-up index, and checks the parts that changed on 2026-12-23:
// heavy reads happen in the worker, links survive for busy wallets, hubs prove nothing, overlap counts, composite feeds.
//   node server/test/api-local.mjs           checks, then exits
//   node server/test/api-local.mjs --keep    checks, then stays up on 127.0.0.1:8794 for the local preview's composite feeds
import { mkdtempSync, mkdirSync } from "node:fs"; import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "sky-api-")); mkdirSync(join(dir, "www", "data"), { recursive: true });
process.env.SKY_DIR = dir; process.env.SKY_WWW = join(dir, "www");
const { open } = await import("../lib.mjs");
const TOK = "0x547a2a9c5af6e4372ead794e80eaf3f42dbbaaac", TOK2 = "0x063f7cc5339f92a5fd7baf3d22233044fda1f327";
const hs = (await fetch(`https://api.montramarkets.xyz/api/tokens/${TOK}/holders?limit=200`).then((r) => r.json())).holders.map((x) => x.address.toLowerCase());
const PM = "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1", W = hs.filter((x) => x !== PM);
const db = open(join(dir, "sky.db"));
const ids = new Map(); const addA = db.prepare("INSERT INTO addr(id,a,first_block,first_ts,last_block) VALUES(?,?,1,1,1)");
const id = (a) => { if (!ids.has(a)) { ids.set(a, ids.size + 1); addA.run(ids.size, a); } return ids.get(a); };
const fake = (n) => "0x" + n.toString(16).padStart(40, "f");
db.exec("BEGIN");
for (const a of [PM, "0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead", ...hs]) id(a);
db.prepare("INSERT INTO token VALUES(1,?,?,?,1,1,?)").run(TOK, "0xp1", id(W[0]), "0x"); db.prepare("INSERT INTO token VALUES(2,?,?,?,1,1,?)").run(TOK2, "0xp2", id(W[0]), "0x");
const x = db.prepare("INSERT INTO xfer VALUES(1,?,?,1,?,1,NULL)"); let bl = 1; const send = (f, t) => x.run(id(f), id(t), bl++);
send(W[20], W[21]);                                                   // a direct link
for (let i = 0; i < 5000; i++) send(W[30], fake(1000 + (i % 900)));   // W30 is a very active wallet ...
send(W[30], W[31]);                                                   // ... and its direct link must still count
send(W[40], fake(1)); send(fake(1), W[41]);                           // one hop through a quiet wallet
for (let i = 0; i < 100; i++) send(fake(2), fake(5000 + i));          // a hub ...
send(W[50], fake(2)); send(fake(2), W[51]);                           // ... links nobody
const b = db.prepare("INSERT OR IGNORE INTO bal VALUES(?,?,?)");
W.slice(0, 50).forEach((a, i) => b.run(1, id(a), 100 - i)); W.slice(30, 130).forEach((a, i) => b.run(2, id(a), 100 - i));
db.exec("COMMIT"); db.close();
const p = spawn(process.execPath, ["--no-warnings", join(here, "..", "api.mjs")], { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
const B = "http://127.0.0.1:8794", get = (u) => fetch(B + u).then((r) => r.json()), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? "  ok  " : "  FAIL", m); };
for (let i = 0; i < 40; i++) { try { await get("/health"); break; } catch { await wait(250); } }
await wait(1500);
let t = Date.now(); const first = await get(`/bubble/${TOK}`); const t1 = Date.now() - t;
ok(t1 < 3500, `first bubble answer in ${t1} ms${first.partial ? " (holders first)" : ""}`);
let r = first; for (let i = 0; i < 20 && r.partial; i++) { await wait(1000); r = await get(`/bubble/${TOK}`); }
const has = (a, c) => r.links.some((l) => [l.s, l.t].sort().join() === [a, c].sort().join());
ok(!r.partial, "the full map arrives"); ok(has(W[20], W[21]), "direct link"); ok(has(W[30], W[31]), "direct link of a very active wallet");
ok(has(W[40], W[41]), "one hop through a quiet wallet"); ok(!has(W[50], W[51]), "no link through a hub");
const o = await get(`/overlap?a=${TOK}&b=${TOK2}`); ok(o.na === 50 && o.nb === 100 && o.both === 20, `overlap ${o.na}/${o.nb}/${o.both}`);
ok(o.shared[0]?.a === W[30] && o.shared[0].ba === 70, "overlap is ordered by the first token");
let c; for (let i = 0; i < 40; i++) { c = await get("/composites"); if (c.cards?.length && c.arbs?.length) break; await wait(1000); }
ok(c.cards.length > 10, `${c.cards.length} composites`); ok(c.arbs.length > 0, `${c.arbs.length} arbitrages listed, 24 h: ${JSON.stringify(c.stats?.day)}, 7 d: ${JSON.stringify(c.stats?.week)}`);
for (const a of c.arbs.slice(0, 6)) console.log("       ", new Date(a.t).toISOString().slice(0, 16), a.s, a.dir, a.shares?.toFixed(3), "sh", a.hype?.toFixed(4), "HYPE");
console.log(`${pass} passed, ${fail} failed`); if (fail) console.log(out.slice(-1500));
if (process.argv.includes("--keep")) console.log("staying up on", B); else { p.kill(); process.exit(fail ? 1 : 0); }
