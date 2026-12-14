import { settings } from "../config/constants";
import { predictionPoints } from "../core/quest";

export const utcDay = () => new Date().toISOString().slice(0, 10);
const positiveEvent = (date) => "positive-roi:" + date;
export const reward = (db, id, event, points) =>
  db
    .prepare("INSERT OR IGNORE INTO rewards(guest,event,points) VALUES(?,?,?)")
    .bind(id, event, points);

export async function pointBalance(q, id, date = utcDay()) {
  const row = await q(
    `SELECT g.streak,g.last_day AS lastDay,
      coalesce(a.spent,0) AS spentPoints, coalesce(a.expires,0) AS passExpires,
      (SELECT coalesce(sum(points),0) FROM rewards WHERE guest=g.id) AS points,
      EXISTS(SELECT 1 FROM rewards WHERE guest=g.id AND event=?2) AS positiveToday
      FROM guests g LEFT JOIN practice_access a ON g.id=a.guest WHERE g.id=?1`,
    id,
    positiveEvent(date),
  ).first();
  return {
    ...row,
    availablePoints: row.points - row.spentPoints,
    rank:
      row.points >= 100
        ? "Alpha Strategist"
        : row.points >= 25
          ? "Pattern Scout"
          : "Novice Analyst",
  };
}

export async function checkIn(db, q, id, equity) {
  const date = utcDay();
  const entries = [
    q(
      `UPDATE guests SET streak=CASE WHEN last_day=date(?1,'-1 day') THEN streak+1 ELSE 1 END,
        last_day=?1 WHERE id=?2 AND (last_day IS NULL OR last_day<?1)`,
      date,
      id,
    ),
    reward(db, id, "checkin:" + date, settings.points.checkin),
  ];
  if (equity > settings.startingCash)
    entries.push(
      reward(db, id, positiveEvent(date), settings.points.positiveROI),
    );
  await db.batch(entries);
  return { checkedIn: true, ...(await pointBalance(q, id, date)) };
}

// Use the stored result as the authority even if two scheduled runs overlap.
// Batch each update with its award, so a retry cannot credit a different outcome.
export function settlePick(db, pick, result) {
  const statements = [
    db
      .prepare("UPDATE predictions SET result=? WHERE id=? AND result IS NULL")
      .bind(result, pick.id),
  ];
  const credit = predictionPoints({ ...pick, result });
  if (credit)
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO rewards(guest,event,points)
      SELECT guest,'pick:'||id,? FROM predictions WHERE id=? AND result=direction`,
        )
        .bind(credit, pick.id),
    );
  return statements;
}
