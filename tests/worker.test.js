import {checkout,settleCheckouts} from "../src/worker/checkout";
// @vitest-environment node
import { createECDH, createDecipheriv, hkdfSync, randomBytes, generateKeyPairSync, verify } from "node:crypto";
import { cacheUrl } from "../src/worker/public-cache";
import { settlePick } from "../src/worker/rewards";
import { news, quote } from "../src/worker/market";
import { deliverNotifications } from "../src/worker/push";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { Miniflare, Response as WorkerResponse } from "miniflare";
import { build } from "esbuild";
import { patternEvent, settlementInterval } from "../src/core/quest";
import { settings } from "../src/config/constants";
import { maxBuyQuantity, orderCents, unitsPerCoin } from "../src/core/orders";
import { describeForecast, forecast, valid } from "../src/worker/reasoning";

const vapid = generateKeyPairSync("ec", {namedCurve:"prime256v1"});
const pushKey = JSON.stringify(vapid.privateKey.export({format:"jwk"}));
const delivered = [];
let mf, db, cookie, code;
const origin = "https://dashboard.test";
const call = (path, body, identity = cookie, ip = "local") =>
  mf.dispatchFetch(origin + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      "CF-Connecting-IP": ip,
      "Content-Type": "application/json",
      Cookie: identity || "",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
beforeAll(async () => {
  const bundle = await build({
    entryPoints: ["src/worker/index.js"],
    bundle: true,
    format: "esm",
    external: ["node:*"],
    write: false,
  });
  mf = new Miniflare({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: "2025-10-01",
    compatibilityFlags: ["nodejs_compat"],
    bindings:{CHAT_PUSH_JWK:pushKey},
    kvNamespaces: ["RATE_LIMIT_KV"],
    d1Databases: ["DB"],
    outboundService: async (req) => {
      const u = new URL(req.url);
      if (["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com"].includes(u.hostname)) {
        delivered.push({
          url: req.url, topic: req.headers.get("Topic"),
          encoding: req.headers.get("Content-Encoding"),
          authorization: req.headers.get("Authorization"),
          body: Buffer.from(await req.arrayBuffer()),
        });
        return new Response(null, { status: u.pathname.endsWith("/expired") ? 410 : 201 });
      }
      if(u.hostname === "www.coindesk.com") return new Response("<rss><channel><item><title>Bitcoin market update</title><link>https://www.coindesk.com/example</link><pubDate>"+new Date(Date.now()-7200000).toUTCString()+"</pubDate></item></channel></rss>");
      if (u.pathname.endsWith("/stats"))
        return Response.json({ last: "100", open: "80" });
      const step = Number(u.searchParams.get("interval")) * 60,
        end = Math.floor(Date.now() / 1000 / step) * step;
      const rows = Array.from({ length: 300 }, (_, i) => [
        end - (300 - i) * step,
        101,
        102,
        100,
        101,
      ]);
      return Response.json({ result: { PAIR: rows } });
    },
  });
  db = await mf.getD1Database("DB");
  for (const file of (await readdir("migrations")).filter(f => f.endsWith(".sql")).sort()) {
    const sql = await readFile("migrations/" + file, "utf8");
    const statements = sql.trim().match(/CREATE TRIGGER[\s\S]+?\nEND;|(?:CREATE|ALTER|INSERT) [\s\S]+?;/g);
    await db.batch(statements.map(stmt => db.prepare(stmt)));
  }
}, 30000);
afterAll(async () => await mf?.dispose());
it("shares one snapshot and serves legacy public routes", async () => {
  const s = await (await call("/api/market")).json();
  expect(s.articles[0]).toMatchObject({ source: "CoinDesk", tone: "neutral" });
  expect(s.plan).toMatchObject({ action: "WAIT", reason: "incomplete" });
  expect(s.plan.closedAt).toBeLessThanOrEqual(s.asOf);
  expect(s.plan.nextClose).toBeGreaterThan(s.asOf);
  expect(s.candles.some(c=>Number.isFinite(c.sentiment))).toBe(true);
  expect(s.candles.at(-1).sma20).toBe(s.ta.sma20);
  expect(s.candles.at(-1).rsi).toBe(s.ta.rsi);
  expect(s.ta.rsi).toBe(50);
  expect(s.ta.sma50).toBe(101);
  for (const path of ["/api/ta", "/api/ai/predict"])
    expect((await (await call(path)).json()).ta).toEqual(s.ta);
  for (const path of [
    "/coins",
    "/price",
    "/ohlc",
    "/history",
    "/news",
    "/api/sentiment-summary",
  ])
    expect((await call(path)).status).toBe(200);
  for (const path of [
    "/ai-analysis",
    "/ai-analysis-enhanced",
    "/ai-explain",
    "/sentiment",
  ])
    expect((await call(path, { headlines: ["Bitcoin gains"] })).status).toBe(
      200,
    );
  expect((await call("/api/market?coin=unknown")).status).toBe(400);
  expect((await call("/api/missing")).status).toBe(404);
  expect((await call("/admin/purge-legacy-cache", {})).status).toBe(403);
});
it("binds guest sessions to the issuing origin and deduplicates daily rewards", async () => {
  const res = await call("/api/guest/start", {});
  expect(res.status).toBe(200);
  const header = res.headers.get("set-cookie");
  expect(header).toContain("Secure; HttpOnly; SameSite=Lax");
  cookie = header.split(";")[0];
  code = (await res.json()).recovery;
  for (let i = 0; i < 2; i++) await call("/api/points/checkin", {});
  const state = await (await call("/api/guest/me")).json();
  expect(state.cash).toBe(settings.startingCash);
  expect(state.points).toBe(settings.points.checkin);
  expect(state.streak).toBe(1);
  expect(
    (
      await mf.dispatchFetch(origin + "/api/guest/start", {
        method: "POST",
        headers: { Origin: "https://unrelated.test" },
      })
    ).status,
  ).toBe(403);
});
it("fits a fractional buy within the cash balance at the quoted execution price", async () => {
  const session = await call("/api/guest/start", {}, "");
  const identity = session.headers.get("set-cookie").split(";")[0];
  const { price } = await (await call("/price?coin=ethereum")).json();
  const max = maxBuyQuantity(settings.startingCash, price);
  const order = { coin: "ethereum", key: crypto.randomUUID(), side: "buy", quantity: max + 1 / unitsPerCoin };
  const tooLarge = await call("/api/portfolio/trade", order, identity);
  expect(tooLarge.status).toBe(409);
  expect((await tooLarge.json()).error).toContain("available cash");
  order.quantity = max;
  expect((await call("/api/portfolio/trade", order, identity)).status).toBe(200);
  const wallet = await (await call("/api/portfolio", undefined, identity)).json();
  expect(wallet.cash).toBeCloseTo(settings.startingCash - orderCents("buy", max, price) / 100, 8);
  expect(wallet.holdings[0].quantity).toBe(max);
});
it("books idempotent orders, enforces available balances, and settles average cost", async () => {
  const trade = {
    coin: "bitcoin",
    side: "buy",
    quantity: 2,
    key: crypto.randomUUID(),
  };
  for (let i = 0; i < 2; i++)
    expect((await call("/api/portfolio/trade", trade)).status).toBe(200);
  expect(
    (
      await call("/api/portfolio/trade", {
        ...trade,
        quantity: 10000,
        key: crypto.randomUUID(),
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await call("/api/portfolio/trade", {
        ...trade,
        side: "sell",
        quantity: 3,
        key: crypto.randomUUID(),
      })
    ).status,
  ).toBe(409);
  const cache = (await mf.getCaches()).default;
  await cache.put(
    cacheUrl("quote:2:bitcoin"),
    WorkerResponse.json({ price: 120, timestampMs: Date.now() }, {
      headers: { "Cache-Control": "public, max-age=60" },
    }),
  );
  expect(
    (
      await call("/api/portfolio/trade", {
        ...trade,
        side: "sell",
        quantity: 1,
        key: crypto.randomUUID(),
      })
    ).status,
  ).toBe(200);
  const state = await (await call("/api/portfolio")).json();
  expect(state.equity).toBeCloseTo(10039.68);
  expect(state.cash).toBeCloseTo(9919.68);
  expect(state.realized).toBeCloseTo(19.78);
  expect(state.unrealized).toBeCloseTo(19.90);
  expect(state.history).toHaveLength(2);
  await call("/api/points/checkin", {});
});
it("confirms patterns once, resolves due predictions and evaluates price and RSI alerts", async () => {
  const snap = await (await call("/api/ta")).json();
  const pattern = { pattern: "Doji", time: snap.candles.at(-1).time };
  for (const awarded of [settings.points.pattern, 0]) {
    expect(await (await call("/api/points/pattern", pattern)).json()).toEqual({saved:true, awarded});
  }
  expect((await call("/api/points/pattern", { ...pattern, time: 0 })).status).toBe(409);
  const saved = await (await call("/api/points/predict", { direction: "DOWN", hours: 1 })).json();
  expect(saved.price).toBe(snap.price.price);
  expect(saved.due % settlementInterval).toBe(0);
  expect(saved.due).toBeGreaterThan(snap.asOf);
  expect(
    (await call("/api/points/predict", { direction: "UP", hours: 1 })).status,
  ).toBe(409);
  for (const [metric, target] of [
    ["price", 121],
    ["rsi", 51],
  ])
    expect(
      (await call("/api/alerts/create", { metric, target, op: "<" })).status,
    ).toBe(200);
  await db
    .prepare("UPDATE predictions SET due=?")
    .bind(Math.floor(Date.now() / 900000) * 900000)
    .run();
  const worker = await mf.getWorker();
  await worker.scheduled({ scheduledTime: Date.now() });
  const state = await (await call("/api/points")).json();
  expect(state.predictions[0]).toMatchObject({result:"DOWN", awarded:settings.points.correct});
  expect(state.patternClaims).toEqual([patternEvent(snap.coin, snap.frame, pattern.time, pattern.pattern)]);
  expect(state.alerts.every((a) => a.triggered)).toBe(true);
  expect(state.points).toBe(
    Object.values(settings.points).reduce((a, b) => a + b, 0) -
      settings.points.beatAI,
  );
  await call("/api/alerts/delete", { id: state.alerts[0].id });
  expect((await (await call("/api/alerts")).json()).alerts).toHaveLength(1);
});
const sessionCookie = (res) => res.headers.get("set-cookie")?.split(";")[0];
it("keeps a traded portfolio across enrollment, login and one-time recovery", async () => {
  const auth = (action, data, session = "", ip = "enrollment") =>
    call("/api/guest/" + action, data, session, ip);
  const start = await auth("start", {});
  const first = sessionCookie(start);
  const oldCode = (await start.json()).recovery;
  await call("/api/portfolio/trade", {side:"buy", coin:"bitcoin", quantity:1, key:crypto.randomUUID()}, first);
  const credentials = {username:"Chart_Reader",password:"a unique test passphrase"};
  const saved = await auth("save", credentials, first);
  expect(saved.status).toBe(200);
  const code = (await saved.json()).recovery;
  expect((await auth("restore",{code:oldCode})).status).toBe(403);
  expect((await call("/api/chat",undefined,first)).status).toBe(401);
  const login = await auth("login",credentials);
  expect(login.status).toBe(200);
  const snapshot = await (await call("/api/portfolio",undefined,sessionCookie(login))).json();
  expect(snapshot.username).toBe("chart_reader");
  expect(snapshot.history).toHaveLength(1);
  const second = await auth("login", credentials, "", "second-device");
  expect(second.status).toBe(200);
  expect((await call("/api/chat",undefined,sessionCookie(login))).status).toBe(200);
  expect((await auth("logout",{},sessionCookie(second))).status).toBe(200);
  expect((await call("/api/chat",undefined,sessionCookie(second))).status).toBe(401);
  expect((await call("/api/chat",undefined,sessionCookie(login))).status).toBe(200);
  const reset = await auth("restore",{code,password:"another unique passphrase"});
  expect(reset.status).toBe(200);
  expect((await reset.json()).recovery).not.toBe(code);
  expect((await auth("restore",{code,password:"another unique passphrase"})).status).toBe(403);
  expect((await call("/api/chat",undefined,sessionCookie(login))).status).toBe(401);
  expect((await auth("login",credentials,"","returning")).status).toBe(401);
  expect((await auth("logout",{},sessionCookie(reset))).status).toBe(200);
  expect((await call("/api/chat",undefined,sessionCookie(reset))).status).toBe(401);
});
it("bounds repeated sign-in attempts across IPs for a single username", async () => {
  for (let i=0;i<6;i++) {
    const result=await call("/api/guest/login",{username:"missing",password:"attempt"},"","client-"+i);
    expect(result.status).toBe(i<5 ? 401 : 429);
  }
});
it("exchanges emoji between guests, handles retries and rejects rapid or anonymous posts", async () => {
  const other=sessionCookie(await call("/api/guest/start",{},""));
  const msg={text:"Hello 👋🏽 فارسی",key:crypto.randomUUID()};
  expect((await call("/api/chat/send",msg,"")).status).toBe(401);
  for(let i=0;i<2;i++) expect((await call("/api/chat/send",msg)).status).toBe(200);
  const rows=await (await call("/api/chat",undefined,other)).json();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({mine:0,message:msg.text});
  expect(rows[0].memberId).toBeGreaterThan(0);
  expect(rows[0]).not.toHaveProperty("username");
  const reply={text:"Agreed 🤝",replyTo:rows[0].id,key:crypto.randomUUID()};
  const response=await call("/api/chat/send", reply, other);
  expect(response.status).toBe(200);
  const posted=(await response.json()).at(-1);
  expect(posted).toMatchObject({replyId:rows[0].id,replyText:msg.text,replyMember:rows[0].memberId});
  expect(posted.memberId).not.toBe(rows[0].memberId);
  expect((await call("/api/chat/send",reply,other)).status).toBe(200);
  expect((await call("/api/chat/send",{...reply,replyTo:null},other)).status).toBe(409);
  expect((await call("/api/chat/send",{...reply,replyTo:999999},other)).status).toBe(409);
  expect((await call("/api/chat/send",{...msg,key:crypto.randomUUID()})).status).toBe(429);
  await db.prepare("DELETE FROM chat_messages WHERE id=?").bind(rows[0].id).run();
  expect((await (await call("/api/chat",undefined,other)).json()).at(-1).replyId).toBeNull();

});
it("keeps a unique public chat ID across messages and replies", async () => {
  const peer = sessionCookie(await call("/api/guest/start", {}, ""));
  const change = (handle, who) => call("/api/chat/handle", {handle}, who);
  expect((await change("@Market_Reader",cookie)).status).toBe(200);
  expect((await change("market_reader",peer)).status).toBe(409);
  expect((await change("guest_fake",peer)).status).toBe(400);
  const state = await (await call("/api/guest/me")).json();
  expect(state.handle).toBe("market_reader");
  const post = await call("/api/chat/send",{text:"Market note",key:crypto.randomUUID()});
  const last = (await post.json()).at(-1);
  expect(last.handle).toBe(state.handle);
  const reply = await call("/api/chat/send",{text:"Thanks",replyTo:last.id,key:crypto.randomUUID()},peer);
  expect((await reply.json()).at(-1).replyHandle).toBe(state.handle);
});
it("sends signed opt-in push for other members and retires expired endpoints", async () => {
  const peer = sessionCookie(await call("/api/guest/start", {}, ""));
  const endpoint = "https://fcm.googleapis.com/fcm/send/test-device";
  const set = (action, url=endpoint) => call("/api/chat/notifications", {action,endpoint:url},peer);
  expect((await set("on","https://example.org/test")).status).toBe(400);
  expect((await set("on")).status).toBe(200);
  expect((await (await set("status")).json()).active).toBe(true);
  const env = {DB:db,CHAT_PUSH_JWK:pushKey};
  let sends=0, status=201;
  const dispatch=()=>deliverNotifications(env,Date.now(),async (url,options)=>{
    sends++;
    expect(url).toBe(endpoint);
    const jwt=options.headers.Authorization.match(/t=([^,]+)/)[1].split(".");
    expect(JSON.parse(Buffer.from(jwt[1],"base64url")).aud).toBe(new URL(endpoint).origin);
    expect(verify("sha256", Buffer.from(jwt.slice(0,2).join(".")),{key:vapid.publicKey,dsaEncoding:"ieee-p1363"},Buffer.from(jwt[2],"base64url"))).toBe(true);
    return new Response(null,{status});
  });
  await call("/api/chat/send",{text:"Own post",key:crypto.randomUUID()},peer);
  await dispatch();
  expect(sends).toBe(0);
  async function otherPost(){
    const other=sessionCookie(await call("/api/guest/start", {}, ""));
    await call("/api/chat/send",{text:"Other post",key:crypto.randomUUID()},other);
  }
  await otherPost(); await dispatch(); await dispatch();
  expect(sends).toBe(1);
  status=410; await otherPost(); await dispatch();
  expect((await (await set("status")).json()).active).toBe(false);
  await set("on"); await set("off"); await otherPost(); await dispatch();
  expect(sends).toBe(2);
});
it("scopes private history, quotes, inbox and author mutations to the conversation", async () => {
  const request = (path, body, identity) => call(path,body,identity,"conversation-test");
  async function member(){
    const cookie=sessionCookie(await request("/api/guest/start",{},""));
    const state=await (await request("/api/guest/me",undefined,cookie)).json();
    return {cookie,...state};
  }
  const a=await member(), b=await member(), outsider=await member();
  const notify = (who) => request("/api/chat/notifications", {action:"on",endpoint:"https://fcm.googleapis.com/fcm/send/"+who.memberId},who.cookie);
  await notify(b); await notify(outsider);
  const post={text:"Private market thesis",peer:b.memberId,key:crypto.randomUUID(),asset:"ethereum"};
  const sent=await request("/api/chat/send",post,a.cookie);
  expect(sent.status).toBe(200);
  const message=(await sent.json()).at(-1);
  const delivered=[];
  await deliverNotifications({DB:db,CHAT_PUSH_JWK:pushKey},Date.now(),async url=>{
    delivered.push(url);return new Response(null,{status:201});
  });
  expect(delivered).toContain("https://fcm.googleapis.com/fcm/send/"+b.memberId);
  expect(delivered).not.toContain("https://fcm.googleapis.com/fcm/send/"+outsider.memberId);
  const thread = async (reader,peer) => (await request("/api/chat?peer="+peer.memberId,undefined,reader.cookie)).json();
  expect((await thread(b,a))[0]).toMatchObject({id:message.id,asset:"ethereum"});
  expect(await thread(outsider,a)).toEqual([]);
  expect((await (await request("/api/chat",undefined,outsider.cookie)).json()).some(m=>m.id===message.id)).toBe(false);
  expect(await (await request("/api/chat/inbox",undefined,outsider.cookie)).json()).toEqual([]);
  expect((await (await request("/api/chat/inbox",undefined,b.cookie)).json())[0].id).toBe(a.memberId);
  const mutation={id:message.id,revision:0,peer:a.memberId,text:"Edited thesis"};
  expect((await request("/api/chat/edit",mutation,b.cookie)).status).toBe(409);
  expect((await request("/api/chat/delete",mutation,outsider.cookie)).status).toBe(409);
  expect((await request("/api/chat/send",{key:crypto.randomUUID(),text:"Cross-room quote",replyTo:message.id},outsider.cookie)).status).toBe(409);
  mutation.peer=b.memberId;
  expect((await request("/api/chat/edit",mutation,a.cookie)).status).toBe(200);
  expect((await request("/api/chat/edit",mutation,a.cookie)).status).toBe(409);
  const response=await request("/api/chat/send",{peer:a.memberId,key:crypto.randomUUID(),text:"Agree",replyTo:message.id},b.cookie);
  expect((await response.json()).at(-1).replyText).toBe(mutation.text);
  expect((await request("/api/chat/delete",{...mutation,revision:1},a.cookie)).status).toBe(200);
  expect((await thread(b,a))[0].replyText).toBeNull();
});
it("reconciles wallet activity against actual cash after a buy and a sell",async()=>{
  const id=sessionCookie(await call("/api/guest/start",{},"","wallet"));
  for(const side of ["buy","sell"]){
    const r=await call("/api/portfolio/trade",{key:crypto.randomUUID(),side,coin:"bitcoin",quantity:1},id,"wallet");
    expect(r.status).toBe(200);
  }
  const w=await (await call("/api/portfolio",undefined,id,"wallet")).json();
  expect(w.history[0].balanceAfter).toBe(w.cash*100);
  expect(w.history[1].balanceAfter).toBe(w.history[0].balanceAfter-w.history[0].amount);
  expect(w.history[1].balanceAfter+w.history[1].amount).toBe(settings.startingCash*100);
});
it("rotates credentials on recovery and enforces cached blocks", async () => {
  const res = await call("/api/guest/restore", { code }, "");
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).not.toContain(cookie);
  expect((await call("/api/portfolio")).status).toBe(401);
  const kv = await mf.getKVNamespace("RATE_LIMIT_KV");
  await db.prepare("UPDATE request_windows SET requests=120").run();
  expect((await call("/api/market")).status).toBe(429);
  expect((await kv.list({ prefix: "requests:" })).keys.length).toBeGreaterThan(
    0,
  );
  expect((await call("/api/market")).status).toBe(429);
});
it("validates grounded AI output, uses the fallback, and caches its response", async () => {
  const values = new Map(),
    calls = [],
    levels = { support: 3, resistance: 8 };
  const value = {
    sentiment: "NEUTRAL",
    confidence: 55,
  };
  const env = {
    RATE_LIMIT_KV: {
      get: (k) => values.get(k),
      put: (k, v) => values.set(k, JSON.parse(v)),
    },
    AI: {
      run: async (model) => {
        calls.push(model);
        return { response: calls.length === 1 ? {} : value };
      },
    },
  };
  for (let i = 0; i < 2; i++)
    expect(await forecast(env, "bitcoin", "7D", { levels, time: 100 })).toEqual(
      value,
    );
  expect(calls).toEqual([settings.primary, settings.fallback]);
  expect(
    valid({ ...value, keyLevels: { ...levels, support: 4 } }),
  ).toBe(false);
});

it("books and replays cash buys and sells against the same paper ledger", async () => {
  const user = sessionCookie(await call("/api/guest/start", {}, "", "cash"));
  const trade = body => call("/api/portfolio/trade", body, user, "cash");
  const buy = {coin:"bitcoin", side:"buy", cashCents:12345, key:crypto.randomUUID()};
  const response = await trade(buy);
  expect(response.status).toBe(200);
  const fill = await response.json();
  expect(fill.amount).toBe(123.45);
  const {price}=await (await call("/price?coin=bitcoin",undefined,user,"cash")).json();
  expect(orderCents("buy",fill.quantity,price)).toBe(buy.cashCents);
  expect(await (await trade(buy)).json()).toEqual(fill);
  expect((await trade({...buy, cashCents:14567})).status).toBe(409);
  expect((await trade({...buy, quantity:1})).status).toBe(400);
  const sell = {...buy, side:"sell", cashCents:5000, key:crypto.randomUUID()};
  expect((await (await trade(sell)).json()).amount).toBe(50);
  expect((await trade({...sell,cashCents:99999,key:crypto.randomUUID()})).status).toBe(409);
  const portfolio=await (await call("/api/portfolio",undefined,user,"cash")).json();
  expect(portfolio.cash).toBeCloseTo(settings.startingCash-73.45);
  expect(portfolio.history).toHaveLength(2);
});

it("isolates group discussions, restricts publishing and persists feed subscriptions",async()=>{
  const request=(p,b,c)=>call(p,b,c,"spaces");
  const owner=sessionCookie(await request("/api/guest/start",{},""));
  const reader=sessionCookie(await request("/api/guest/start",{},""));
  for(const kind of ["group","channel"]) {
    const {id}=await (await request("/api/chat/spaces/create",{title:"Test "+kind,kind},owner)).json();
    expect(id).toMatch(/^room\//);
    const url="/api/chat?space="+encodeURIComponent(id);
    expect((await request(url,undefined,reader)).status).toBe(403);
    expect((await request("/api/chat/spaces/membership",{id,join:true},reader)).status).toBe(200);
    const directory=await (await request("/api/chat/spaces",undefined,reader)).json();
    expect(directory.rooms.find(r=>r.id===id).joined).toBe(1);
    await db.prepare("UPDATE chat_messages SET created=0 WHERE message=?").bind("Room topic").run();
    const post={text:"Room topic",key:crypto.randomUUID(),space:id};
    expect((await request("/api/chat/send",post,owner)).status).toBe(200);
    expect((await (await request(url,undefined,reader)).json()).at(-1).message).toBe("Room topic");
    expect((await request("/api/chat/send",{...post,key:crypto.randomUUID()},reader)).status).toBe(kind==="group"?200:403);
    expect((await (await request("/api/chat",undefined,reader)).json()).some(m=>m.message==="Room topic")).toBe(false);
    expect((await request("/api/chat/spaces/membership",{id,join:false},reader)).status).toBe(200);
    expect((await request(url,undefined,reader)).status).toBe(403);
  }
  const directory=async()=>await (await request("/api/chat/spaces",undefined,reader)).json();
  const feed=(await directory()).feeds[0];
  expect((await request("/api/chat/spaces/membership",{id:feed.id,join:true},reader)).status).toBe(200);
  expect((await directory()).feeds.find(f=>f.id===feed.id).joined).toBe(true);
  expect((await request("/api/chat/send",{text:"news",key:crypto.randomUUID(),space:feed.id},reader)).status).toBe(403);
});

it("redeems once, keeps lifetime rank, isolates profiles, and executes an armed paper rule once",async()=>{
  const req=(path,body,session)=>call(path,body,session,"practice");
  const guest=sessionCookie(await req("/api/guest/start",{},""));
  const root="/api/guest/practice";
  expect((await req(root,undefined,guest)).status).toBe(403);
  const saved=await req("/api/guest/save",{username:"practice_tester",password:"practice test passphrase"},guest);
  const session=sessionCookie(saved);
  const rule={coin:"bitcoin",side:"buy",threshold:999999,cents:1000};
  expect((await req(root+"/rule",rule,session)).status).toBe(403);
  expect((await req(root+"/redeem",{},session)).status).toBe(409);
  const id=(await db.prepare("SELECT id FROM guests WHERE username='practice_tester'").first()).id;
  await db.prepare("INSERT INTO rewards VALUES(?,?,?)").bind(id,"fixture",37).run();
  const profile={name:"Sample User",country:"MY",avatar:""};
  const result=await (await req(root+"/profile",profile,session)).json();
  expect(result.profile).toEqual(profile);
  expect((await req(root+"/checkout",{},session)).status).toBe(503);
  const pass=await (await req(root+"/redeem",{},session)).json();
  expect(pass.available).toBe(12);
  expect((await req(root+"/redeem",{},session)).status).toBe(409);
  expect((await req(root+"/rule",rule,session)).status).toBe(200);
  expect((await req(root+"/rule",{...rule, cents:500},session)).status).toBe(409);
  const worker=await mf.getWorker();
  for(let i=0;i<2;i++) await worker.scheduled({scheduledTime:Date.now()});
  const portfolio=await (await req("/api/portfolio",undefined,session)).json();
  expect(portfolio).toMatchObject({points:37,availablePoints:12,spentPoints:25,rank:"Pattern Scout"});
  expect(portfolio.history).toHaveLength(1);
  expect(portfolio.history[0]).toMatchObject({automated:1,amount:1000,fee:1});
  expect((await (await req(root,undefined,session)).json()).rule.state).toBe("filled");
  await req(root+"/rule",rule,session);
  await req(root+"/rule",{stop:true},session);
  await worker.scheduled({scheduledTime:Date.now()});
  expect((await (await req(root,undefined,session)).json()).rule.state).toBe("stopped");
});

it("verifies sandbox payment ownership, amount and settlement exactly once",async()=>{
  const who=(await db.prepare("SELECT id FROM guests WHERE username='practice_tester'").first()).id;
  await db.prepare("UPDATE practice_access SET expires=0 WHERE guest=?").bind(who).run();
  const env={DB:db,CRYPTOPAY_TEST_KEY:"sk_test_fixture",PRACTICE_PASS_USD_CENTS:"450"};
  let id,amount=451;
  const remote=vi.spyOn(globalThis,"fetch").mockImplementation(async(url,opts)=>{
    if(opts?.method==="POST"){
      id=opts.body.get("order_id");
      return Response.json({id:"pay-fixture",payment_url:"https://js.crypto.com/test"});
    }
    return Response.json({id:"pay-fixture",order_id:id,status:"succeeded",currency:"USD",amount});
  });
  try{
    expect((await checkout(env,who,origin)).url).toBe("https://js.crypto.com/test");
    expect((await checkout(env,who,origin)).url).toBe("https://js.crypto.com/test");
    const now=Date.now();
    await settleCheckouts(env,now);
    const expires=async()=>(await db.prepare("SELECT expires FROM practice_access WHERE guest=?").bind(who).first()).expires;
    expect(await expires()).toBe(0);
    amount=450;
    await settleCheckouts(env,now+1);
    const end=await expires();
    expect(end).toBeGreaterThan(now);
    await settleCheckouts(env,now+2);
    expect(await expires()).toBe(end);
  }finally{remote.mockRestore();}
});

// Decrypt as a browser would (RFC 8291) to check the actual Worker wire format.
function decryptPush(body, client, auth) {
  const offset = 21 + body[20];
  const sender = body.subarray(21, offset);
  const ikm = hkdfSync("sha256", client.computeSecret(sender), auth,
    Buffer.concat([Buffer.from("WebPush: info\0"), client.getPublicKey(), sender]), 32);
  const expand = (label, size) => hkdfSync("sha256", ikm, body.subarray(0, 16),
    "Content-Encoding: " + label + "\0", size);
  const cipher = createDecipheriv("aes-128-gcm", expand("aes128gcm", 16), expand("nonce", 12));
  cipher.setAuthTag(body.subarray(-16));
  return Buffer.concat([cipher.update(body.subarray(offset, -16)), cipher.final()])
    .toString().replace(/\x02\x00*$/, "");
}

it("serves fresh market levels without a full news or AI request", async () => {
  const data = await (await call("/api/market/guide?coin=ethereum&frame=24H", undefined,"","guide")).json();
  expect(data).toMatchObject({coin:"ethereum", frame:"24H", price:{price:100},
    levels:{support:100, resistance:102}, averageRange:2, rsi:50, rsiLow:50, rsiHigh:50});
  expect(data).not.toHaveProperty("articles");
  expect(data).not.toHaveProperty("candles");
  expect((await call("/api/market/guide?coin=unknown",undefined,"","guide")).status).toBe(400);
});

it("delivers only opted-in alert batches, preserving independent device preferences across account save", async () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/thresholds";
  const client = createECDH("prime256v1"), auth = randomBytes(16);
  const keys = {p256dh:client.generateKeys().toString("base64url"),auth:auth.toString("base64url")};
  let session = sessionCookie(await call("/api/guest/start", {}, "", "thresholds"));
  const request = (path, data) => call(path, data, session, "thresholds");
  const set = (topic, action, encryption) =>
    request("/api/" + topic + "/notifications", {action,endpoint,keys:encryption});
  const active = async topic => (await (await set(topic,"status")).json()).active;
  const worker = await mf.getWorker();
  const tick = () => worker.scheduled({scheduledTime:Date.now()});
  const sent = () => delivered.filter(item => item.url === endpoint && item.topic === "market-alerts");
  const create = (metric,op,target,frame="7D") => request("/api/alerts/create",{coin:"ethereum",metric,op,target,frame});
  expect((await set("chat","on")).status).toBe(200);
  expect(await active("alerts")).toBe(false);
  expect((await create("price","<",120)).status).toBe(200);
  expect((await create("price","<",120,"24H")).status).toBe(409);
  await tick();
  expect(sent()).toHaveLength(0);
  expect((await set("alerts","on")).status).toBe(400);
  expect((await set("alerts","on",keys)).status).toBe(200);
  session = sessionCookie(await request("/api/guest/save", {username:"push_tester",password:"market push test passphrase"}));
  expect(await active("chat")).toBe(true);
  expect(await active("alerts")).toBe(true);
  await set("chat","off");
  expect(await active("chat")).toBe(false);
  expect(await active("alerts")).toBe(true);
  expect((await create("price",">",90)).status).toBe(200);
  expect((await create("rsi",">",45)).status).toBe(200);
  await tick();
  await tick();
  expect(sent()).toHaveLength(1);
  expect(sent()[0].encoding).toBe("aes128gcm");
  expect(decryptPush(sent()[0].body, client, auth)).toBe("alerts");
  const state = await (await request("/api/alerts")).json();
  expect(state.alerts.filter(a => a.triggered)).toHaveLength(3);
  await set("chat","on");
  await set("alerts","off");
  expect(await active("chat")).toBe(true);
  expect(await active("alerts")).toBe(false);
  await create("price",">",85);
  await tick();
  expect(sent()).toHaveLength(1);
  await set("chat","off");
  expect(await db.prepare("SELECT 1 FROM chat_subscriptions WHERE endpoint=?").bind(endpoint).first()).toBeNull();
});

it("keeps usable quotes, headlines and forecasts when both caches refuse writes", async () => {
  const fail = async () => { throw new Error("cache unavailable"); };
  const levels = { support: 11, resistance: 15 };
  const insight = { sentiment: "NEUTRAL", confidence: 50 };
  const env = { RATE_LIMIT_KV: { get: fail, put: fail }, NEWSAPI_KEY: "fixture",
    AI: { run: vi.fn(async () => ({ response: insight })) } };
  vi.stubGlobal("caches", { default: { match: fail, put: fail } });
  vi.stubGlobal("fetch", async url => String(url).includes("newsapi.org")
    ? Response.json({articles: [{title:"Bitcoin market wrap", publishedAt:new Date(Date.now()-60000).toISOString(),
        url:"https://example.org/article", description:"Latest network activity."}]})
    : Response.json({last: "13", open:"12"}));
  try {
    expect((await quote(env,"bitcoin")).price).toBe(13);
    expect((await news(env,"bitcoin"))[0].brief).toBe("Latest network activity.");
    expect(await forecast(env,"bitcoin","7D",{levels,time:42})).toEqual(insight);
    expect(env.AI.run).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});


it("grounds AI commentary in measured prices even when the model disagrees", () => {
  const vote = {sentiment:"BULLISH",confidence:79};
  const ta = {sma20:105,sma50:110,patterns:[],rsi:32.3};
  const levels = {support:90,resistance:120};
  const data = {ta,close:99,levels,newsTone:"neutral"};
  const ai = describeForecast(vote,"30D",data);
  expect(ai.keyLevels).toEqual(levels);
  expect(ai.rationale[0]).toContain("$99.00 · below");
  expect(ai.rationale[1]).toContain("below the 50-candle");
  expect(ai.rationale[2]).toContain("no matching pattern");
  expect(ai.patternOutlook).toContain("a rise");
  expect(describeForecast(vote,"7D",{...data,close:111}).rationale[0]).toContain("above");
  expect(describeForecast(null,"7D",data)).toBeNull();
  expect(valid({...vote,rationale:["The price is above 105"]})).toBe(false);
  expect(valid({...vote,confidence:101})).toBe(false);
  expect(valid({...vote,sentiment:"BUY"})).toBe(false);
});

async function newPlayer(ip) {
  const session = sessionCookie(await call("/api/guest/start", {}, "", ip));
  const request = (route, data) => call("/api/" + route, data, session, ip);
  const state = async () => (await request("guest/me")).json();
  const { memberId } = await state();
  const id = (await db.prepare("SELECT guest FROM room_members WHERE number=?").bind(memberId).first()).guest;
  return { request, state, id };
}

it("credits consecutive UTC days and positive equity once, and resets only the streak on a gap", async () => {
  for (const [ago, streak] of [[1, 6], [2, 1]]) {
    const {id, state, request} = await newPlayer("daily");
    await db.prepare("UPDATE guests SET streak=5,last_day=date('now',?) WHERE id=?")
      .bind("-" + ago + " days", id).run();
    expect((await state()).checkinDue).toBe(true);
    const check = () => request("points/checkin", {});
    await Promise.all([check(), check()]);
    expect(await state()).toMatchObject({points:settings.points.checkin,streak,checkinDue:false});
    await db.prepare("UPDATE portfolios SET cash=cash+1 WHERE guest=?").bind(id).run();
    expect((await state()).checkinDue).toBe(true);
    await Promise.all([check(), check()]);
    const total = settings.points.checkin + settings.points.positiveROI;
    expect(await state()).toMatchObject({streak,points:total,availablePoints:total,checkinDue:false});
  }
});

it("scores opposing AI, ties, misses, unavailable candles and overlapping retries from the ledger", async () => {
  const {id, state} = await newPlayer("settlement");
  const now = Date.now(), due = Math.floor(now / settlementInterval) * settlementInterval;
  const insert = (hours,price,ai,time=due,coin="bitcoin") =>
    db.prepare("INSERT INTO predictions(guest,coin,direction,ai,price,due,horizon) VALUES(?,?,'UP',?,?,?,?)")
      .bind(id,coin,ai,price,time,hours);
  await db.batch([
    insert(1,100,"BEARISH"),insert(4,101,"BULLISH"),insert(24,102,null),
    insert(1,100,null,due - 3*86400000,"ethereum"),
    insert(4,100,null,due - 1,"ethereum"),
  ]);
  const worker = await mf.getWorker();
  const run = () => worker.scheduled({scheduledTime:now});
  await Promise.all([run(),run()]);
  const summary = await state();
  const bonus = settings.points.correct + settings.points.beatAI;
  expect(summary.points).toBe(bonus);
  expect(summary.predictions).toEqual(expect.arrayContaining(
    [["UP",bonus],["FLAT",0],["DOWN",0],["VOID",0],[null,0]]
      .map(([result,awarded]) => expect.objectContaining({result,awarded})),
  ));
  const missed = summary.predictions.find(p => p.result === "DOWN");
  await db.batch(settlePick(db, missed, "UP"));
  expect((await state()).points).toBe(bonus);
});

it("keeps both matches on a candle even after more than 100 subsequent claims elsewhere", async () => {
  const {id,state} = await newPlayer("claims");
  const claim = event => db.prepare("INSERT INTO rewards VALUES(?,?,?)").bind(id,event,settings.points.pattern);
  const selected = ["Hammer","Bullish Reversal"].map(name => patternEvent("bitcoin","7D",100,name));
  await db.batch(selected.map(claim));
  for (let i=0;i<3;i++) await db.batch(Array.from({length:40}, (_,j) => claim(patternEvent("ethereum","24H",i*40+j,"Doji"))));
  const result = await state();
  expect(result.patternClaims.sort()).toEqual([...selected,patternEvent("ethereum","24H",119,"Doji")].sort());
  expect(result.points).toBe(122*settings.points.pattern);
  expect(result.rank).toBe("Alpha Strategist");
});

function pushDevice() {
  const client = createECDH("prime256v1"), auth = randomBytes(16);
  const keys = {p256dh:client.generateKeys().toString("base64url"),auth:auth.toString("base64url")};
  return {keys, decrypt: item => decryptPush(item.body,client,auth)};
}
it("uses real encrypted test messages, handles rotation and limits tests to the subscribed device", async () => {
  const {request} = await newPlayer("push-check");
  const other = await newPlayer("push-other");
  const {keys, decrypt} = pushDevice();
  const original = "https://web.push.apple.com/test/apple";
  const rotated = "https://updates.push.services.mozilla.com/wpush/v2/new";
  const set = (topic, action, endpoint = original) => request(topic + "/notifications", {action,endpoint,keys});
  expect((await set("chat","test")).status).toBe(409);
  expect((await set("alerts","on")).status).toBe(200);
  expect((await other.request("alerts/notifications",{action:"test",endpoint:original,keys})).status).toBe(409);
  expect((await (await set("alerts","test")).json()).accepted).toBe(true);
  const alert = delivered.at(-1);
  expect(decrypt(alert)).toBe("test:alerts");
  expect(alert.topic).toBe("test-market-alerts");
  const jwt = alert.authorization.match(/t=([^,]+)/)[1].split(".");
  expect(JSON.parse(Buffer.from(jwt[1],"base64url")).aud).toBe(new URL(original).origin);
  expect(verify("sha256",Buffer.from(jwt.slice(0,2).join(".")),{key:vapid.publicKey,dsaEncoding:"ieee-p1363"},Buffer.from(jwt[2],"base64url"))).toBe(true);
  await set("chat","on",rotated);
  expect(await (await set("alerts","status",rotated)).json()).toMatchObject({registered:true,active:true});
  expect((await set("chat","test",rotated)).status).toBe(200);
  expect(decrypt(delivered.at(-1))).toBe("test:chat");
  const bad = "https://fcm.googleapis.com/fcm/send/expired";
  await set("chat","on",bad);
  expect((await set("chat","test",bad)).status).toBe(410);
  expect((await (await set("alerts","status",bad)).json()).active).toBe(false);
});

it("delivers joined space posts to members, excludes outsiders and retries a temporary outage only once", async () => {
  const owner = await newPlayer("push-owner"), member = await newPlayer("push-member"), outsider = await newPlayer("push-outsider");
  const space = await (await owner.request("chat/spaces/create",{kind:"group",title:"Push room"})).json();
  await member.request("chat/spaces/membership",{id:space.id,join:true});
  const endpoint = "https://fcm.googleapis.com/fcm/send/room-";
  const {keys,decrypt} = pushDevice();
  for (const player of [member,outsider])
    await player.request("chat/notifications",{action:"on",endpoint:endpoint+player.id,keys});
  expect((await owner.request("chat/send",{text:"Private data must stay out of pushes",space:space.id,key:crypto.randomUUID()})).ok).toBe(true);
  let status = 503;
  const hits = [];
  const tick = now => deliverNotifications({DB:db,CHAT_PUSH_JWK:pushKey},now,async (url, options)=>{
    hits.push({url,body:Buffer.from(options.body)});
    return new Response(null,{status});
  });
  const now = Date.now();
  await tick(now);
  await tick(now+1000);
  expect(hits).toHaveLength(1);
  status=201;
  await tick(now+3600000);
  await tick(now+3601000);
  expect(hits.map(h => h.url)).toEqual([endpoint+member.id,endpoint+member.id]);
  expect(decrypt(hits[1])).toBe("chat");
});
