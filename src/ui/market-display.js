export { priceLabel } from "../core/market-guide";

const localTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const timeLabel = (value) => localTime.format(new Date(value));
