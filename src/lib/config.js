import { base } from "$app/paths";
export const PRODUCTION_URL =
  "https://crypto-mood-dashboard-production.smah0085.workers.dev";
export const WORKER_URL = base ? PRODUCTION_URL : "";
