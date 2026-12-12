import { productionOrigin } from "../config/deployment";

// Only public market data belongs here. Keep frequently changing candles and
// quotes at the edge. Longer-lived provider results can be shared across regions.
export const cacheUrl = (key) =>
  new URL("/_market-cache/" + encodeURIComponent(key), productionOrigin).href;

export async function readPublic(key, shared) {
  if (shared) {
    try {
      const value = await shared.get(key, "json");
      if (value != null) return value;
    } catch {
      // A regional copy may still be available.
    }
  }
  try {
    const response = await globalThis.caches?.default.match(cacheUrl(key));
    return response ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function writePublic(key, value, ttl, shared) {
  if (shared) {
    try {
      await shared.put(key, JSON.stringify(value), { expirationTtl: ttl });
      return;
    } catch (error) {
      console.warn("Shared market cache unavailable", error.name);
    }
  }
  try {
    await globalThis.caches?.default.put(
      cacheUrl(key),
      Response.json(value, {
        headers: { "Cache-Control": "public, max-age=" + ttl },
      }),
    );
  } catch (error) {
    // Cache capacity must never turn a successful upstream response into a 503.
    console.warn("Edge market cache unavailable", error.name);
  }
}
