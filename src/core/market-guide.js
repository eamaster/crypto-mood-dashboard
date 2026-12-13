import { orderCents } from "./orders";
import { practice } from "../config/practice";
import { settings } from "../config/constants";

// Keep at least cent precision and extra digits for lower-priced assets.
// Apply this only to display levels and alert drafts, never to the signal or order math.
export function displayLevel(value) {
  if (!Number.isFinite(value) || value <= 0) return value;
  const digits = Math.min(8, Math.max(2, 4 - Math.floor(Math.log10(value))));
  return Number(value.toFixed(digits));
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 8,
});
export const priceLabel = (value) =>
  Number.isFinite(value) ? usd.format(displayLevel(value)) : "Unavailable";

export function observedRange(candles) {
  const recent = candles.slice(-settings.levelCandles);
  return {
    levels: {
      support: Math.min(...recent.map((c) => c.low)),
      resistance: Math.max(...recent.map((c) => c.high)),
    },
    averageRange:
      recent.reduce((sum, c) => sum + c.high - c.low, 0) / recent.length,
  };
}
export function currentGuide(guide, now = Date.now()) {
  const age = now - guide?.price?.timestampMs;
  return (
    age >= 0 &&
    age <= settings.marketTTL * 1000 &&
    Number.isFinite(guide.price.price) &&
    guide.price.price > 0
  );
}
export function priceTrigger(guide, below) {
  if (!guide) return null;
  const reference = guide.price.price;
  const level = below ? guide.levels.support : guide.levels.resistance;
  const valid = (value) =>
    Number.isFinite(value) &&
    value > 0 &&
    (below ? value < reference : value > reference);
  const atLevel = valid(level);
  const value = atLevel
    ? level
    : reference + (below ? -1 : 1) * guide.averageRange;
  if (!valid(value)) return null;
  const price = Number(value.toPrecision(8));
  if (!valid(price)) return null;
  return {
    price,
    basis: atLevel
      ? below
        ? "Recent support"
        : "Recent resistance"
      : "One average candle range from the quote",
  };
}
export function capacityCents(side, user, asset, trigger) {
  if (side === "buy") return Math.max(0, Math.round(user.cash * 100));
  const qty = user.holdings.find((p) => p.coin === asset)?.quantity ?? 0;
  return trigger > 0 ? Math.max(0, orderCents("sell", qty, trigger)) : 0;
}
export function ruleDraft(guide, side, user) {
  if (!currentGuide(guide, guide?.asOf)) return null;
  const trigger = priceTrigger(guide, side === "buy");
  if (!trigger) return null;
  const available = capacityCents(side, user, guide.coin, trigger.price);
  const cents = Math.min(
    practice.maxBotCash * 100,
    Math.floor(available * practice.draftShare),
  );
  return {
    ...trigger,
    value: cents >= practice.minBotCents ? cents / 100 : undefined,
  };
}
