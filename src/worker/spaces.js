import { newsChannels, spaceRules, spaceRoutes } from "../config/spaces";
import { Fault } from "./market";

export async function spaces(q, member, path, body, url) {
  if (path === spaceRoutes.create) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (
      !title ||
      title.length > spaceRules.nameLength ||
      !["group", "channel"].includes(body.kind)
    )
      throw new Fault(400, "Choose a group or channel and enter a valid name.");
    const created = await q(
      "INSERT OR IGNORE INTO chat_spaces SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM chat_spaces WHERE owner=?4)<? RETURNING id,title,kind",
      "room/" + crypto.randomUUID(),
      title,
      body.kind,
      member,
      spaceRules.owned,
    ).first();
    if (!created)
      throw new Fault(
        409,
        "That name is taken or you have reached your space limit.",
      );
    return { ...created, owned: true, joined: true };
  }
  if (path === spaceRoutes.membership) {
    const { id, join } = body;
    if (typeof id !== "string" || typeof join !== "boolean")
      throw new Fault(400, "Invalid membership.");
    if (!newsChannels.some((s) => s.id === id)) {
      const space = await q(
        "SELECT owner FROM chat_spaces WHERE id=?",
        id,
      ).first();
      if (!space) throw new Fault(404, "Space unavailable.");
      if (space.owner === member) throw new Fault(409, "You own this space.");
    }
    if (join)
      await q(
        "INSERT OR IGNORE INTO space_memberships VALUES(?,?)",
        member,
        id,
      ).run();
    else
      await q(
        "DELETE FROM space_memberships WHERE member=? AND space=?",
        member,
        id,
      ).run();
    return { joined: join };
  }
  const after = url.searchParams.get("after") || "";
  const { results } = await q(
    `SELECT id,title,kind,owner=?1 AS owned, owner=?1 OR EXISTS(
       SELECT 1 FROM space_memberships WHERE member=?1 AND space=id) AS joined
     FROM chat_spaces WHERE title>?2 AND (?4=0 OR joined) ORDER BY title LIMIT ?3`,
    member,
    after,
    spaceRules.page + 1,
    Number(url.searchParams.get("joined") === "1"),
  ).all();
  const { results: following } = await q(
    "SELECT space FROM space_memberships WHERE member=? AND space LIKE 'news/%'",
    member,
  ).all();
  const subs = new Set(following.map((row) => row.space));
  return {
    rooms: results.slice(0, spaceRules.page),
    next:
      results.length > spaceRules.page
        ? results[spaceRules.page - 1].title
        : null,
    feeds: newsChannels.map((s) => ({ ...s, joined: subs.has(s.id) })),
  };
}

export async function spaceThread(q, member, id, writing) {
  if (typeof id !== "string") throw new Fault(400, "Invalid space.");
  const row = await q(
    `SELECT kind,owner FROM chat_spaces WHERE id=?1 AND
    (owner=?2 OR EXISTS(SELECT 1 FROM space_memberships WHERE space=?1 AND member=?2))`,
    id,
    member,
  ).first();
  if (!row) throw new Fault(403, "Join this space to open it.");
  if (writing && row.kind === "channel" && row.owner !== member)
    throw new Fault(403, "Only the channel owner can publish.");
  return id;
}
