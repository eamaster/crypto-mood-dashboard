import { Fault, quote } from "./market";
import { settings } from "../config/constants";
import { unitsPerCoin, quantityForCash, fillCosts } from "../core/orders";
export const reward = (db, id, event, points) =>
  db
    .prepare("INSERT OR IGNORE INTO rewards VALUES(?,?,?)")
    .bind(id, event, points);

export async function book(db, env, id, coin, body, tick = null, rule = null) {
  const q = (sql, ...args) => db.prepare(sql).bind(...args);
  const { side, key, cashCents } = body;
  const cashOrder = cashCents !== undefined;
  if (
    !["buy", "sell"].includes(side) ||
    typeof key !== "string" ||
    !/^[0-9a-f-]{36}$/.test(key) ||
    (cashOrder
      ? body.quantity !== undefined ||
        !Number.isSafeInteger(cashCents) ||
        cashCents <= 0
      : !Number.isFinite(body.quantity) || body.quantity <= 0)
  )
    throw new Fault(400, "Enter a positive cash amount or coin quantity.");
  const receipt = () =>
    q(
      "SELECT t.*,b.cents FROM trades t LEFT JOIN trade_budgets b USING(guest,id) WHERE t.guest=? AND t.id=?",
      id,
      key,
    ).first();
  function confirm(row) {
    if (
      !row ||
      row.coin !== coin ||
      row.side !== side ||
      row.cents !== (cashCents ?? null) ||
      (!cashOrder && row.units / unitsPerCoin !== body.quantity)
    )
      throw new Fault(409, "Order key already used.");
    return {
      booked: true,
      quantity: row.units / unitsPerCoin,
      amount: row.amount / 100,
    };
  }
  const existing = await receipt();
  if (existing) return confirm(existing);
  const { price } = tick ?? (await quote(env, coin));
  const quantity = cashOrder
    ? quantityForCash(side, cashCents, price)
    : body.quantity;
  const units = Math.round(quantity * unitsPerCoin);
  if (!Number.isSafeInteger(units) || units / unitsPerCoin !== quantity)
    throw new Fault(
      400,
      "Use up to eight decimal places within the supported order range.",
    );
  const { amount, fee } = fillCosts(side, quantity, price);
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Fault(400, "Order must be worth at least one cent.");
  // Cost basis is read inside the write transaction. CHECK constraints roll back oversells and overdrafts.
  try {
    await db.batch([
      q(
        `INSERT INTO trades(guest,id,coin,side,units,price,amount,basis,created,fee,automated) SELECT ?,?,?,?,?,?,?,CASE WHEN ?='sell' THEN COALESCE(
        (SELECT round(basis * (1.0 * ? / units)) FROM positions WHERE guest=? AND coin=?),0) ELSE ? END,?,?,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM practice_rules r JOIN practice_access a USING(guest) WHERE r.guest=? AND r.revision=? AND r.state='armed' AND min(a.expires,r.deadline)>?)
        ON CONFLICT(guest,id) DO NOTHING`,
        id,
        key,
        coin,
        side,
        units,
        price,
        amount,
        side,
        units,
        id,
        coin,
        amount,
        Date.now(),
        fee,
        Number(!!rule),
        rule,
        id,
        rule,
        Date.now(),
      ),
      ...(cashOrder
        ? [
            q(
              "INSERT INTO trade_budgets SELECT ?,?,? WHERE changes()=1",
              id,
              key,
              cashCents,
            ),
          ]
        : []),
      ...(rule
        ? [
            q(
              "UPDATE practice_rules SET state='filled' WHERE guest=? AND revision=? AND EXISTS (SELECT 1 FROM trades WHERE guest=? AND id=?)",
              id,
              rule,
              id,
              key,
            ),
          ]
        : [reward(db, id, "first-trade", settings.points.firstTrade)]),
    ]);
  } catch (error) {
    if (/CHECK constraint/i.test(String(error)))
      throw new Fault(
        409,
        side === "buy"
          ? "This buy exceeds your available cash at the execution price. Reduce the quantity."
          : "This sell exceeds your available holdings. Reduce the quantity.",
      );
    throw error;
  }
  return confirm(await receipt());
}
