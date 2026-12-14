// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { settings, SUPPORTED_COINS } from "../src/config/constants";
import { normalizeArticles } from "../src/worker/headline-feed";
import { news } from "../src/worker/market";
import { forecast } from "../src/worker/reasoning";

const hour = 3600000;
const now = Date.UTC(2026, 11, 14, 9);
const story = (title, age, id) => ({
  title,
  source: "Wire",
  url: "https://example.org/" + id,
  publishedAt: new Date(now - age * hour).toISOString(),
});
const store = () => {
  const cache = new Map();
  return {
    get: async (key) => cache.get(key),
    put: async (key, json) => cache.set(key, JSON.parse(json)),
  };
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("filters asset and date before limiting, and keeps the newest duplicate", () => {
  const stale = Array.from({ length: 24 }, (_, i) =>
    story("BTC old " + i, 25, i),
  );
  const items = [
    ...stale,
    story("Bitcoin Cash falls", 2, "bch"),
    story("Bitcoin rises", 4, "old"),
    story("Bitcoin rises - Wire", 1, "new"),
    story("BTC gains", 3, "new?utm_source=other"),
    story("BTC future", -1, "bad"),
    story("ETH hits new high", 1, "eth"),
    story("BTC recap", settings.newsWindowHours, "expired"),
  ];
  const selected = (coin) =>
    normalizeArticles(items, SUPPORTED_COINS[coin], now).map((a) => a.title);
  expect(selected("bitcoin")).toEqual(["Bitcoin rises"]);
  expect(selected("bitcoin-cash")).toEqual(["Bitcoin Cash falls"]);
  expect(selected("ethereum")).toEqual(["ETH hits new high"]);
});

it("merges a delayed API with fresher RSS, survives a failed source and ages out cached news", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const env = { NEWSAPI_KEY: "example", RATE_LIMIT_KV: store() };
  const fetchFeed = vi.fn(async (url) => {
    const host = new URL(url).hostname;
    if (host === "newsapi.org")
      return Response.json({
        articles: [
          story("Bitcoin delayed", 25, "late"),
          story("Bitcoin recap", 23.99, "recap"),
        ],
      });
    if (host !== "news.google.com") throw new Error("Publisher unavailable");
    return new Response(
      "<rss><channel><item><title>BTC rises - Wire</title><source>Wire</source><link>https://example.org/rss</link><pubDate>" +
        new Date(now - 60000).toUTCString() +
        "</pubDate></item></channel></rss>",
    );
  });
  vi.stubGlobal("fetch", fetchFeed);
  const titles = async () => (await news(env, "bitcoin")).map((a) => a.title);
  expect(await titles()).toEqual(["BTC rises", "Bitcoin recap"]);
  const count = fetchFeed.mock.calls.length;
  vi.setSystemTime(now + 60000);
  expect(await titles()).toEqual(["BTC rises"]);
  expect(fetchFeed).toHaveBeenCalledTimes(count);
  vi.setSystemTime(now + settings.newsTTL * 1000);
  await titles();
  expect(fetchFeed.mock.calls.length).toBeGreaterThan(count);
});

it("refreshes a candle forecast only when the news inputs change", async () => {
  const run = vi.fn(async () => ({
    response: { sentiment: "NEUTRAL", confidence: 62 },
  }));
  const env = { AI: { run }, RATE_LIMIT_KV: store() };
  for (const titles of [["Bitcoin news"], ["Bitcoin news"], ["Bitcoin update"]])
    await forecast(env, "bitcoin", "7D", { time: now, titles, close: 500 });
  expect(run).toHaveBeenCalledTimes(2);
});

it("keeps a fresh asset feed when search and the primary publishers have no stories", async () => {
  vi.setSystemTime(now);
  vi.stubGlobal(
    "fetch",
    async (url) =>
      new Response(
        new URL(url).hostname === "crypto.news"
          ? `<rss><channel><item><title>Ethereum market update</title><link>https://crypto.news/eth</link><pubDate>${new Date(now - 60000).toUTCString()}</pubDate></item></channel></rss>`
          : "<rss><channel /></rss>",
      ),
  );
  expect(await news({ RATE_LIMIT_KV: store() }, "ethereum")).toMatchObject([
    { source: "crypto.news", title: "Ethereum market update" },
  ]);
});
