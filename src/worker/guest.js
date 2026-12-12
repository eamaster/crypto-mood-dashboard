import { settings, frames, SUPPORTED_COINS } from "../config/constants";
import { Fault, quote, snapshot, series } from "./market";
import { indicators } from "../core/analysis";

import { unitsPerCoin, orderCents, quantityForCash } from "../core/orders";
import { hash, identity, sessionResult } from "./identity";
import { subscriptions } from "./push";
import { room } from "./chat";
import { community } from "../config/community";
const uuid = () => crypto.randomUUID();
const day = () => new Date().toISOString().slice(0, 10);
const reward = (db, id, event, points) =>
  db
    .prepare("INSERT OR IGNORE INTO rewards VALUES(?,?,?)")
    .bind(id, event, points);
const all = async (stmt) => (await stmt.all()).results;
const ranks = (points) =>
  points >= 100
    ? "Alpha Strategist"
    : points >= 25
      ? "Pattern Scout"
      : "Novice Analyst";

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
      `SELECT g.id,g.streak,g.username,m.number AS memberId,h.handle,?1 AS session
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
  if (path === "/api/chat/handle") {
    const handle = typeof body.handle === "string" ? body.handle.trim().replace(/^@/, "").toLowerCase() : "";
    if (!new RegExp("^" + community.usernamePattern + "$").test(handle) || handle.startsWith("guest_"))
      throw new Fault(400, "Use 3–32 letters, numbers or underscores. The guest_ prefix is reserved.");
    const row = await q("UPDATE OR IGNORE chat_handles SET handle=? WHERE member=? RETURNING handle",handle,guest.memberId).first();
    if (!row) throw new Fault(409, "That public ID is taken.");
    return row;
  }
  if (path === "/api/chat/notifications") return subscriptions(q, env, guest, body);
  if (path.startsWith("/api/chat")) return room(q, guest, body, path, new URL(request.url));
  const id = guest.id;
  if (path === "/api/guest/start") return { active: true };
  if (path === "/api/points/checkin") {
    const date = day();
    await db.batch([
      q(
        "UPDATE guests SET streak=CASE WHEN last_day=date(?,'-1 day') THEN streak+1 ELSE 1 END,last_day=? WHERE id=? AND last_day IS NOT ?",
        date,
        date,
        id,
        date,
      ),
      reward(db, id, "checkin:" + date, settings.points.checkin),
    ]);
    const state = await account(
      request,
      env,
      "/api/portfolio",
      {},
      coin,
      frame,
    );
    if (state.equity !== null && state.equity > settings.startingCash) {
      await reward(
        db,
        id,
        "positive-roi:" + date,
        settings.points.positiveROI,
      ).run();
    }
    return { checkedIn: true };
  }
  if (path === "/api/portfolio/trade") {
    const { side, key, cashCents } = body;
    const cashOrder = cashCents !== undefined;
    if (!["buy","sell"].includes(side) || typeof key !== "string" || !/^[0-9a-f-]{36}$/.test(key) ||
        (cashOrder ? body.quantity !== undefined || !Number.isSafeInteger(cashCents) || cashCents <= 0
                   : !Number.isFinite(body.quantity) || body.quantity <= 0))
      throw new Fault(400, "Enter a positive cash amount or coin quantity.");
    const receipt = () => q(
      "SELECT t.*,b.cents FROM trades t LEFT JOIN trade_budgets b USING(guest,id) WHERE t.guest=? AND t.id=?", id,key
    ).first();
    function confirm(row) {
      if (!row || row.coin !== coin || row.side !== side || row.cents !== (cashCents ?? null) ||
          (!cashOrder && row.units / unitsPerCoin !== body.quantity))
        throw new Fault(409, "Order key already used.");
      return {booked:true, quantity:row.units / unitsPerCoin, amount:row.amount / 100};
    }
    const existing = await receipt();
    if (existing) return confirm(existing);
    const { price } = await quote(env, coin);
    const quantity = cashOrder ? quantityForCash(side,cashCents,price) : body.quantity;
    const units = Math.round(quantity * unitsPerCoin);
    if (!Number.isSafeInteger(units) || units / unitsPerCoin !== quantity)
      throw new Fault(400, "Use up to eight decimal places within the supported order range.");
    const amount = orderCents(side, quantity, price);
    if (!Number.isSafeInteger(amount) || amount <= 0)
      throw new Fault(400, "Order must be worth at least one cent.");
    // Cost basis is read inside the write transaction. CHECK constraints roll back oversells and overdrafts.
    try {
      await db.batch([
        q(
          `INSERT INTO trades(guest,id,coin,side,units,price,amount,basis,created) SELECT ?,?,?,?,?,?,?,CASE WHEN ?='sell' THEN COALESCE(
        (SELECT round(basis * (1.0 * ? / units)) FROM positions WHERE guest=? AND coin=?),0) ELSE ? END,?
        ON CONFLICT(guest,id) DO NOTHING`,
          id,
          key,
          coin,
          side,
          units,
          price,
          amount,
          side,
          units,
          id,
          coin,
          amount,
          Date.now(),
        ),
        ...(cashOrder ? [q("INSERT INTO trade_budgets SELECT ?,?,? WHERE changes()=1",id,key,cashCents)] : []),
        reward(db, id, "first-trade", settings.points.firstTrade),
      ]);
    } catch (error) {
      if (/CHECK constraint/i.test(String(error)))
        throw new Fault(409, side === "buy"
          ? "This buy exceeds your available cash at the execution price. Reduce the quantity."
          : "This sell exceeds your available holdings. Reduce the quantity.");
      throw error;
    }
    return confirm(await receipt());
  }
  if (path === "/api/points/pattern" || path === "/api/points/predict") {
    const s = await snapshot(env, coin, frame);
    if (path.endsWith("pattern")) {
      if (
        !s.ta.latestPattern || s.ta.latestPattern.time !== body.time ||
        !s.ta.latestPattern.names.includes(body.pattern)
      )
        throw new Fault(409, "The pattern has changed.");
      await reward(
        db,
        id,
        `pattern:${coin}:${frame}:${body.time}:${body.pattern}`,
        settings.points.pattern,
      ).run();
    } else {
      if (
        !settings.horizons.includes(body.hours) ||
        !["UP", "DOWN"].includes(body.direction)
      )
        throw new Fault(400, "Invalid prediction.");
      const due =
        Math.ceil((Date.now() + body.hours * 3600000) / 900000) * 900000;
      const r = await q(
        "INSERT OR IGNORE INTO predictions(guest,coin,direction,ai,price,due,horizon) VALUES(?,?,?,?,?,?,?)",
        id,
        coin,
        body.direction,
        s.ai?.sentiment ?? null,
        s.price.price,
        due,
        body.hours,
      ).run();
      if (!r.meta.changes)
        throw new Fault(
          409,
          "You already have an open prediction for this horizon.",
        );
    }
    return { saved: true };
  }
  if (path === "/api/alerts/create") {
    const { metric, op, target } = body;
    if (
      !["price", "rsi"].includes(metric) ||
      !["<", ">"].includes(op) ||
      !Number.isFinite(target) ||
      target <= 0 ||
      (metric === "rsi" && target > 100)
    )
      throw new Fault(400, "Invalid alert threshold.");
    const r = await q(
      "INSERT INTO alerts(guest,coin,frame,metric,op,target) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM alerts WHERE guest=? AND triggered IS NULL)<30",
      id,
      coin,
      frame,
      metric,
      op,
      target,
      id,
    ).run();
    if (!r.meta.changes) throw new Fault(409, "You have 30 active alerts.");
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
  const [
    wallet,
    positions,
    history,
    totals,
    alerts,
    predictions,
    leaderboard,
    points,
    accuracy,
  ] = await Promise.all([
    q("SELECT cash FROM portfolios WHERE guest=?", id).first(),
    all(q("SELECT * FROM positions WHERE guest=? AND units>0", id)),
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
    all(q("SELECT * FROM alerts WHERE guest=? ORDER BY id DESC LIMIT 100", id)),
    all(
      q(
        "SELECT * FROM predictions WHERE guest=? ORDER BY id DESC LIMIT 100",
        id,
      ),
    ),
    all(
      db.prepare(
        "SELECT substr(guest,1,8) AS alias,sum(points) AS points FROM rewards GROUP BY guest ORDER BY points DESC,alias LIMIT 10",
      ),
    ),
    q(
      "SELECT COALESCE(sum(points),0) AS total FROM rewards WHERE guest=?",
      id,
    ).first(),
    q(
      "SELECT 100.0*avg(result=direction) AS pct FROM predictions WHERE guest=? AND result IN ('UP','DOWN','FLAT')",
      id,
    ).first(),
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
    leaderboard,
    accuracy: accuracy.pct,
    points: points.total,
    rank: ranks(points.total),
    streak: guest.streak,
  };
}

export async function evaluate(env, now = Date.now()) {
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
  for (const p of pending) {
    // Settlement uses the candle ending at the precommitted UTC quarter-hour.
    let candle;
    try {
      if (!observations.has(p.coin))
        observations.set(p.coin, series(env, p.coin, "24H"));
      const { candles } = await observations.get(p.coin);
      candle = candles.find((c) => c.time + 900000 === p.due);
    } catch {
      /* Retry a missing settlement observation. */
    }
    if (!candle && now - p.due < 48 * 3600000) {
      await db
        .prepare("UPDATE predictions SET retry_after=? WHERE id=?")
        .bind(now + 600000, p.id)
        .run();
      continue;
    }
    const result = !candle
      ? "VOID"
      : candle.close === p.price
        ? "FLAT"
        : candle.close > p.price
          ? "UP"
          : "DOWN";
    const statements = [
      db
        .prepare(
          "UPDATE predictions SET result=? WHERE id=? AND result IS NULL",
        )
        .bind(result, p.id),
    ];
    if (result === p.direction)
      statements.push(
        reward(
          db,
          p.guest,
          "pick:" + p.id,
          settings.points.correct +
            (p.ai && p.ai !== "NEUTRAL" ? settings.points.beatAI : 0),
        ),
      );
    await db.batch(statements);
  }
  const groups = await all(
    db.prepare(
      "SELECT DISTINCT coin,frame,metric FROM alerts WHERE triggered IS NULL",
    ),
  );
  for (const g of groups) {
    try {
      const value =
        g.metric === "price"
          ? (await quote(env, g.coin)).price
          : indicators((await series(env, g.coin, g.frame)).candles).rsi;
      await db
        .prepare(
          "UPDATE alerts SET triggered=? WHERE triggered IS NULL AND coin=? AND frame=? AND metric=? AND ((op='<' AND ?<target) OR (op='>' AND ?>target))",
        )
        .bind(now, g.coin, g.frame, g.metric, value, value)
        .run();
    } catch {
      /* Unavailable exchange data is retried at the next tick. */
    }
  }
}
