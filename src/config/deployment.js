export const productionOrigin =
  "https://crypto-mood-dashboard-production.smah0085.workers.dev";

export const guideRoute = "/api/market/guide";
export function marketPath(coin, frame, route = "/api/market") {
  return route + "?" + new URLSearchParams({ coin, frame });
}
