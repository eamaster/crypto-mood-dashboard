import { XMLParser } from "fast-xml-parser";
import { SUPPORTED_COINS, settings } from "../config/constants";

const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
});
const limit = 20;
const headers = { "User-Agent": "CryptoMoodDashboard/1.0 (market news)" };

async function readFeed(url, extraHeaders = {}) {
  const response = await fetch(url, {
    headers: { ...headers, ...extraHeaders },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response;
}
async function fromNewsApi(coin, key) {
  const url = new URL("https://newsapi.org/v2/everything");
  url.search = new URLSearchParams({
    q: `("${coin.name}" OR ${coin.symbol}) AND cryptocurrency`,
    from: new Date(Date.now() - maxAge).toISOString(),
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
    q: `"${coin.name}" cryptocurrency when:${settings.newsWindowHours}h`,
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
const maxAge = settings.newsWindowHours * 3600000;
export const isRecent = (date, now) => date <= now && date > now - maxAge;
const publishers = [
  ["CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
  ["Cointelegraph", "https://cointelegraph.com/rss"],
];

const longerNames = new Map(
  Object.values(SUPPORTED_COINS).map((coin) => [
    coin,
    Object.values(SUPPORTED_COINS)
      .filter((other) => other.name.startsWith(coin.name + " "))
      .map((other) => " " + other.name.toLowerCase() + " "),
  ]),
);

function mentions(title, coin) {
  // Keep ticker matches case sensitive for common words such as LINK and DOT.
  const words = title
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .split(" ");
  if (words.includes(coin.symbol)) return true;
  let text = " " + words.join(" ").toLowerCase() + " ";
  const name = coin.name.toLowerCase();
  for (const other of longerNames.get(coin) ?? [])
    text = text.replaceAll(other, " ");
  return text.includes(" " + name + " ");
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
export function normalizeArticles(items, coin, now = Date.now()) {
  const titles = new Set(),
    links = new Set(),
    stories = [];
  // Rank the entire pool before deduplication so a delayed copy never wins.
  const sorted = items
    .map((item) => ({ item, date: Date.parse(item?.publishedAt) }))
    .filter(({ date }) => isRecent(date, now))
    .sort((a, b) => b.date - a.date);
  for (const { item, date } of sorted) {
    const publisher = plainText(item.source);
    let title = plainText(item.title);
    if (publisher && title.endsWith(" - " + publisher))
      title = title.slice(0, -(publisher.length + 3)).trim();
    if (coin && !mentions(title, coin)) continue;
    let url;
    try {
      url = new URL(item.url);
    } catch {
      continue;
    }
    if (
      !title ||
      title === "[Removed]" ||
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      continue;
    url.hash = "";
    for (const name of [...url.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name);
    const key = title.toLowerCase();
    if (links.has(url.href) || titles.has(key)) continue;
    links.add(url.href);
    titles.add(key);
    const source = publisher || url.hostname;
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
    if (stories.length === limit) break;
  }
  return stories;
}

export async function headlines(env, id) {
  const coin = SUPPORTED_COINS[id];
  // Independent, time-bounded feeds. A successful response may still be delayed.
  const feeds = publishers.map(([source, url]) =>
    rssItems(url).then((items) => items.map((item) => ({ ...item, source }))),
  );
  feeds.push(fromSearch(coin));
  if (env.NEWSAPI_KEY) feeds.push(fromNewsApi(coin, env.NEWSAPI_KEY));
  const results = await Promise.allSettled(feeds);
  return normalizeArticles(
    results.flatMap((result, i) => {
      if (result.status === "fulfilled") return result.value;
      const provider =
        publishers[i]?.[0] ??
        (i === publishers.length ? "Google News" : "NewsAPI");
      console.warn(
        "Headline provider failed",
        provider,
        id,
        result.reason?.name,
      );
      return [];
    }),
    coin,
  );
}
