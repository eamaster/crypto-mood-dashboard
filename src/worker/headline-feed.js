import { XMLParser } from "fast-xml-parser";
import { SUPPORTED_COINS } from "../config/constants";

const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
});
const limit = 20;
const headers = { "User-Agent": "CryptoMoodDashboard/1.0 (market news)" };

async function readFeed(url, extraHeaders = {}) {
  const response = await fetch(url, {
    headers: { ...headers, ...extraHeaders },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response;
}
async function fromNewsApi(coin, key) {
  const url = new URL("https://newsapi.org/v2/everything");
  url.search = new URLSearchParams({
    q: coin.name + " AND cryptocurrency",
    language: "en",
    sortBy: "publishedAt",
    pageSize: String(limit),
  }).toString();
  const data = await (await readFeed(url, { "X-Api-Key": key })).json();
  return data.articles.map((a) => ({ ...a, source: a.source?.name }));
}
async function fromSearch(coin) {
  const url = new URL("https://news.google.com/rss/search");
  url.search = new URLSearchParams({
    q: coin.name + " cryptocurrency when:7d",
    hl: "en-US",
    gl: "US",
    ceid: "US:en",
  }).toString();
  return rssItems(url);
}
async function rssItems(url) {
  const xml = await (await readFeed(url)).text();
  const items = parser.parse(xml)?.rss?.channel?.item ?? [];
  return [items]
    .flat()
    .map((a) => ({
      title: a.title,
      url: a.link,
      publishedAt: a.pubDate,
      source: a.source,
    }));
}
async function fromPublisher(coin) {
  const items = await rssItems(
    "https://www.coindesk.com/arc/outboundfeeds/rss/",
  );
  const terms = [coin.name, coin.symbol].map((word) => word.toLowerCase());
  return items
    .filter((item) => {
      const words = String(item.title)
        .toLowerCase()
        .split(/[^a-z0-9]+/);
      return terms.some(
        (term) =>
          words.includes(term) ||
          (" " + words.join(" ") + " ").includes(" " + term + " "),
      );
    })
    .map((item) => ({ ...item, source: "CoinDesk" }));
}
export async function headlines(env, id) {
  const coin = SUPPORTED_COINS[id];
  const feeds = env.NEWSAPI_KEY
    ? [fromNewsApi, fromPublisher, fromSearch]
    : [fromPublisher, fromSearch];
  for (const feed of feeds) {
    try {
      const seen = new Set(),
        result = [];
      for (const a of await feed(coin, env.NEWSAPI_KEY)) {
        if (
          typeof a.title !== "string" ||
          !a.title.trim() ||
          a.title === "[Removed]" ||
          !/^https?:\/\//i.test(a.url) ||
          !Number.isFinite(Date.parse(a.publishedAt)) ||
          seen.has(a.title)
        )
          continue;
        seen.add(a.title);
        result.push({
          title: a.title,
          url: a.url,
          publishedAt: new Date(a.publishedAt).toISOString(),
          source: a.source,
        });
        if (result.length === limit) break;
      }
      if (result.length) return result;
    } catch (error) {
      console.warn(
        "Headline provider failed",
        feed.name,
        id,
        error.message.startsWith("HTTP ") ? error.message : error.name,
      );
    }
  }
  return [];
}
