import { writable, get } from "svelte/store";
import { WORKER_URL } from "../lib/config";
import { marketPath } from "../config/deployment";
import { base } from "$app/paths";
import { frames, SUPPORTED_COINS } from "../config/constants";

export const coin = writable("bitcoin"),
  frame = writable("7D"),
  market = writable(null),
  issue = writable(""),
  busy = writable(false);
export const guest = writable(null),
  notice = writable(""),
  recovery = writable("");
export const links = [
  ["Dashboard", "/"],
  ["Technical Analysis", "/technical-analysis"],
  ["Portfolio", "/portfolio"],
  ["Wallet", "/wallet"],
  ["Alerts", "/alerts"],
  ["Chat", "/chat"],
  ["Modules", "/modules"],
];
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
export async function api(path, body) {
  const response = await fetch(
    WORKER_URL + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: response.status,
    });
  return data;
}
let seq = 0,
  selection = "",
  missingRoute = false;
export async function refresh({ automatic = false } = {}) {
  if (automatic && (missingRoute || get(busy))) return;
  const id = ++seq,
    key = marketPath(get(coin), get(frame));
  if (selection !== key) market.set(null);
  selection = key;
  busy.set(true);
  issue.set("");
  try {
    const result = await api(key);
    if (id === seq) {
      missingRoute = false;
      market.set(result);
    }
  } catch (e) {
    if (id === seq) {
      missingRoute = e.status === 404;
      issue.set(missingRoute ? "The market API is unavailable. Retry after the Worker deployment completes." : e.message);
    }
  } finally {
    if (id === seq) busy.set(false);
  }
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
    const seen = JSON.parse(sessionStorage.getItem("seen-alerts") || "[]");
    const fired = result.alerts.filter(
      (a) => a.triggered && !seen.includes(a.id),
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
      "seen-alerts",
      JSON.stringify(result.alerts.filter((a) => a.triggered).map((a) => a.id)),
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
  await api("/api/points/checkin", {});
  await loadGuest();
}
export function restoreSelection() {
  const selected = sessionStorage.getItem("coin"),
    period = sessionStorage.getItem("frame");
  if (Object.hasOwn(SUPPORTED_COINS, selected)) coin.set(selected);
  if (Object.hasOwn(frames, period)) frame.set(period);
}
