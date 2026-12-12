import { practice } from "../config/practice";
import { SUPPORTED_COINS } from "../config/constants";
import { quote, Fault } from "./market";
import { book } from "./book";
import { checkout, sandboxPrice } from "./checkout";
export async function practiceAccount(env, user, path, body, origin) {
  const db = env.DB;
  if (!user.username)
    throw new Fault(403, "Save your account to use these features.");
  const id = user.id,
    now = Date.now(),
    q = (s, ...a) => db.prepare(s).bind(...a);
  if (path.endsWith("/checkout")) return checkout(env, id, origin);
  if (path.endsWith("/profile")) {
    const { name, country, avatar } = body;
    if (
      typeof name !== "string" ||
      name.length > practice.nameLength ||
      typeof country !== "string" ||
      (country && !/^[A-Z]{2}$/.test(country)) ||
      typeof avatar !== "string" ||
      avatar.length > 4 * Math.ceil(practice.avatarBytes / 3) ||
      (avatar && !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(avatar))
    )
      throw new Fault(
        400,
        "Check your profile fields or select a smaller image.",
      );
    await q(
      "INSERT INTO practice_profiles VALUES(?,?,?,?) ON CONFLICT(guest) DO UPDATE SET full_name=excluded.full_name,country=excluded.country,avatar=excluded.avatar",
      id,
      name.trim(),
      country,
      avatar,
    ).run();
  }
  if (path.endsWith("/redeem")) {
    const row = await q(
      `INSERT INTO practice_access SELECT ?1,?2,?3 WHERE
      (SELECT coalesce(sum(points),0) FROM rewards WHERE guest=?1)>=?2+coalesce((SELECT spent FROM practice_access WHERE guest=?1),0)
      ON CONFLICT(guest) DO UPDATE SET spent=spent+excluded.spent,expires=excluded.expires WHERE expires<=?4 RETURNING expires`,
      id,
      practice.passPoints,
      now + practice.passDays * 86400000,
      now,
    ).first();
    if (!row)
      throw new Fault(
        409,
        "An active pass or insufficient points prevented redemption.",
      );
  }
  if (path.endsWith("/rule")) {
    if (body.stop === true)
      await q(
        "UPDATE practice_rules SET state='stopped' WHERE guest=? AND state='armed'",
        id,
      ).run();
    else {
      const { coin, side, threshold, cents } = body;
      if (
        !Object.hasOwn(SUPPORTED_COINS, coin) ||
        !["buy", "sell"].includes(side) ||
        !Number.isFinite(threshold) ||
        threshold <= 0 ||
        !Number.isSafeInteger(cents) ||
        cents < practice.minBotCents ||
        cents > practice.maxBotCash * 100
      )
        throw new Fault(
          400,
          "Check the asset, trigger price and paper order value.",
        );
      const row = await q(
        `INSERT INTO practice_rules SELECT ?1,?2,?3,?4,?5,?6,'armed',0,expires FROM practice_access WHERE guest=?1 AND expires>?7
        ON CONFLICT(guest) DO UPDATE SET revision=excluded.revision,coin=excluded.coin,side=excluded.side,threshold=excluded.threshold,cents=excluded.cents,state='armed',checked=0,deadline=excluded.deadline WHERE practice_rules.state<>'armed' OR practice_rules.deadline<=?7 RETURNING revision`,
        id,
        crypto.randomUUID(),
        coin,
        side,
        threshold,
        cents,
        now,
      ).first();
      if (!row) {
        const pass = await q("SELECT 1 FROM practice_access WHERE guest=? AND expires>?",id,now).first();
        if (pass) throw new Fault(409, "A rule is already armed. Refresh to see it.");
        throw new Fault(403, "An active practice pass is required.");
      }
    }
  }
  const [profile, access, earned, rule] = await Promise.all([
    q(
      "SELECT full_name AS name,country,avatar FROM practice_profiles WHERE guest=?",
      id,
    ).first(),
    q("SELECT spent,expires FROM practice_access WHERE guest=?", id).first(),
    q(
      "SELECT coalesce(sum(points),0) AS total FROM rewards WHERE guest=?",
      id,
    ).first(),
    q(
      "SELECT coin,side,threshold,cents,state FROM practice_rules WHERE guest=?",
      id,
    ).first(),
  ]);
  return {
    checkoutPrice: sandboxPrice(env),
    profile: profile ?? { name: "", country: "", avatar: "" },
    available: earned.total - (access?.spent ?? 0),
    expires: access?.expires ?? 0,
    rule,
  };
}
export async function runRules(env, now) {
  const db = env.DB,
    q = (s, ...a) => db.prepare(s).bind(...a);
  await q(
    "UPDATE practice_rules SET state='expired' WHERE state='armed' AND deadline<=?",
    now,
  ).run();
  const rows = await q(
    "SELECT * FROM practice_rules WHERE state='armed' AND checked<? ORDER BY checked LIMIT ?",
    now,
    practice.botBatch,
  ).all();
  const quotes = new Map();
  for (const r of rows.results) {
    const claim = await q(
      "UPDATE practice_rules SET checked=? WHERE guest=? AND revision=? AND state='armed' AND checked<? RETURNING guest",
      now,
      r.guest,
      r.revision,
      now,
    ).first();
    if (!claim) continue;
    try {
      if (!quotes.has(r.coin)) quotes.set(r.coin, quote(env, r.coin));
      const tick = await quotes.get(r.coin);
      if (
        r.side === "buy" ? tick.price <= r.threshold : tick.price >= r.threshold
      )
        await book(
          db,
          env,
          r.guest,
          r.coin,
          { side: r.side, key: r.revision, cashCents: r.cents },
          tick,
          r.revision,
        );
    } catch (e) {
      if (e.status === 409 || e.status === 400)
        await q(
          "UPDATE practice_rules SET state='unfilled' WHERE guest=? AND revision=? AND state='armed'",
          r.guest,
          r.revision,
        ).run();
      else console.warn("Paper rule quote or execution unavailable", r.coin);
    }
  }
}
