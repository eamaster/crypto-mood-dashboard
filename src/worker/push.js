import { Buffer } from "node:buffer";
import { Fault } from "./market";
import { productionOrigin } from "../config/deployment";

const batchSize = 8;
const retryMs = 15 * 60 * 1000;
const encode = (value) => Buffer.from(value).toString("base64url");
function endpointUrl(value) {
  if (typeof value !== "string" || value.length > 4096) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const allowed = [
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
    "push.apple.com",
    "notify.windows.com",
  ];
  return url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hash &&
    allowed.some(
      (host) => url.hostname === host || url.hostname.endsWith("." + host),
    )
    ? url
    : null;
}
function publicKey(jwk) {
  return Buffer.concat([
    Buffer.from([4]),
    Buffer.from(jwk.x, "base64url"),
    Buffer.from(jwk.y, "base64url"),
  ]).toString("base64url");
}
export async function subscriptions(q, env, guest, body) {
  const url = endpointUrl(body.endpoint);
  if (body.action === "status") {
    const active =
      url &&
      (await q(
        "SELECT 1 FROM chat_subscriptions WHERE endpoint=? AND session=?",
        url.href,
        guest.session,
      ).first());
    return {
      active: !!active,
      key: env.CHAT_PUSH_JWK ? publicKey(JSON.parse(env.CHAT_PUSH_JWK)) : null,
    };
  }
  if (!url) throw new Fault(400, "Unsupported push service.");
  if (body.action === "off") {
    await q(
      "DELETE FROM chat_subscriptions WHERE session=? AND endpoint=?",
      guest.session,
      url.href,
    ).run();
    return { active: false };
  }
  if (body.action !== "on")
    throw new Fault(400, "Unknown notification action.");
  if (!env.CHAT_PUSH_JWK) throw new Fault(503, "Chat push is not configured.");
  await q(
    `INSERT OR REPLACE INTO chat_subscriptions(endpoint,guest,session,cursor)
    VALUES(?,?,?,(SELECT COALESCE(MAX(id),0) FROM chat_messages))
    ON CONFLICT(endpoint) DO UPDATE SET guest=excluded.guest,session=excluded.session,cursor=excluded.cursor,next_attempt=0`,
    url.href,
    guest.id,
    guest.session,
  ).run();
  return { active: true };
}

export async function deliverNotifications(env, now, send = fetch) {
  if (!env.CHAT_PUSH_JWK) return;
  const db = env.DB;
  await db
    .prepare(
      `DELETE FROM chat_subscriptions WHERE NOT EXISTS
    (SELECT 1 FROM guests WHERE id=chat_subscriptions.guest AND session=chat_subscriptions.session)
    AND NOT EXISTS (SELECT 1 FROM device_sessions WHERE guest=chat_subscriptions.guest AND token=chat_subscriptions.session AND expires>?)`,
    )
    .bind(now)
    .run();
  const { results } = await db
    .prepare(
      `SELECT s.*, (SELECT MAX(id) FROM chat_messages WHERE id>s.cursor AND guest<>s.guest AND (thread='' OR thread LIKE m.number||':%' OR thread LIKE '%:'||m.number)) AS latest
    FROM chat_subscriptions s JOIN room_members m ON m.guest=s.guest WHERE s.next_attempt<=? AND latest IS NOT NULL ORDER BY s.next_attempt,s.cursor LIMIT ?`,
    )
    .bind(now, batchSize)
    .all();
  if (!results.length) return;
  const jwk = JSON.parse(env.CHAT_PUSH_JWK);
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const authorizations = new Map();
  async function authorize(origin) {
    const claims = {
      aud: origin,
      exp: Math.floor(now / 1000) + 3600,
      sub: productionOrigin,
    };
    const data =
      encode(JSON.stringify({ typ: "JWT", alg: "ES256" })) +
      "." +
      encode(JSON.stringify(claims));
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      new TextEncoder().encode(data),
    );
    return (
      "vapid t=" + data + "." + encode(signature) + ", k=" + publicKey(jwk)
    );
  }
  for (const row of results) {
    const url = endpointUrl(row.endpoint);
    if (!url) continue;
    // Claim before delivery so overlapping schedules cannot send the same batch.
    const claim = await db
      .prepare(
        "UPDATE chat_subscriptions SET next_attempt=? WHERE endpoint=? AND session=? AND cursor=? AND next_attempt<=?",
      )
      .bind(now + retryMs, row.endpoint, row.session, row.cursor, now)
      .run();
    if (!claim.meta.changes) continue;
    if (!authorizations.has(url.origin))
      authorizations.set(url.origin, await authorize(url.origin));
    let response;
    try {
      response = await send(url.href, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(4000),
        headers: {
          Authorization: authorizations.get(url.origin),
          TTL: "300",
          Topic: "community-chat",
        },
      });
    } catch {
      continue;
    }
    if (response.ok)
      await db
        .prepare(
          "UPDATE chat_subscriptions SET cursor=?,next_attempt=0 WHERE endpoint=? AND session=? AND cursor=?",
        )
        .bind(row.latest, row.endpoint, row.session, row.cursor)
        .run();
    else if ([404, 410].includes(response.status))
      await db
        .prepare(
          "DELETE FROM chat_subscriptions WHERE endpoint=? AND session=?",
        )
        .bind(row.endpoint, row.session)
        .run();
  }
}
