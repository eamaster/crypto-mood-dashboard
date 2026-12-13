import { displayLevel } from "../core/market-guide";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 8,
});
export const priceLabel = (value) =>
  Number.isFinite(value) ? usd.format(displayLevel(value)) : "Unavailable";

const localTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const timeLabel = (value) => localTime.format(new Date(value));
