import { practice } from "../config/practice";
export const unitsPerCoin = 100_000_000;
export function fillCosts(side, quantity, price) {
  const value = quantity * price * 100;
  const gross = side === "buy" ? Math.ceil(value) : Math.floor(value);
  const fee = Math.ceil((gross * practice.feeBps) / 10000);
  return { fee, amount: side === "buy" ? gross + fee : gross - fee };
}
export const orderCents = (side, quantity, price) =>
  fillCosts(side, quantity, price).amount;

// Find the largest affordable buy or smallest sell covering the requested net proceeds.
export function quantityForCash(side, cents, price) {
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    !Number.isFinite(price) ||
    price <= 0
  )
    return 0;
  let low = 0,
    high = Math.min(
      Number.MAX_SAFE_INTEGER,
      Math.ceil((((cents + 2) * 2) / (price * 100)) * unitsPerCoin) + 1,
    );
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    const amount = orderCents(side, mid / unitsPerCoin, price);
    if (side === "buy" ? amount <= cents : amount < cents) low = mid + 1;
    else high = mid;
  }
  return (side === "buy" ? Math.max(0, low - 1) : low) / unitsPerCoin;
}
export const maxBuyQuantity = (cash, price) =>
  quantityForCash("buy", Math.round(cash * 100), price);
