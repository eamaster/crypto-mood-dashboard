import { encryptNotification } from "@block65/webcrypto-web-push";
import { notificationTopics } from "../config/notifications";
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
const deliveryColumns = {
  chat: { enabled: "chat_enabled", cursor: "cursor", retry: "next_attempt" },
  alerts: {
    enabled: "alerts_enabled",
    cursor: "alert_cursor",
    retry: "alert_attempt",
  },
};
async function validatedKeys(keys) {
  try {
    if (
      typeof keys?.auth !== "string" ||
      typeof keys.p256dh !== "string" ||
      !/^[A-Za-z0-9_-]{22}$/.test(keys.auth) ||
      !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh)
    )
      throw new Error();
    const point = Buffer.from(keys.p256dh, "base64url");
    if (point[0] !== 4) throw new Error();
    await crypto.subtle.importKey(
      "raw",
      point,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    return JSON.stringify({ auth: keys.auth, p256dh: keys.p256dh });
  } catch {
    throw new Fault(400, "Refresh this device’s push subscription.");
  }
}
export async function subscriptions(q, env, guest, body, topic) {
  const url = endpointUrl(body.endpoint);
  const { enabled } = deliveryColumns[topic];
  const device = "endpoint=? AND session=?";
  if (body.action === "status") {
    const active =
      url &&
      (await q(
        `SELECT 1 FROM chat_subscriptions WHERE ${device} AND ${enabled}=1`,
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
    await env.DB.batch([
      q(
        `UPDATE chat_subscriptions SET ${enabled}=0 ${topic === "alerts" ? ",push_keys=NULL" : ""} WHERE ${device}`,
        url.href,
        guest.session,
      ),
      q(
        `DELETE FROM chat_subscriptions WHERE ${device} AND chat_enabled=0 AND alerts_enabled=0`,
        url.href,
        guest.session,
      ),
    ]);
    return { active: false };
  }
  if (body.action !== "on")
    throw new Fault(400, "Unknown notification action.");
  if (!env.CHAT_PUSH_JWK)
    throw new Fault(503, "Push notifications are unavailable.");
  const activate =
    topic === "chat"
      ? q(
          `UPDATE chat_subscriptions SET chat_enabled=1, cursor=(SELECT COALESCE(MAX(id),0) FROM chat_messages), next_attempt=0 WHERE ${device} AND chat_enabled=0`,
          url.href,
          guest.session,
        )
      : q(
          `UPDATE chat_subscriptions SET alerts_enabled=1, push_keys=?, alert_attempt=CASE WHEN alerts_enabled=1 THEN alert_attempt ELSE 0 END, alert_cursor=CASE WHEN alerts_enabled=1 THEN alert_cursor ELSE alert_count END WHERE ${device}`,
          await validatedKeys(body.keys),
          url.href,
          guest.session,
        );
  await env.DB.batch([
    q(
      "DELETE FROM chat_subscriptions WHERE (endpoint=? AND session<>?) OR (session=? AND endpoint<>?)",
      url.href,
      guest.session,
      guest.session,
      url.href,
    ),
    q(
      "INSERT OR IGNORE INTO chat_subscriptions(endpoint,guest,session,cursor,chat_enabled) VALUES(?,?,?,0,0)",
      url.href,
      guest.id,
      guest.session,
    ),
    activate,
  ]);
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
      `SELECT * FROM (
        SELECT s.endpoint,s.session,'chat' AS topic,NULL AS keys,s.cursor,s.next_attempt AS retry,
          (SELECT MAX(id) FROM chat_messages WHERE id>s.cursor AND guest<>s.guest AND (thread='' OR thread LIKE m.number||':%' OR thread LIKE '%:'||m.number)) AS latest
        FROM chat_subscriptions s JOIN room_members m ON m.guest=s.guest WHERE s.chat_enabled=1 AND s.next_attempt<=?1
        UNION ALL
        SELECT endpoint,session,'alerts',push_keys,alert_cursor,alert_attempt,alert_count
        FROM chat_subscriptions WHERE alerts_enabled=1 AND alert_count>alert_cursor AND alert_attempt<=?1
      ) WHERE latest>cursor ORDER BY retry,cursor LIMIT ?2`,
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
    const { enabled, cursor, retry } = deliveryColumns[row.topic];
    const guard = `endpoint=? AND session=? AND ${enabled}=1 AND ${cursor}=?`;
    const lease = now + retryMs;
    const claim = await db
      .prepare(
        `UPDATE chat_subscriptions SET ${retry}=? WHERE ${guard} AND ${retry}<=?`,
      )
      .bind(lease, row.endpoint, row.session, row.cursor, now)
      .run();
    if (!claim.meta.changes) continue;
    if (!authorizations.has(url.origin))
      authorizations.set(url.origin, await authorize(url.origin));
    let response;
    try {
      const headers = {
        Authorization: authorizations.get(url.origin),
        TTL: "300",
        Topic: notificationTopics[row.topic].tag,
      };
      let body;
      if (row.topic === "alerts") {
        body = await encryptNotification(
          { endpoint: url.href, keys: JSON.parse(row.keys) },
          new TextEncoder().encode(row.topic),
          { pad: false },
        );
        headers["Content-Encoding"] = "aes128gcm";
        headers["Content-Type"] = "application/octet-stream";
      }
      response = await send(url.href, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(4000),
        headers,
        body,
      });
    } catch (error) {
      console.warn("Push delivery interrupted", row.topic, error.name);
      continue;
    }
    if (response.ok)
      await db
        .prepare(
          `UPDATE chat_subscriptions SET ${cursor}=?,${retry}=0 WHERE ${guard} AND ${retry}=?`,
        )
        .bind(row.latest, row.endpoint, row.session, row.cursor, lease)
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
