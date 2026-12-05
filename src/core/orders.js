export const unitsPerCoin = 100_000_000;

export function orderCents(side, quantity, price) {
  const cents = quantity * price * 100;
  return side === "buy" ? Math.ceil(cents) : Math.floor(cents);
}

export function maxBuyQuantity(cash, price) {
  if (!(price > 0) || !(cash > 0)) return 0;
  const cents = Math.round(cash * 100);
  const units = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(cents / (price * 100) * unitsPerCoin));
  const quantity = units / unitsPerCoin;
  return orderCents("buy", quantity, price) > cents ? (units - 1) / unitsPerCoin : quantity;
}
