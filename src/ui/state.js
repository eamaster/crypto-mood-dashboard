import { writable, get } from "svelte/store";
import { WORKER_URL } from "../lib/config";
import { marketPath } from "../config/deployment";
import { base } from "$app/paths";
import { frames, settings, SUPPORTED_COINS } from "../config/constants";

export const coin = writable("bitcoin"),
  frame = writable("7D"),
  market = writable(null),
  issue = writable(""),
  busy = writable(false);
export const guest = writable(null),
  notice = writable(""),
  recovery = writable("");
export const money = (value) =>
  Number.isFinite(value)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: value > 0 && value < 1 ? 5 : 2,
      }).format(value)
    : "Unavailable";
export const pct = (v) =>
  Number.isFinite(v) ? v.toFixed(2) + "%" : "Unavailable";
export async function api(path, body, signal) {
  const response = await fetch(
    WORKER_URL + path,
    body
      ? {
          signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { signal },
  );
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: response.status,
    });
  return data;
}
export const loadCoinNews = (asset) =>
  api("/news?coin=" + encodeURIComponent(asset));

// Refresh standalone feeds on return and at cache expiry, without polling hidden tabs.
export function watchNews(refresh) {
  const whenVisible = () => {
    if (!document.hidden) refresh();
  };
  const timer = setInterval(whenVisible, settings.newsTTL * 1000);
  document.addEventListener("visibilitychange", whenVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", whenVisible);
  };
}

let seq = 0,
  selection = "",
  missingRoute = false,
  pendingMarket;
export async function refresh({ automatic = false } = {}) {
  if (automatic && (missingRoute || get(busy))) return;
  const id = ++seq,
    key = marketPath(get(coin), get(frame));
  pendingMarket?.abort();
  const request = new AbortController();
  pendingMarket = request;
  const deadline = setTimeout(() => request.abort(), settings.marketTTL * 1000);
  if (selection !== key) market.set(null);
  selection = key;
  busy.set(true);
  issue.set("");
  try {
    const result = await api(key, undefined, request.signal);
    if (id === seq) {
      missingRoute = false;
      // Keep server and device time zones/clock skew out of the expiry calculation.
      const until = Math.min(
        result.price.timestampMs + settings.marketTTL * 1000,
        result.plan?.nextClose ?? Infinity,
      );
      market.set({
        ...result,
        expiresAt: Date.now() + until - (result.asOf ?? Date.now()),
      });
    }
  } catch (e) {
    if (id === seq) {
      missingRoute = e.status === 404;
      issue.set(
        missingRoute
          ? "Market data is unavailable. Try again shortly."
          : request.signal.aborted
            ? "Market update timed out."
            : e.message,
      );
    }
  } finally {
    clearTimeout(deadline);
    if (id === seq) {
      pendingMarket = undefined;
      busy.set(false);
    }
  }
}
export function stopMarket() {
  seq++;
  pendingMarket?.abort();
  busy.set(false);
}
export const accountIssue = writable("");
let guestRequest = 0;
export async function loadGuest() {
  if (base) return;
  const request = ++guestRequest;
  try {
    const result = await api("/api/guest/me");
    if (request !== guestRequest) return;
    accountIssue.set("");
    if (!result) {
      guest.set(null);
      return;
    }
    if (result.checkinDue && !document.hidden) {
      try {
        const update = await api("/api/points/checkin", {});
        if (request !== guestRequest) return;
        Object.assign(result, update);
      } catch {
        if (request !== guestRequest) return;
        accountIssue.set("Points refresh interrupted. Retrying on the next update.");
      }
    }
    const seenKey = "seen-alerts:" + result.memberId;
    const eventId = (a) => a.id + ":" + a.triggered;
    const seen = JSON.parse(sessionStorage.getItem(seenKey) || "[]");
    const fired = result.alerts.filter(
      (a) => a.triggered && !seen.includes(eventId(a)),
    );
    if (fired.length)
      notice.set(
        fired
          .map(
            (a) =>
              a.coin +
              " " +
              a.metric +
              " " +
              a.op +
              " " +
              a.target +
              " triggered",
          )
          .join(" · "),
      );
    sessionStorage.setItem(
      seenKey,
      JSON.stringify(result.alerts.filter((a) => a.triggered).map(eventId)),
    );
    guest.set(result);
  } catch (e) {
    if (request !== guestRequest) return;
    if (e.status === 401) guest.set(null);
    else accountIssue.set("Account refresh interrupted. Reconnecting…");
  }
}
export async function start() {
  if (base) {
    location.assign(
      WORKER_URL + location.pathname.slice(base.length) + location.search,
    );
    return;
  }
  const data = await api("/api/guest/start", {});
  if (data.recovery) recovery.set(data.recovery);
  await loadGuest();
}
export async function guestAction(path, body) {
  if (!get(guest)) await start();
  if (!get(guest)) throw new Error("Start a guest session to continue.");
  const result = await api("/api/" + path, body);
  await loadGuest();
  return result;
}

export function restoreSelection(params) {
  const selected = params.get("coin") ?? sessionStorage.getItem("coin"),
    period = params.get("frame") ?? sessionStorage.getItem("frame");
  if (Object.hasOwn(SUPPORTED_COINS, selected)) coin.set(selected);
  if (Object.hasOwn(frames, period)) frame.set(period);
}
