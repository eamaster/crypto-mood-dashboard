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
  return [items].flat().map((a) => ({
    title: a.title,
    url: a.link,
    publishedAt: a.pubDate,
    source: a.source,
    description: a.description || a["content:encoded"],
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
const entities = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function plainText(value) {
  if (typeof value !== "string") return "";
  return value
    .slice(0, 8192)
    .replace(
      /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
      (match, entity) => {
        if (entity[0] !== "#") return entities[entity.toLowerCase()] ?? match;
        const n =
          entity[1].toLowerCase() === "x"
            ? parseInt(entity.slice(2), 16)
            : Number(entity.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      },
    )
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\[\+\d+ chars\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function brief(value) {
  const max = 240;
  if (value.length <= max) return value;
  return (
    value
      .slice(0, max - 1)
      .replace(/\s+\S*$/, "")
      .trimEnd() + "…"
  );
}
export function normalizeArticles(items) {
  const titles = new Set(),
    links = new Set(),
    stories = [];
  for (const item of items) {
    if (!item) continue;
    const title = plainText(item.title),
      date = Date.parse(item.publishedAt);
    let url;
    try {
      url = new URL(item.url);
    } catch {
      continue;
    }
    if (
      !title ||
      title === "[Removed]" ||
      !Number.isFinite(date) ||
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      continue;
    url.hash = "";
    const key = title.toLowerCase();
    if (links.has(url.href) || titles.has(key)) continue;
    links.add(url.href);
    titles.add(key);
    const source = plainText(item.source) || url.hostname;
    // Google News RSS descriptions can be lists of links to other stories.
    const excerpt = [item.description, item.content]
      .filter(
        (value) =>
          typeof value === "string" &&
          !/<(?:ol|ul)\b|&lt;(?:ol|ul)\b/i.test(value),
      )
      .map(plainText)
      .find(
        (value) =>
          value &&
          value !== "[Removed]" &&
          !key.includes(value.toLowerCase()) &&
          value.toLowerCase() !== (title + " " + source).toLowerCase(),
      );
    stories.push({
      title,
      url: url.href,
      publishedAt: new Date(date).toISOString(),
      source,
      brief: brief(excerpt || ""),
    });
  }
  return stories
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, limit);
}
export async function headlines(env, id) {
  const coin = SUPPORTED_COINS[id];
  const feeds = env.NEWSAPI_KEY
    ? [fromNewsApi, fromPublisher, fromSearch]
    : [fromPublisher, fromSearch];
  for (const feed of feeds) {
    try {
      const result = normalizeArticles(await feed(coin, env.NEWSAPI_KEY));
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
