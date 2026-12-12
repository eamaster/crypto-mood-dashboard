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
    const parent = body.replyTo ?? null;
    if (parent !== null && (!Number.isSafeInteger(parent) || parent < 1))
      throw new Fault(400, "Invalid reply target.");
    const now = Date.now();
    await q(
      `INSERT OR IGNORE INTO chat_messages(guest,nonce,message,created,reply_to)
      SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE guest=? AND created>?)
        AND (?5 IS NULL OR EXISTS (SELECT 1 FROM chat_messages WHERE id=?5))`,
      guest.id,
      body.key,
      text,
      now,
      parent,
      guest.id,
      now - community.cooldownMs,
    ).run();
    const saved = await q(
      "SELECT message,reply_to FROM chat_messages WHERE guest=? AND nonce=?",
      guest.id,
      body.key,
    ).first();
    if (!saved) {
      if (
        parent !== null &&
        !(await q("SELECT id FROM chat_messages WHERE id=?", parent).first())
      )
        throw new Fault(409, "The original message is no longer available.");
      throw new Fault(429, "Give others a moment before posting again.");
    }
    if (saved.message !== text || saved.reply_to !== parent)
      throw new Fault(409, "This message was already sent.");
  }
  const rows = await q(
    `SELECT c.id,c.message,c.created,substr(c.guest,1,8) AS alias,c.guest=? AS mine,m.number AS memberId,
            h.handle,ph.handle AS replyHandle,p.id AS replyId,p.message AS replyText,pm.number AS replyMember
     FROM chat_messages c JOIN room_members m ON m.guest=c.guest
     JOIN chat_handles h ON h.member=m.number
     LEFT JOIN chat_messages p ON p.id=c.reply_to
     LEFT JOIN room_members pm ON pm.guest=p.guest
     LEFT JOIN chat_handles ph ON ph.member=pm.number
     ORDER BY c.id DESC LIMIT ?`,
    guest.id,
    community.recentMessages,
  ).all();
  return rows.results.reverse();
}
