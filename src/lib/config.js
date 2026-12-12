import { base } from "$app/paths";
import { productionOrigin } from "../config/deployment";
import { modules } from "../config/modules";
export const WORKER_URL = base ? productionOrigin : "";
export function workspaceHref(path) {
  const slug = path.replace(/^\/|\/$/g, "");
  const secure = slug === "account" || modules[slug]?.requiresSession;
  return (secure ? WORKER_URL : base) + path;
}
export const accountHref = workspaceHref("/account");
