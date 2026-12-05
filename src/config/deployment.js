export const productionOrigin =
  "https://crypto-mood-dashboard-production.smah0085.workers.dev";

export function marketPath(coin, frame) {
  return "/api/market?" + new URLSearchParams({ coin, frame });
}
