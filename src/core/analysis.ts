import { sma, rsiWilder, bollinger } from "./indicators";
import { settings } from "../config/constants";
export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export function patterns(c: Candle, prior?: Candle) {
  const span = c.high - c.low,
    body = Math.abs(c.close - c.open);
  if (span <= 0) return [];
  if (body <= span * 0.1) return ["Doji"];
  const lower = Math.min(c.close, c.open) - c.low;
  const upper = c.high - Math.max(c.close, c.open);
  const found = [];
  if (lower >= 2 * body && upper <= body / 2) found.push("Hammer");
  if (upper >= 2 * body && lower <= body / 2) found.push("Shooting Star");
  // A reversal requires an opposite body that covers the previous one.
  const direction = Math.sign(c.close - c.open);
  if (
    prior &&
    Math.sign(prior.close - prior.open) === -direction &&
    (c.open - prior.close) * direction <= 0 &&
    (c.close - prior.open) * direction >= 0
  )
    found.push(direction > 0 ? "Bullish Reversal" : "Bearish Reversal");
  return found;
}

export function latestMatch(candles: Candle[], visibleCount = candles.length) {
  const start = Math.max(0, candles.length - visibleCount);
  for (let i = candles.length - 1; i >= start; i--) {
    const names = patterns(candles[i], candles[i - 1]);
    if (names.length) return { time: candles[i].time, names };
  }
  return null;
}

export function indicators(candles: Candle[], visibleCount = candles.length) {
  const latestPattern = latestMatch(candles, visibleCount);
  const closes = candles.map((c) => c.close);
  return {
    rsi: rsiWilder(closes),
    closeDirection:
      closes.length > 1
        ? Math.sign(closes[closes.length - 1] - closes[closes.length - 2])
        : null,
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    bands: bollinger(closes),
    patterns:
      latestPattern && latestPattern.time === candles.at(-1)?.time
        ? latestPattern.names
        : [],
    latestPattern,
  };
}

export function consensus(
  ta: ReturnType<typeof indicators>,
  news: number | null,
  ai: number | null,
) {
  const bearish = ta.patterns.some(
    (p) => p === "Shooting Star" || p === "Bearish Reversal",
  );
  const bullish = ta.patterns.some(
    (p) => p === "Hammer" || p === "Bullish Reversal",
  );
  // Inside the RSI extremes, require both the latest move and RSI to agree.
  // A flat or contrary close gives no momentum confirmation.
  const momentum =
    ta.rsi === null
      ? null
      : ta.rsi < 30
        ? 1
        : ta.rsi > 70
          ? -1
          : ta.closeDirection === Math.sign(ta.rsi - 50)
            ? ta.closeDirection
            : 0;
  const votes = {
    trend:
      ta.sma20 === null || ta.sma50 === null
        ? null
        : Math.sign(ta.sma20 - ta.sma50),
    momentum,
    pattern: Number(bullish) - Number(bearish),
    news,
    ai,
  };
  let total = 0,
    weight = 0;
  for (const key of Object.keys(votes) as (keyof typeof votes)[]) {
    // An abstention is not evidence against a directional vote.
    if (!votes[key]) continue;
    total += votes[key]! * settings.weights[key];
    weight += settings.weights[key];
  }
  const score = weight ? total / weight : 0;
  return {
    votes,
    score,
    label: score > 0.2 ? "Bullish" : score < -0.2 ? "Bearish" : "Neutral",
  };
}
