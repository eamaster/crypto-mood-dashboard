import { SUPPORTED_COINS, frames, settings } from "../config/constants";
import { indicators, consensus } from "../core/analysis";
import { analyzeSentimentWithKeywords } from "../core/headlines";
import { forecast } from "./reasoning";

export class Fault extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export async function cached(env, key, ttl, load) {
  const hit = await env.RATE_LIMIT_KV.get(key, "json");
  if (
    hit !== null &&
    (!key.startsWith("quote:") || Date.now() - hit.timestampMs <= ttl * 1000)
  )
    return hit;
  const value = await load();
  await env.RATE_LIMIT_KV.put(key, JSON.stringify(value), {
    expirationTtl: ttl,
  });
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
    env,
    `candles:2:${coin}:${frame}`,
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
  return cached(env, `quote:2:${coin}`, settings.marketTTL, async () => {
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
  if (!env.NEWSAPI_KEY) return [];
  return cached(env, "headlines:2:" + coin, settings.newsTTL, async () => {
    const data = await upstream(
      "https://newsapi.org/v2/everything?language=en&sortBy=publishedAt&pageSize=15&q=" +
        encodeURIComponent(SUPPORTED_COINS[coin].name + " AND crypto"),
      { "X-Api-Key": env.NEWSAPI_KEY },
    );
    return data.articles
      .filter((a) => typeof a.title === "string" && /^https?:\/\//i.test(a.url))
      .map(({ title, url, publishedAt, source }) => ({
        title,
        url,
        publishedAt,
        source: source?.name,
      }));
  });
}
export async function snapshot(env, coin, frame) {
  const [{ candles, source }, price, articles] = await Promise.all([
    series(env, coin, frame),
    quote(env, coin),
    news(env, coin).catch(() => []),
  ]);
  const ta = indicators(candles),
    last = candles.at(-1),
    titles = articles.map((a) => a.title);
  const levels = {
    support: Math.min(...candles.slice(-20).map((c) => c.low)),
    resistance: Math.max(...candles.slice(-20).map((c) => c.high)),
  };
  const ai = await forecast(env, coin, frame, {
    ta,
    levels,
    titles,
    close: last.close,
    time: last.time,
  });
  const mood = titles.length ? analyzeSentimentWithKeywords(titles) : null;
  const signal = consensus(
    ta,
    mood ? mood.score / 5 : null,
    ai ? { BULLISH: 1, BEARISH: -1, NEUTRAL: 0 }[ai.sentiment] : null,
  );
  return {
    coin,
    frame,
    source,
    price,
    articles,
    mood,
    ta,
    levels,
    ai,
    signal,
    candles: candles.slice(-frames[frame].count).map((c) => {
      const end = c.time + frames[frame].minutes * 60000;
      const observed = articles.filter(
        (a) =>
          Date.parse(a.publishedAt) >= c.time &&
          Date.parse(a.publishedAt) < end,
      );
      return {
        ...c,
        sentiment: observed.length
          ? analyzeSentimentWithKeywords(observed).score
          : null,
      };
    }),
  };
}
