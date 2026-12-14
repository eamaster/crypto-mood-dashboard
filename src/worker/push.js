import { countRequest } from "./request-window";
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
    const saved = await q(
      `SELECT endpoint FROM chat_subscriptions WHERE session=? AND ${enabled}=1`,
      guest.session,
    ).first();
    return {
      registered: !!saved,
      active: !!saved && saved.endpoint === url?.href,
      key: env.CHAT_PUSH_JWK ? publicKey(JSON.parse(env.CHAT_PUSH_JWK)) : null,
    };
  }
  if (body.action === "off") {
    await env.DB.batch([
      q(
        `UPDATE chat_subscriptions SET ${enabled}=0 WHERE session=?`,
        guest.session,
      ),
      q(
        "DELETE FROM chat_subscriptions WHERE session=? AND chat_enabled=0 AND alerts_enabled=0",
        guest.session,
      ),
    ]);
    return { active: false };
  }
  if (!url) throw new Fault(400, "Unsupported push service.");
  if (!env.CHAT_PUSH_JWK)
    throw new Fault(503, "Push notifications are unavailable.");
  if (body.action === "test") {
    const row = await q(
      `SELECT push_keys AS keys FROM chat_subscriptions WHERE ${device} AND ${enabled}=1`,
      url.href,
      guest.session,
    ).first();
    if (!row) throw new Fault(409, "Reconnect notifications on this device.");
    if ((await countRequest(env.DB, "push-test:" + guest.session)) > 3)
      throw new Fault(429, "Try another test in a minute.");
    const keys = await validatedKeys(body.keys);
    if (row.keys !== keys)
      await q(
        `UPDATE chat_subscriptions SET push_keys=? WHERE ${device}`,
        keys,
        url.href,
        guest.session,
      ).run();
    const send = await pushSender(env, Date.now(), fetch);
    const status = await send(url, topic, keys, true);
    if (expired(status)) {
      await forgetDevice(env.DB, url.href, guest.session);
      throw new Fault(
        410,
        "This subscription expired. Enable notifications again.",
      );
    }
    if (!accepted(status))
      throw new Fault(
        502,
        "Push service did not accept the test. Reconnect this device and retry.",
      );
    return { accepted: true };
  }
  if (body.action !== "on")
    throw new Fault(400, "Unknown notification action.");
  // Old chat clients used empty pushes. New ones send keys for both topics.
  const keys =
    topic === "alerts" || body.keys ? await validatedKeys(body.keys) : null;
  const activate =
    topic === "chat"
      ? q(
          `UPDATE chat_subscriptions SET chat_enabled=1, cursor=(SELECT COALESCE(MAX(id),0) FROM chat_messages), next_attempt=0 WHERE ${device} AND chat_enabled=0`,
          url.href,
          guest.session,
        )
      : q(
          `UPDATE chat_subscriptions SET alerts_enabled=1, alert_attempt=CASE WHEN alerts_enabled=1 THEN alert_attempt ELSE 0 END, alert_cursor=CASE WHEN alerts_enabled=1 THEN alert_cursor ELSE alert_count END WHERE ${device}`,
          url.href,
          guest.session,
        );
  await env.DB.batch([
    q(
      "DELETE FROM chat_subscriptions WHERE endpoint=? AND session<>?",
      url.href,
      guest.session,
    ),
    // A browser can rotate its endpoint. Preserve the other opt-in and both cursors.
    q(
      `INSERT INTO chat_subscriptions(endpoint,guest,session,cursor,chat_enabled,push_keys)
      VALUES(?,?,?,0,0,?) ON CONFLICT(session) DO UPDATE SET
      endpoint=excluded.endpoint, push_keys=coalesce(excluded.push_keys,push_keys),
      next_attempt=CASE WHEN endpoint<>excluded.endpoint THEN 0 ELSE next_attempt END,
      alert_attempt=CASE WHEN endpoint<>excluded.endpoint THEN 0 ELSE alert_attempt END`,
      url.href,
      guest.id,
      guest.session,
      keys,
    ),
    activate,
  ]);
  return { active: true };
}

const accepted = (status) => status >= 200 && status < 300;
const expired = (status) => status === 404 || status === 410;
const forgetDevice = (db, endpoint, session) =>
  db
    .prepare("DELETE FROM chat_subscriptions WHERE endpoint=? AND session=?")
    .bind(endpoint, session)
    .run();

async function pushSender(env, now, send) {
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
  return async (url, topic, keys, test = false) => {
    try {
      if (!authorizations.has(url.origin))
        authorizations.set(url.origin, authorize(url.origin));
      const headers = {
        Authorization: await authorizations.get(url.origin),
        TTL: "3600",
        Urgency: test || topic === "alerts" ? "high" : "normal",
        Topic: (test ? "test-" : "") + notificationTopics[topic].tag,
      };
      let body;
      if (keys) {
        body = await encryptNotification(
          { endpoint: url.href, keys: JSON.parse(keys) },
          new TextEncoder().encode((test ? "test:" : "") + topic),
          { pad: false },
        );
        headers["Content-Encoding"] = "aes128gcm";
        headers["Content-Type"] = "application/octet-stream";
      } else if (topic !== "chat") {
        throw new Error("Missing encryption keys");
      }
      const response = await send(url.href, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
        headers,
        body,
      });
      if (!response.ok)
        console.warn("Push service rejected delivery", topic, response.status);
      return response.status;
    } catch (error) {
      console.warn("Push delivery interrupted", topic, error.name);
      return 0;
    }
  };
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
        SELECT s.endpoint,s.session,'chat' AS topic,s.push_keys AS keys,s.cursor,s.next_attempt AS retry,
          (SELECT MAX(c.id) FROM chat_messages c WHERE c.id>s.cursor AND c.guest<>s.guest AND
            (c.thread='' OR c.thread LIKE m.number||':%' OR c.thread LIKE '%:'||m.number
              OR EXISTS (SELECT 1 FROM space_memberships WHERE member=m.number AND space=c.thread)
              OR EXISTS (SELECT 1 FROM chat_spaces WHERE id=c.thread AND owner=m.number))) AS latest
        FROM chat_subscriptions s JOIN room_members m ON m.guest=s.guest WHERE s.chat_enabled=1 AND s.next_attempt<=?1
        UNION ALL
        SELECT endpoint,session,'alerts',push_keys,alert_cursor,alert_attempt,alert_count
        FROM chat_subscriptions WHERE alerts_enabled=1 AND alert_count>alert_cursor AND alert_attempt<=?1
      ) WHERE latest>cursor ORDER BY retry=0,retry,cursor LIMIT ?2`,
    )
    .bind(now, batchSize)
    .all();
  if (!results.length) return;
  const deliver = await pushSender(env, now, send);
  async function dispatch(row) {
    const url = endpointUrl(row.endpoint);
    if (!url) return;
    const { enabled, cursor, retry } = deliveryColumns[row.topic];
    const guard = `endpoint=? AND session=? AND ${enabled}=1 AND ${cursor}=?`;
    const lease = now + retryMs;
    const claim = await db
      .prepare(
        `UPDATE chat_subscriptions SET ${retry}=? WHERE ${guard} AND ${retry}<=?`,
      )
      .bind(lease, row.endpoint, row.session, row.cursor, now)
      .run();
    if (!claim.meta.changes) return;
    const status = await deliver(url, row.topic, row.keys);
    if (accepted(status))
      await db
        .prepare(
          `UPDATE chat_subscriptions SET ${cursor}=?,${retry}=0 WHERE ${guard} AND ${retry}=?`,
        )
        .bind(row.latest, row.endpoint, row.session, row.cursor, lease)
        .run();
    else if (expired(status)) await forgetDevice(db, row.endpoint, row.session);
  }
  // Keep one slow push service from consuming the entire schedule window.
  const concurrency = 4;
  for (let i = 0; i < results.length; i += concurrency)
    await Promise.all(results.slice(i, i + concurrency).map(dispatch));
}
