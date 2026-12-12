import { Buffer } from "node:buffer";
import { scrypt, timingSafeEqual } from "node:crypto";
import { community } from "../config/community";
import { Fault } from "./market";

import { countRequest } from "./request-window";

const uuid = () => crypto.randomUUID();
const encoder = new TextEncoder();
export async function hash(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
const sessionSeconds = 365 * 24 * 60 * 60;
const cookie = (value, age = sessionSeconds) => ({
  "Set-Cookie": `__Host-mood=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`,
});
export const sessionResult = (data, session) =>
  Response.json(data, { headers: cookie(session) });

function derive(password, salt) {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 32, { N: 16384, r: 8, p: 5 }, (err, bytes) =>
      err ? reject(err) : resolve(bytes),
    ),
  );
}
async function encodePassword(password) {
  if (
    typeof password !== "string" ||
    password.length < community.passwordMin ||
    password.length > community.passwordMax
  )
    throw new Fault(
      400,
      `Use a password of ${community.passwordMin}–${community.passwordMax} characters.`,
    );
  const salt = uuid();
  return ["scrypt1", salt, (await derive(password, salt)).toString("hex")].join(
    "$",
  );
}
async function throttle(db, key) {
  if (
    (await countRequest(db, "auth:" + (await hash(key)))) >
    community.authAttemptsPerMinute
  )
    throw new Fault(429, "Too many attempts. Try again next minute.");
}
export async function identity(db, request, path, body, guest) {
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  const session = uuid(),
    sessionHash = await hash(session);
  const username =
    typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  if (path.endsWith("/logout")) {
    if (guest)
      await db.batch([
        q("DELETE FROM chat_subscriptions WHERE session=?", guest.session),
        q("DELETE FROM device_sessions WHERE token=?", guest.session),
        q("UPDATE guests SET session=? WHERE session=?", sessionHash, guest.session),
      ]);
    return Response.json({ signedOut: true }, { headers: cookie("", 0) });
  }
  await throttle(
    db,
    "ip:" + (request.headers.get("CF-Connecting-IP") || "local"),
  );
  if (path.endsWith("/restore")) {
    if (typeof body.code !== "string" || body.code.length !== 36)
      throw new Fault(400, "Enter your recovery code.");
    const oldCode = await hash(body.code);
    const row = await q(
      "SELECT username FROM guests WHERE recovery=?",
      oldCode,
    ).first();
    if (!row) throw new Fault(403, "Recovery code was not recognized.");
    const passwordHash = row.username
      ? await encodePassword(body.password)
      : null;
    const recovery = uuid();
    const updated = await q(
      "UPDATE guests SET session=?, recovery=?, password_hash=? WHERE recovery=? AND username IS ? RETURNING username",
      sessionHash,
      await hash(recovery),
      passwordHash,
      oldCode,
      row.username,
    ).first();
    if (!updated) throw new Fault(409, "Recovery code has changed.");
    return sessionResult({ username: updated.username, recovery }, session);
  }
  if (path.endsWith("/save")) {
    if (!guest) throw new Fault(401, "Start as Guest first.");
    if (!new RegExp("^" + community.usernamePattern + "$").test(username))
      throw new Fault(
        400,
        "Use 3–32 letters, numbers or underscores for your username.",
      );
    const passwordHash = await encodePassword(body.password);
    const recovery = uuid();
    const changed = await q(
      "UPDATE OR IGNORE guests SET username=?, password_hash=?, session=?, recovery=? WHERE session=? AND username IS NULL RETURNING id",
      username,
      passwordHash,
      sessionHash,
      await hash(recovery),
      guest.session,
    ).first();
    if (!changed)
      throw new Fault(
        409,
        "Could not save this username. Check your session or choose another name.",
      );
    return sessionResult({ username, recovery }, session);
  }
  const invalid = () =>
    new Fault(401, "Username or password was not recognized.");
  if (
    typeof body.password !== "string" ||
    body.password.length > community.passwordMax
  )
    throw invalid();
  await throttle(db, "name:" + username);
  const row = await q(
    "SELECT password_hash FROM guests WHERE username=?",
    username,
  ).first();
  const [format, salt, digest] = row?.password_hash?.split("$") ?? [];
  const candidate = await derive(body.password, salt || "unregistered-account");
  if (
    format !== "scrypt1" ||
    !digest ||
    !timingSafeEqual(candidate, Buffer.from(digest, "hex"))
  )
    throw invalid();
  const changed = await q(
    `INSERT INTO device_sessions(token,guest,expires)
     SELECT ?,id,? FROM guests WHERE username=? AND password_hash=? RETURNING guest`,
    sessionHash, Date.now() + sessionSeconds * 1000,
    username,
    row.password_hash,
  ).first();
  if (!changed) throw invalid();
  return sessionResult({ username }, session);
}
