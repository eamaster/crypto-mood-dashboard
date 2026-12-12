export const unitsPerCoin = 100_000_000;

export function orderCents(side, quantity, price) {
  const cents = quantity * price * 100;
  return side === "buy" ? Math.ceil(cents) : Math.floor(cents);
}

export function maxBuyQuantity(cash, price) {
  if (!(price > 0) || !(cash > 0)) return 0;
  const cents = Math.round(cash * 100);
  const units = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.floor((cents / (price * 100)) * unitsPerCoin),
  );
  const quantity = units / unitsPerCoin;
  return orderCents("buy", quantity, price) > cents
    ? (units - 1) / unitsPerCoin
    : quantity;
}

// Convert a cash-denominated instruction at the same quote used to book the fill.
export function quantityForCash(side, cents, price) {
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    !Number.isFinite(price) ||
    price <= 0
  )
    return 0;
  if (side === "buy") return maxBuyQuantity(cents / 100, price);
  let units = Math.ceil((cents / (price * 100)) * unitsPerCoin);
  if (orderCents(side, units / unitsPerCoin, price) < cents) units++;
  return Number.isSafeInteger(units) ? units / unitsPerCoin : 0;
}
