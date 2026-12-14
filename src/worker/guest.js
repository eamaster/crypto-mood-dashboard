import { book } from "./book";
import { checkIn, pointBalance, reward, settlePick, utcDay } from "./rewards";
import { practiceAccount } from "./practice";
import { settings, frames, SUPPORTED_COINS } from "../config/constants";
import { Fault, quote, marketContext, series } from "./market";
import { patternEvent, settlementTime, settlementInterval, settlementFrame } from "../core/quest";
import { rsiWilder } from "../core/indicators";
import { latestMatch } from "../core/analysis";

import { unitsPerCoin } from "../core/orders";
import { hash, identity, sessionResult } from "./identity";
import { notificationTopics } from "../config/notifications";
import { subscriptions } from "./push";
import { room } from "./chat";
import { community } from "../config/community";
const uuid = () => crypto.randomUUID();
const all = async (stmt) => (await stmt.all()).results;
async function valuation(q, env, id) {
  const [wallet, positions] = await Promise.all([
    q("SELECT cash FROM portfolios WHERE guest=?", id).first(),
    all(q("SELECT * FROM positions WHERE guest=? AND units>0", id)),
  ]);
  const holdings = await Promise.all(
    positions.map(async (p) => {
      const tick = await quote(env, p.coin).catch(() => null);
      return {
        ...p,
        quantity: p.units / unitsPerCoin,
        value: tick ? (p.units / unitsPerCoin) * tick.price : null,
        cost: p.basis / 100,
      };
    }),
  );
  const equity = holdings.some((p) => p.value === null)
    ? null
    : wallet.cash / 100 + holdings.reduce((n, p) => n + p.value, 0);
  return {wallet, holdings, equity};
}

export async function account(request, env, path, body, coin, frame) {
  const db = env.DB;
  if (!db) throw new Fault(503, "Guest database is unavailable.");
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  const token = request.headers
    .get("Cookie")
    ?.match(/(?:^|; *)__Host-mood=([0-9a-f-]{36})(?:;|$)/)?.[1];
  const tokenHash = token && await hash(token);
  const guest =
    token &&
    (await q(
      `SELECT g.id,g.username,m.number AS memberId,h.handle,?1 AS session
       FROM guests g JOIN room_members m ON m.guest=g.id JOIN chat_handles h ON h.member=m.number
       WHERE g.id IN (SELECT id FROM guests WHERE session=?1 UNION ALL
                      SELECT guest FROM device_sessions WHERE token=?1 AND expires>?2)`,
      tokenHash, Date.now(),
    ).first());
  if (path === "/api/guest/start" && !guest) {
    const session = uuid(),
      recovery = uuid(),
      id = uuid();
    await db.batch([
      q(
        "INSERT INTO guests(id,session,recovery,created) VALUES(?,?,?,?)",
        id,
        await hash(session),
        await hash(recovery),
        Date.now(),
      ),
      q("INSERT INTO portfolios VALUES(?,?)", id, settings.startingCash * 100),
    ]);
    return sessionResult({ recovery }, session);
  }
  if (["/api/guest/restore","/api/guest/save","/api/guest/login","/api/guest/logout"].includes(path))
    return identity(db, request, path, body, guest);
  if (!guest && path === "/api/guest/me") return null;
  if (!guest) throw new Fault(401, "Start a guest session first.");
  if (path.startsWith("/api/guest/practice")) return practiceAccount(env,guest,path,body,new URL(request.url).origin);
  if (path === "/api/chat/handle") {
    const handle = typeof body.handle === "string" ? body.handle.trim().replace(/^@/, "").toLowerCase() : "";
    if (!new RegExp("^" + community.usernamePattern + "$").test(handle) || handle.startsWith("guest_"))
      throw new Fault(400, "Use 3–32 letters, numbers or underscores. The guest_ prefix is reserved.");
    const row = await q("UPDATE OR IGNORE chat_handles SET handle=? WHERE member=? RETURNING handle",handle,guest.memberId).first();
    if (!row) throw new Fault(409, "That public ID is taken.");
    return row;
  }
  for (const [topic, config] of Object.entries(notificationTopics)) {
    if (path === config.route) return subscriptions(q, env, guest, body, topic);
  }
  if (path.startsWith("/api/chat")) return room(q, guest, body, path, new URL(request.url));
  const id = guest.id;
  if (path === "/api/guest/start") return { active: true };
  if (path === "/api/points/checkin") {
    const { equity } = await valuation(q, env, id);
    return checkIn(db, q, id, equity);
  }
  if (path === "/api/portfolio/trade") {
    return book(db,env,id,coin,body);
  }
  if (path === "/api/points/pattern") {
    const { candles } = await series(env, coin, frame);
    const latestPattern = latestMatch(candles, frames[frame].count);
    if (!latestPattern || latestPattern.time !== body.time ||
        !latestPattern.names.includes(body.pattern))
      throw new Fault(409, "The latest pattern changed. Check the refreshed chart.");
    const event = patternEvent(coin, frame, body.time, body.pattern);
    const result = await reward(db, id, event, settings.points.pattern).run();
    return { saved: true, awarded: result.meta.changes ? settings.points.pattern : 0 };
  }
  if (path === "/api/points/predict") {
    const { hours, direction } = body;
    if (!settings.horizons.includes(hours) || !["UP", "DOWN"].includes(direction))
      throw new Fault(400, "Invalid prediction.");
    // Use the cached forecast for this candle. Recording a pick never needs a new model call.
    const { price, ai } = await marketContext(env, coin, frame);
    const due = settlementTime(Date.now(), hours);
    const r = await q(
      "INSERT OR IGNORE INTO predictions(guest,coin,direction,ai,price,due,horizon) VALUES(?,?,?,?,?,?,?)",
      id, coin, direction, ai?.sentiment ?? null, price.price, due, hours,
    ).run();
    if (!r.meta.changes)
      throw new Fault(409, "You already have an open prediction for this horizon.");
    return { saved: true, price: price.price, due };
  }
  if (path === "/api/alerts/create") {
    const { metric, op, target } = body;
    if (
      !["price", "rsi"].includes(metric) ||
      !["<", ">"].includes(op) ||
      !Number.isFinite(target) ||
      target <= 0 ||
      (metric === "rsi" && (target > 100 || (op === ">" && target === 100)))
    )
      throw new Fault(400, "Invalid alert threshold.");
    const r = await q(
      `INSERT INTO alerts(guest,coin,frame,metric,op,target)
       SELECT ?1,?2,?3,?4,?5,?6 WHERE (SELECT count(*) FROM alerts WHERE guest=?1 AND triggered IS NULL)<30
       AND NOT EXISTS (SELECT 1 FROM alerts WHERE guest=?1 AND triggered IS NULL AND coin=?2
         AND (metric='price' OR frame=?3) AND metric=?4 AND op=?5 AND target=?6)`,
      id,
      coin,
      frame,
      metric,
      op,
      target,
    ).run();
    if (!r.meta.changes) throw new Fault(409, "This alert already exists or you have reached 30 active alerts.");
    return { saved: true };
  }
  if (path === "/api/alerts/delete") {
    await q(
      "DELETE FROM alerts WHERE guest=? AND id=?",
      id,
      body.id ?? null,
    ).run();
    return { removed: true };
  }
  const date = utcDay();
  const [
    {wallet, holdings, equity},
    history,
    totals,
    alerts,
    predictions,
    claimed,
    leaderboard,
    points,
    accuracy,
  ] = await Promise.all([
    valuation(q, env, id),
    all(
      q(
        `SELECT recent.*,
          (SELECT cash FROM portfolios WHERE guest=?1) -
          COALESCE(sum(iif(side='sell',amount,-amount)) OVER
            (ORDER BY seq DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS balanceAfter
          FROM (SELECT rowid AS seq,* FROM trades WHERE guest=?1 ORDER BY rowid DESC LIMIT 100) recent
          ORDER BY seq DESC`,
        id,
      ),
    ),
    q(
      "SELECT COALESCE(sum(amount-basis),0) AS pnl,COALESCE(sum(basis),0) AS cost FROM trades WHERE guest=? AND side='sell'",
      id,
    ).first(),
    all(q("SELECT id,coin,frame,metric,op,target,triggered FROM alerts WHERE guest=? ORDER BY triggered IS NULL DESC,triggered DESC,id DESC LIMIT 100", id)),
    all(
      q(
        `SELECT p.id,p.coin,p.price,p.direction,p.horizon,p.due,p.ai,p.result,coalesce(r.points,0) AS awarded FROM predictions p
          LEFT JOIN rewards r ON r.guest=p.guest AND r.event='pick:'||p.id
          WHERE p.guest=? ORDER BY p.result IS NULL DESC, p.id DESC LIMIT 100`,
        id,
      ),
    ),
    // A busy asset must not hide a claim on another asset or timeframe.
    // Order by the event's candle timestamp within each asset and frame.
    all(q(`WITH claims AS (
        SELECT event,substr(event,length('pattern:')+1) AS suffix FROM rewards
        WHERE guest=? AND event GLOB 'pattern:*'
      ), candles AS (
        SELECT event,substr(suffix,1,instr(suffix,':')-1) AS asset,
          substr(suffix,instr(suffix,':')+1) AS period FROM claims
      ), ranked AS (
        SELECT event, dense_rank() OVER (
          PARTITION BY asset,substr(period,1,instr(period,':')-1)
          ORDER BY cast(substr(period,instr(period,':')+1) AS INTEGER) DESC
        ) AS recent FROM candles
      ) SELECT event FROM ranked WHERE recent=1`, id)),
    all(
      db.prepare(
        "SELECT substr(guest,1,8) AS alias,sum(points) AS points FROM rewards GROUP BY guest ORDER BY points DESC,alias LIMIT 10",
      ),
    ),
    pointBalance(q, id, date),
    q(
      "SELECT 100.0*avg(result=direction) AS pct FROM predictions WHERE guest=? AND result IN ('UP','DOWN','FLAT')",
      id,
    ).first(),
  ]);
  const cost = holdings.reduce((n, p) => n + p.cost, 0),
    unrealized = equity === null ? null : equity - wallet.cash / 100 - cost;
  return {
    username: guest.username,
    memberId: guest.memberId,
    handle: guest.handle,
    alias: id.slice(0, 8),
    cash: wallet.cash / 100,
    equity,
    unrealized,
    unrealizedPct:
      cost && unrealized !== null ? (100 * unrealized) / cost : null,
    realized: totals.pnl / 100,
    realizedPct: totals.cost ? (100 * totals.pnl) / totals.cost : null,
    holdings,
    history: history.map((t) => ({ ...t, quantity: t.units / unitsPerCoin })),
    alerts,
    predictions,
    patternClaims: claimed.map(row => row.event),
    leaderboard,
    accuracy: accuracy.pct,
    ...points,
    checkinDue: points.lastDay !== date || (equity > settings.startingCash && !points.positiveToday),
  };
}

export async function evaluatePredictions(env, now) {
  const db = env.DB;
  await db
    .prepare("DELETE FROM request_windows WHERE minute<?")
    .bind(Math.floor(now / 60000) - 1)
    .run();
  await db.prepare("DELETE FROM chat_messages WHERE created<?").bind(now - community.retentionDays * 86400000).run();
  await db.prepare("DELETE FROM device_sessions WHERE expires<=?").bind(now).run();
  const pending = await all(
    db
      .prepare(
        "SELECT * FROM predictions WHERE result IS NULL AND due<=? AND retry_after<=? ORDER BY due LIMIT 100",
      )
      .bind(now, now),
  );
  const observations = new Map();
  let writes = [];
  for (const p of pending) {
    // Settlement uses the candle ending at the precommitted UTC quarter-hour.
    let candle;
    try {
      if (!observations.has(p.coin))
        observations.set(p.coin, series(env, p.coin, settlementFrame));
      const { candles } = await observations.get(p.coin);
      candle = candles.find((c) => c.time + settlementInterval === p.due);
    } catch {
      /* Retry a missing settlement observation. */
    }
    if (!candle && now - p.due < 48 * 3600000) {
      writes.push(db.prepare("UPDATE predictions SET retry_after=? WHERE id=? AND result IS NULL")
        .bind(now + 600000, p.id));
    } else {
      const result = !candle
        ? "VOID"
        : candle.close === p.price
          ? "FLAT"
          : candle.close > p.price
            ? "UP"
            : "DOWN";
      writes.push(...settlePick(db, p, result));
    }
    if (writes.length >= 40) {
      await db.batch(writes);
      writes = [];
    }
  }
  if (writes.length) await db.batch(writes);
}

// Push delivery must not queue behind settlement of unrelated predictions.
export async function evaluateAlerts(env, now) {
  const db = env.DB;
  const groups = await all(
    db.prepare(
      "SELECT DISTINCT coin,CASE WHEN metric='rsi' THEN frame END AS frame,metric FROM alerts WHERE triggered IS NULL",
    ),
  );
  async function check(g) {
    try {
      const value =
        g.metric === "price"
          ? (await quote(env, g.coin)).price
          : rsiWilder((await series(env, g.coin, g.frame)).candles.map(c=>c.close));
      await db
        .prepare(
          "UPDATE alerts SET triggered=? WHERE triggered IS NULL AND coin=? AND (metric='price' OR frame=?) AND metric=? AND ((op='<' AND ?<target) OR (op='>' AND ?>target))",
        )
        .bind(now, g.coin, g.frame, g.metric, value, value)
        .run();
    } catch {
      /* Unavailable exchange data is retried at the next tick. */
    }
  }
  const concurrency = 3;
  for (let i=0; i<groups.length; i+=concurrency)
    await Promise.all(groups.slice(i, i + concurrency).map(check));
}
