import { derived, writable } from "svelte/store";
import { api, coin, frame } from "./state";
import { guideRoute, marketPath } from "../config/deployment";
import { settings } from "../config/constants";
import { currentGuide } from "../core/market-guide";

const revision = writable(0);
export const refreshGuide = () => revision.update((n) => n + 1);
export const guide = derived(
  [coin, frame, revision],
  ([asset, period], set) => {
    const controller = new AbortController();
    const started = Date.now();
    let expiry;
    set({ data: null, status: "Loading market levels…" });
    api(marketPath(asset, period, guideRoute), undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const expired = () =>
          set({
            data: null,
            status: "Quote expired. Refresh levels or enter values manually.",
          });
        // Use server time and elapsed request time so a slow network or
        // a misconfigured device clock cannot make an expired level look fresh.
        const asOf = data.asOf + Math.max(0, Date.now() - started);
        if (!currentGuide(data, asOf)) return expired();
        set({ data, status: "" });
        expiry = setTimeout(
          expired,
          data.price.timestampMs + settings.marketTTL * 1000 - asOf,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          set({
            data: null,
            status:
              "Market levels are unavailable. Retry or enter a threshold yourself.",
          });
      });
    return () => {
      controller.abort();
      clearTimeout(expiry);
    };
  },
  { data: null, status: "Loading market levels…" },
);
