import { readPublic, writePublic } from "./public-cache";
import { SUPPORTED_COINS, frames, settings } from "../config/constants";
import { indicators, consensus } from "../core/analysis";
import { scoreHeadline, summarizeHeadlines } from "../core/headlines";
import { headlines, isRecent } from "./headline-feed";
import { sma, bollinger, rsiSeries } from "../core/indicators";
import { tradePlan } from "../core/trade-plan";
import { observedRange, currentGuide } from "../core/market-guide";
import { describeForecast, directionText, forecast, forecastKey } from "./reasoning";

export class Fault extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
async function cached(key, ttl, load, shared) {
  const hit = await readPublic(key, shared);
  if (
    hit !== null &&
    (!key.startsWith("quote:") || Date.now() - hit.timestampMs <= ttl * 1000)
  )
    return hit;
  const value = await load();
  await writePublic(key, value, ttl, shared);
  return value;
}
async function upstream(url, headers) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error("Provider unavailable");
  return response.json();
}
export async function series(env, coin, frame) {
  const { minutes } = frames[frame],
    { symbol } = SUPPORTED_COINS[coin];
  return cached(
    `candles:3:${coin}:${frame}:${Math.floor(Date.now() / (minutes * 60000))}`,
    settings.marketTTL,
    async () => {
      for (const source of ["Kraken", "Coinbase"]) {
        try {
          let rows;
          if (source === "Kraken") {
            const pair = (symbol === "BTC" ? "XBT" : symbol) + "USD";
            const data = await upstream(
              `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${minutes}`,
            );
            rows = Object.entries(data.result).find(
              ([key]) => key !== "last",
            )[1];
          } else {
            const data = await upstream(
              `https://api.exchange.coinbase.com/products/${symbol}-USD/candles?granularity=${minutes * 60}`,
            );
            rows = data.map(([t, l, h, o, c]) => [t, o, h, l, c]);
          }
          const unique = new Map();
          for (const row of rows) {
            const [seconds, open, high, low, close] = row
              .slice(0, 5)
              .map(Number);
            const time = seconds * 1000;
            if (
              [time, open, high, low, close].every(Number.isFinite) &&
              low > 0 &&
              low <= Math.min(open, close) &&
              high >= Math.max(open, close) &&
              time + minutes * 60000 <= Date.now()
            )
              unique.set(time, { time, open, high, low, close });
          }
          const candles = [...unique.values()]
            .sort((a, b) => a.time - b.time)
            .slice(-(frames[frame].count + 100));
          if (
            candles.length < 60 ||
            Date.now() - candles.at(-1).time > minutes * 120000 ||
            candles.some(
              (c, i) => i && c.time - candles[i - 1].time !== minutes * 60000,
            )
          )
            continue;
          return { candles, source };
        } catch {
          /* Try the other exchange. */
        }
      }
      throw new Fault(503, "Recent continuous candle history is unavailable.");
    },
  );
}
export async function quote(env, coin) {
  const { symbol } = SUPPORTED_COINS[coin];
  return cached(`quote:2:${coin}`, settings.marketTTL, async () => {
    for (const source of ["Coinbase", "Kraken"]) {
      try {
        let price,
          change24h = null;
        if (source === "Coinbase") {
          const stats = await upstream(
            `https://api.exchange.coinbase.com/products/${symbol}-USD/stats`,
          );
          price = +stats.last;
          if (+stats.open > 0) change24h = 100 * (price / stats.open - 1);
        } else {
          const data = await upstream(
            `https://api.kraken.com/0/public/Ticker?pair=${symbol === "BTC" ? "XBT" : symbol}USD`,
          );
          price = +Object.values(data.result)[0].c[0];
        }
        if (!Number.isFinite(price) || price <= 0) continue;
        const timestampMs = Date.now(),
          timestamp = new Date(timestampMs).toISOString();
        return {
          coin,
          symbol,
          price,
          change24h,
          source,
          timestamp,
          timestampMs,
          timestampIso: timestamp,
          priceFmt: price.toFixed(2),
          changeFmt: change24h?.toFixed(2) ?? null,
        };
      } catch {
        /* Try the other exchange. */
      }
    }
    throw new Fault(503, "A current exchange quote is unavailable.");
  });
}
export async function news(env, coin) {
  const key = "headlines:6:" + coin;
  const cachedFeed = await readPublic(key, env.RATE_LIMIT_KV);
  const now = Date.now();
  if (cachedFeed && cachedFeed.until > now) {
    const current = cachedFeed.items.filter(a => isRecent(Date.parse(a.publishedAt), now));
    if (current.length || !cachedFeed.items.length) return current;
  }
  const items = await headlines(env, coin);
  const ttl = items.length ? settings.newsTTL : settings.marketTTL;
  await writePublic(key, {items, until: Date.now() + ttl * 1000}, ttl, env.RATE_LIMIT_KV);
  return items;
}
// Quest and alert drafts can reuse the forecast for this exact candle without
// downloading the news feed or scheduling a model invocation.
export async function marketContext(env, coin, frame) {
  const [{ candles }, price] = await Promise.all([
    series(env, coin, frame),
    quote(env, coin),
  ]);
  const key = forecastKey(coin, frame, candles.at(-1).time);
  const hit = await readPublic(key, env.RATE_LIMIT_KV);
  if (!currentGuide({price})) throw new Fault(503, "Waiting for a fresh quote.");
  return { candles, price, ai: hit?.value };
}
export async function marketGuide(env, coin, frame) {
  const { candles, price, ai } = await marketContext(env, coin, frame);
  const oscillator = rsiSeries(candles.map(c => c.close)).slice(-settings.levelCandles);
  return {
    coin, frame, price, asOf: Date.now(), ...observedRange(candles),
    rsi: oscillator.at(-1),
    rsiLow: Math.min(...oscillator),
    rsiHigh: Math.max(...oscillator),
    outlook: directionText(ai, frame),
  };
}
export async function snapshot(env, coin, frame) {
  const [{ candles, source }, initialQuote, stories] = await Promise.all([
    series(env, coin, frame),
    quote(env, coin),
    news(env, coin).catch(() => []),
  ]);
  const ta = indicators(candles, frames[frame].count),
    last = candles.at(-1),
    titles = stories.map(a => a.title);
  const step = frames[frame].minutes * 60000;
  const buckets = new Map();
  const scores = stories.map(scoreHeadline);
  const articles = stories.map((story, i) => {
    const time = Math.floor(Date.parse(story.publishedAt) / step) * step;
    if (!buckets.has(time)) buckets.set(time, []);
    buckets.get(time).push(scores[i]);
    return { ...story, tone: scores[i].sentiment };
  });
  const { levels } = observedRange(candles);
  const oscillator = rsiSeries(candles.map((c) => c.close));
  const mood = scores.length ? summarizeHeadlines(scores) : null;
  const input = {
    newsTone: mood?.category ?? null,
    ta: { ...ta, latestPattern: undefined },
    candleMinutes: frames[frame].minutes,
    levels,
    titles,
    close: last.close,
    time: last.time,
  };
  const ai = describeForecast(await forecast(env, coin, frame, input), frame, input);
  const signal = consensus(
    ta,
    mood ? (mood.category === "neutral" ? 0 : mood.score / 5) : null,
    ai ? ({ BULLISH: 1, BEARISH: -1, NEUTRAL: 0 }[ai.sentiment] * ai.confidence) / 100 : null,
  );
  // A cached quote can expire while the news or model request is in progress.
  const price = currentGuide({ price: initialQuote }) ? initialQuote : await quote(env, coin);
  const context = {
    coin, frame, source, price, articles, mood, ta, levels, ai, signal, asOf: Date.now(),
  };
  return {
    ...context,
    plan: tradePlan(context, last),
    candles: candles.slice(-frames[frame].count).map((c, index, displayed) => {
      const endIndex = candles.length - displayed.length + index + 1;
      const window = candles
        .slice(Math.max(0, endIndex - 50), endIndex)
        .map((row) => row.close);
      const bands = bollinger(window);
      const observed = buckets.get(c.time);
      return {
        ...c,
        rsi: oscillator[endIndex - 1],
        sma20: bands?.middle ?? null,
        sma50: sma(window, 50),
        upper: bands?.upper ?? null,
        lower: bands?.lower ?? null,
        sentiment: observed
          ? summarizeHeadlines(observed).score
          : null,
      };
    }),
  };
}
