import {settleCheckouts} from "./checkout";
import {runRules} from "./practice";
import { frames, SUPPORTED_COINS } from "../config/constants";
import { Fault, marketGuide, news, quote, series, snapshot } from "./market";
import { account, evaluatePredictions, evaluateAlerts } from "./guest";
import { analyzeSentimentWithKeywords, headlineLimit } from "../core/headlines";

import { notificationTopics } from "../config/notifications";
import { deliverNotifications } from "./push";
import { countRequest, currentMinute } from "./request-window";

import { guideRoute } from "../config/deployment";
import { spaceRoutes } from "../config/spaces";

const routes = new Map(
  Object.entries({
    GET: [
      "/coins",
      "/price",
      "/news",
      "/history",
      "/ohlc",
      "/api/sentiment-summary",
      "/api/market",
      guideRoute,
      "/api/ta",
      "/api/ai/predict",
      "/api/guest/me", "/api/guest/practice",
      "/api/chat",
      spaceRoutes.list,
      "/api/chat/inbox",
      "/api/chat/member",
      "/api/portfolio",
      "/api/points",
      "/api/alerts",
    ],
    POST: [
      "/sentiment",
      "/ai-analysis",
      "/ai-explain",
      "/ai-analysis-enhanced",
      "/api/guest/start", "/api/guest/practice/profile","/api/guest/practice/checkout", "/api/guest/practice/redeem", "/api/guest/practice/rule",
      "/api/guest/restore",
      "/api/guest/save",
      "/api/guest/login",
      "/api/guest/logout",
      spaceRoutes.create, spaceRoutes.membership,
      "/api/chat/send",
      "/api/chat/edit",
      "/api/chat/delete",
      "/api/chat/handle",
      ...Object.values(notificationTopics).map(topic => topic.route),
      "/api/portfolio/trade",
      "/api/points/pattern",
      "/api/points/predict",
      "/api/points/checkin",
      "/api/alerts/create",
      "/api/alerts/delete",
      "/admin/purge-legacy-cache",
    ],
  }).flatMap(([method, paths]) => paths.map((path) => [path, method])),
);
async function limit(request, env) {
  const bucket = currentMinute();
  const key =
    "requests:" +
    bucket +
    ":" +
    (request.headers.get("CF-Connecting-IP") || "local");
  // D1 enforces the limit even when its short-lived KV block is unavailable.
  if (await env.RATE_LIMIT_KV.get(key).catch(() => null))
    throw new Fault(429, "Too many requests. Retry next minute.");
  const count = await countRequest(env.DB, request.headers.get("CF-Connecting-IP") || "local", bucket);
  if (count > 120) {
    await env.RATE_LIMIT_KV.put(key, "blocked", { expirationTtl: 60 }).catch(() => {});
    throw new Fault(429, "Too many requests. Retry next minute.");
  }
}
async function dispatch(request, env, url) {
  const path = url.pathname;
  if (routes.get(path) !== request.method)
    throw new Fault(405, "Unsupported method.");
  await limit(request, env);
  const privateRoute = /^\/api\/(chat|guest|portfolio|alerts|points)(\/|$)/.test(
    path,
  );
  if (
    privateRoute &&
    request.method === "POST" &&
    request.headers.get("Origin") !== url.origin
  )
    throw new Fault(403, "Use the dashboard on this origin.");
  let body = {};
  if (request.method === "POST") {
    if (!request.headers.get("Content-Type")?.includes("application/json"))
      throw new Fault(415, "Expected JSON.");
    const raw = await request.text();
    if (raw.length > 32768) throw new Fault(413, "Request too large.");
    try {
      body = JSON.parse(raw);
    } catch {
      throw new Fault(400, "Invalid JSON.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Fault(400, "Expected an object.");
  }
  const coin = url.searchParams.get("coin") ?? body.coin ?? "bitcoin";
  const frame =
    url.searchParams.get("frame") ??
    body.frame ??
    { 1: "24H", 30: "30D" }[url.searchParams.get("days") ?? body.timeframe] ??
    "7D";
  if (!Object.hasOwn(SUPPORTED_COINS, coin) || !Object.hasOwn(frames, frame))
    throw new Fault(400, "Unknown coin or timeframe.");
  if (privateRoute) return account(request, env, path, body, coin, frame);
  if (path === "/coins") return Object.values(SUPPORTED_COINS);
  if (path === guideRoute) return marketGuide(env, coin, frame);
  if (path === "/price") return quote(env, coin);
  if (path === "/news") {
    const headlines = (await news(env, coin)).map((a) => ({
      ...a,
      published: a.publishedAt,
    }));
    return { coin, headlines, total: headlines.length };
  }
  if (path === "/sentiment") {
    if (
      !Array.isArray(body.headlines) ||
      body.headlines.length > headlineLimit ||
      !body.headlines.every(
        (h) => typeof h === "string" || typeof h?.title === "string",
      )
    )
      throw new Fault(400, "Invalid headlines.");
    return analyzeSentimentWithKeywords(body.headlines);
  }
  if (path === "/ohlc" || path === "/history") {
    const { candles, source } = await series(env, coin, frame);
    const rows = candles
      .slice(-frames[frame].count)
      .map((c) => ({
        ...c,
        timestamp: new Date(c.time).toISOString(),
        price: c.close,
      }));
    const last = rows.at(-1);
    return {
      coin,
      source,
      symbol: SUPPORTED_COINS[coin].symbol,
      days: { "24H": 1, "7D": 7, "30D": 30 }[frame],
      candles: rows.length,
      lastClosePrice: last.close.toFixed(2),
      lastClosePriceNumeric: last.close,
      priceSource: source,
      lastPointTimestamp: last.timestamp,
      lastPointTimestampIso: last.timestamp,
      lastPointTimestampMs: last.time,
      [path === "/ohlc" ? "ohlc" : "prices"]: rows,
    };
  }
  if (path === "/admin/purge-legacy-cache") {
    if (!env.ADMIN_PURGE_TOKEN || body.token !== env.ADMIN_PURGE_TOKEN)
      throw new Fault(403, "Forbidden.");
    const deleted = [];
    for (const id of Object.keys(SUPPORTED_COINS))
      for (const key of [
        "price_" + id,
        ...[1, 7, 30].map((d) => "history_" + id + "_" + d),
      ]) {
        const old = await env.RATE_LIMIT_KV.get(key, "json");
        if ((old?.data?.source || old?.source) === "coingecko") {
          await env.RATE_LIMIT_KV.delete(key);
          deleted.push(key);
        }
      }
    return { status: "completed", deleted: deleted.length, keys: deleted };
  }
  const data = await snapshot(env, coin, frame);
  if (path === "/api/sentiment-summary")
    return {
      coin,
      label: data.mood
        ? data.mood.category[0].toUpperCase() + data.mood.category.slice(1)
        : "Neutral",
      score: data.mood ? (data.mood.score + 5) / 10 : 0.5,
      count: data.articles.length,
      headlines: data.articles,
      source: "rule-based",
      timestamp: data.price.timestamp,
      confidence: data.mood ? "medium" : "low",
    };
  if (path.startsWith("/ai-")) {
    const explanation =
      data.ai?.rationale.join(" ") ??
      "The available signals yield a " +
        data.signal.label.toLowerCase() +
        " consensus.";
    return {
      coin,
      mood: data.signal.label.toLowerCase(),
      confidence: data.ai?.confidence ?? null,
      reasoning: explanation,
      explanation,
      method: data.ai ? "workers-ai" : "weighted-consensus",
      timestamp: data.price.timestamp,
      consensus: data.signal,
      technicalContext: {
        currentPrice: data.price.price,
        currentRSI: data.ta.rsi,
        currentSMA: data.ta.sma20,
        smaPeriod: 20,
        bb: data.ta.bands,
        timeframe: { "24H": 1, "7D": 7, "30D": 30 }[frame],
        priceSource: data.price.source,
      },
    };
  }
  return data;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!routes.has(url.pathname) && !url.pathname.startsWith("/api/"))
      return env.ASSETS.fetch(request);
    const headers = {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Cache-Control, Pragma",
    };
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    try {
      if (!routes.has(url.pathname)) throw new Fault(404, "Unknown API route.");
      const value = await dispatch(request, env, url);
      if (value instanceof Response) {
        value.headers.set("Cache-Control", "no-store");
        return value;
      }
      if (url.pathname.startsWith("/ai-"))
        headers["X-AI-Status"] =
          value.method === "workers-ai" ? "ok" : "fallback";
      return Response.json(value, { headers });
    } catch (error) {
      if (!(error instanceof Fault))
        console.error("Request failed", url.pathname, error.name);
      return Response.json(
        {
          error:
            error instanceof Fault
              ? error.message
              : "Service temporarily unavailable.",
        },
        { status: error.status || 503, headers },
      );
    }
  },
  scheduled(event, env, ctx) {
    const now = event.scheduledTime;
    ctx.waitUntil(settleCheckouts(env, now));
    ctx.waitUntil(runRules(env, now));
    ctx.waitUntil(evaluatePredictions(env, now));
    ctx.waitUntil(evaluateAlerts(env, now).finally(() => deliverNotifications(env, now)));
  },
};
