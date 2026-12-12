import { practice } from "../config/practice";
import { Fault } from "./market";

// Enable only in a test deployment with the merchant's sandbox credentials.
export function sandboxPrice(env) {
  const price = Number(env.PRACTICE_PASS_USD_CENTS);
  return env.CRYPTOPAY_TEST_KEY?.startsWith("sk_test_") &&
    Number.isSafeInteger(price) &&
    price > 0
    ? price
    : null;
}
async function provider(env, path, body) {
  const response = await fetch("https://pay.crypto.com/api/payments" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Basic " + btoa(env.CRYPTOPAY_TEST_KEY + ":") },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw new Fault(503, "Test checkout is temporarily unavailable.");
  return response.json();
}
export async function checkout(env, user, origin) {
  const db = env.DB,
    amount = sandboxPrice(env),
    now = Date.now();
  if (!amount) throw new Fault(503, "Sandbox checkout is not configured.");
  const current = await db
    .prepare("SELECT expires FROM practice_access WHERE guest=?")
    .bind(user)
    .first();
  if (current?.expires > now)
    throw new Fault(409, "Your practice pass is active.");
  const id = crypto.randomUUID();
  await db
    .prepare(
      "UPDATE practice_checkouts SET status='abandoned' WHERE guest=? AND status='creating' AND created<?",
    )
    .bind(user, now - 60000)
    .run();
  const insert = await db
    .prepare(
      "INSERT OR IGNORE INTO practice_checkouts VALUES(?,?,?,?,NULL,NULL,'creating',?,0)",
    )
    .bind(id, user, amount, practice.passDays * 86400000, now)
    .run();
  if (!insert.meta.changes) {
    const open = await db
      .prepare(
        "SELECT url FROM practice_checkouts WHERE guest=? AND status='pending'",
      )
      .bind(user)
      .first();
    if (open?.url) return { url: open.url };
    throw new Fault(409, "Checkout is being prepared. Try again shortly.");
  }
  const result = await provider(
    env,
    "",
    new URLSearchParams({
      amount: String(amount),
      currency: "USD",
      order_id: id,
      description: "Paper automation practice pass",
      return_url: origin + "/account",
      cancel_url: origin + "/account",
    }),
  );
  const url = new URL(result.payment_url);
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".crypto.com") ||
    typeof result.id !== "string"
  )
    throw new Fault(502, "Invalid checkout response.");
  const saved = await db
    .prepare(
      "UPDATE practice_checkouts SET provider_id=?,url=?,status='pending' WHERE id=? AND status='creating' RETURNING id",
    )
    .bind(result.id, url.href, id)
    .first();
  if (!saved) throw new Fault(409, "Please reopen checkout.");
  return { url: url.href };
}
export async function settleCheckouts(env, now) {
  if (!sandboxPrice(env)) return;
  const q = (s, ...a) => env.DB.prepare(s).bind(...a);
  const { results } = await q(
    "SELECT * FROM practice_checkouts WHERE status='pending' AND checked<? ORDER BY checked LIMIT 5",
    now,
  ).all();
  for (const row of results) {
    await q(
      "UPDATE practice_checkouts SET checked=? WHERE id=? AND status='pending'",
      now,
      row.id,
    ).run();
    try {
      const p = await provider(env, "/" + encodeURIComponent(row.provider_id));
      if (
        p.id !== row.provider_id ||
        p.order_id !== row.id ||
        p.amount !== row.amount ||
        p.currency !== "USD"
      )
        continue;
      if (p.status === "succeeded")
        await q(
          "UPDATE practice_checkouts SET status='paid',checked=? WHERE id=? AND status='pending'",
          now,
          row.id,
        ).run();
      else if (
        ["expired", "cancelled", "canceled", "failed"].includes(p.status)
      )
        await q(
          "UPDATE practice_checkouts SET status='closed' WHERE id=? AND status='pending'",
          row.id,
        ).run();
    } catch {
      console.warn("Sandbox checkout verification deferred");
    }
  }
}
