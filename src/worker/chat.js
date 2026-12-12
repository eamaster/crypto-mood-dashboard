import { community } from "../config/community";
import { SUPPORTED_COINS } from "../config/constants";
import { Fault } from "./market";

import { spaces, spaceThread } from "./spaces";
import { spaceRoutes } from "../config/spaces";

export async function room(q, guest, body, path, url) {
  const self = guest.memberId;
  if (Object.values(spaceRoutes).includes(path)) return spaces(q,self,path,body,url);
  if (path === "/api/chat/member") {
    const name = (url.searchParams.get("handle") || "")
      .trim()
      .replace(/^@/, "");
    const peer = await q(
      "SELECT member AS id,handle FROM chat_handles WHERE handle=? AND member<>?",
      name,
      self,
    ).first();
    if (!peer) throw new Fault(404, "No other member has that public ID.");
    return peer;
  }
  if (path === "/api/chat/inbox") {
    // Only threads that include the authenticated participant enter this projection.
    const rows = await q(
      `WITH recent AS (
      SELECT thread,MAX(id) AS latest FROM chat_messages WHERE thread LIKE ? OR thread LIKE ? GROUP BY thread
      ORDER BY latest DESC LIMIT ?)
      SELECT h.member AS id,h.handle,c.message AS preview FROM recent
      JOIN chat_messages c ON c.id=recent.latest
      JOIN chat_handles h ON h.member=CAST(CASE WHEN recent.thread LIKE ? THEN substr(recent.thread,instr(recent.thread,':')+1)
        ELSE substr(recent.thread,1,instr(recent.thread,':')-1) END AS INTEGER)
      ORDER BY recent.latest DESC`,
      self + ":%",
      "%:" + self,
      community.recentMessages,
      self + ":%",
    ).all();
    return rows.results;
  }
  const address = body.peer ?? url.searchParams.get("peer");
  let thread = "";
  const space = body.space ?? url.searchParams.get("space");
  if (space != null && address != null) throw new Fault(400,"Select one conversation.");
  if (space != null) thread = await spaceThread(q,self,space,path !== "/api/chat");
  if (address != null) {
    const peer =
      typeof address === "number" || /^\d+$/.test(address)
        ? await q(
            "SELECT member FROM chat_handles WHERE member=?",
            address,
          ).first()
        : await q(
            "SELECT member FROM chat_handles WHERE handle=?",
            String(address).trim().replace(/^@/, ""),
          ).first();
    if (!peer || peer.member === self)
      throw new Fault(400, "Choose another member’s public @ID.");
    thread = [self, peer.member].sort((a, b) => a - b).join(":");
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (
    ["/api/chat/send", "/api/chat/edit"].includes(path) &&
    (!text || text.length > community.messageLimit)
  )
    throw new Fault(400, "Enter a message within the character limit.");
  if (path === "/api/chat/edit" || path === "/api/chat/delete") {
    if (
      !Number.isSafeInteger(body.id) ||
      !Number.isSafeInteger(body.revision ?? 0)
    )
      throw new Fault(400, "Invalid message revision.");
    const changed = path.endsWith("/edit")
      ? await q(
          "UPDATE chat_messages SET message=?,edited=edited+1 WHERE id=? AND guest=? AND thread=? AND edited=? RETURNING id",
          text,
          body.id,
          guest.id,
          thread,
          body.revision ?? 0,
        ).first()
      : await q(
          "DELETE FROM chat_messages WHERE id=? AND guest=? AND thread=? AND edited=? RETURNING id",
          body.id,
          guest.id,
          thread,
          body.revision ?? 0,
        ).first();
    if (!changed)
      throw new Fault(
        409,
        "Message unavailable or changed. Refresh the conversation.",
      );
  }
  if (path === "/api/chat/send") {
    const parent = body.replyTo ?? null,
      asset = body.asset ?? null;
    if (
      typeof body.key !== "string" ||
      !/^[a-f0-9-]{36}$/.test(body.key) ||
      (parent !== null && (!Number.isSafeInteger(parent) || parent < 1)) ||
      (asset !== null && !Object.hasOwn(SUPPORTED_COINS, asset))
    )
      throw new Fault(400, "Invalid message.");
    const now = Date.now();
    await q(
      `INSERT OR IGNORE INTO chat_messages(guest,nonce,message,created,reply_to,thread,asset)
      SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE guest=?1 AND created>?)
      AND (?5 IS NULL OR EXISTS (SELECT 1 FROM chat_messages WHERE id=?5 AND thread=?6))`,
      guest.id,
      body.key,
      text,
      now,
      parent,
      thread,
      asset,
      now - community.cooldownMs,
    ).run();
    const saved = await q(
      "SELECT message,reply_to,thread,asset FROM chat_messages WHERE guest=? AND nonce=?",
      guest.id,
      body.key,
    ).first();
    if (!saved) {
      if (
        parent !== null &&
        !(await q(
          "SELECT id FROM chat_messages WHERE id=? AND thread=?",
          parent,
          thread,
        ).first())
      )
        throw new Fault(409, "The original message is no longer available.");
      throw new Fault(429, "Give others a moment before posting again.");
    }
    if (
      saved.message !== text ||
      saved.reply_to !== parent ||
      saved.thread !== thread ||
      saved.asset !== asset
    )
      throw new Fault(409, "This message was already sent.");
  }
  const rows = await q(
    `SELECT c.id,c.message,c.created,c.edited,c.asset,substr(c.guest,1,8) AS alias,c.guest=? AS mine,m.number AS memberId,
    h.handle,ph.handle AS replyHandle,p.id AS replyId,p.message AS replyText,pm.number AS replyMember
    FROM chat_messages c JOIN room_members m ON m.guest=c.guest JOIN chat_handles h ON h.member=m.number
    LEFT JOIN chat_messages p ON p.id=c.reply_to AND p.thread=c.thread LEFT JOIN room_members pm ON pm.guest=p.guest
    LEFT JOIN chat_handles ph ON ph.member=pm.number WHERE c.thread=? ORDER BY c.id DESC LIMIT ?`,
    guest.id,
    thread,
    community.recentMessages,
  ).all();
  return rows.results.reverse();
}
