import { base } from "$app/paths";
import { productionOrigin } from "../config/deployment";
export const WORKER_URL = base ? productionOrigin : "";
