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
  if (
    prior &&
    prior.open > prior.close &&
    c.close > c.open &&
    c.open <= prior.close &&
    c.close >= prior.open
  )
    found.push("Bullish Reversal");
  return found;
}

export function indicators(candles: Candle[], visibleCount = candles.length) {
  let latestPattern: { time: number; names: string[] } | null = null;
  let currentPatterns: string[] = [];
  for (let i = candles.length - 1; i >= Math.max(0, candles.length - visibleCount); i--) {
    const names = patterns(candles[i], candles[i - 1]);
    if (i === candles.length - 1) currentPatterns = names;
    if (names.length) {
      latestPattern = { time: candles[i].time, names };
      break;
    }
  }
  const closes = candles.map((c) => c.close);
  return {
    rsi: rsiWilder(closes),
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    bands: bollinger(closes),
    patterns: currentPatterns,
    latestPattern,
  };
}

export function consensus(
  ta: ReturnType<typeof indicators>,
  news: number | null,
  ai: number | null,
) {
  const votes = {
    trend:
      ta.sma20 === null || ta.sma50 === null
        ? null
        : Math.sign(ta.sma20 - ta.sma50),
    momentum: ta.rsi === null ? null : ta.rsi < 30 ? 1 : ta.rsi > 70 ? -1 : 0,
    pattern: ta.patterns.includes("Shooting Star")
      ? -1
      : ta.patterns.some((p) => ["Hammer", "Bullish Reversal"].includes(p))
        ? 1
        : 0,
    news,
    ai,
  };
  let total = 0,
    weight = 0;
  for (const key of Object.keys(votes) as (keyof typeof votes)[]) {
    if (votes[key] === null) continue;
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
