import { community } from "../config/community";
import { Fault } from "./market";

export async function room(q, guest, body, post) {
  if (post) {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (
      !text ||
      text.length > community.messageLimit ||
      typeof body.key !== "string" ||
      !/^[a-f0-9-]{36}$/.test(body.key)
    )
      throw new Fault(400, "Enter a message within the character limit.");
    const now = Date.now();
    await q(
      `INSERT OR IGNORE INTO chat_messages(guest,nonce,message,created)
      SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE guest=? AND created>?)`,
      guest.id,
      body.key,
      text,
      now,
      guest.id,
      now - community.cooldownMs,
    ).run();
    const saved = await q(
      "SELECT message FROM chat_messages WHERE guest=? AND nonce=?",
      guest.id,
      body.key,
    ).first();
    if (!saved)
      throw new Fault(429, "Give others a moment before posting again.");
    if (saved.message !== text)
      throw new Fault(409, "This message was already sent.");
  }
  const rows = await q(
    `SELECT id, substr(guest,1,8) AS alias, guest=? AS mine, message, created
    FROM chat_messages ORDER BY id DESC LIMIT ?`,
    guest.id,
    community.recentMessages,
  ).all();
  return rows.results.reverse();
}
