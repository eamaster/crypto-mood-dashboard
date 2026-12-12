import { browser } from "$app/environment";
import { base } from "$app/paths";
import { redirect } from "@sveltejs/kit";
import { workspaceHref } from "../lib/config";

// Enable prerendering for all pages (static site generation)
export const prerender = true;

// Disable SSR since this is a client-side app
export const ssr = false;

// Bookmarks on Pages use the same secure destination as navigation links.
export function load({ url, route }) {
  if (browser && base && route.id) {
    const destination = workspaceHref(route.id);
    if (destination.startsWith("https://")) {
      redirect(307, destination + url.search + url.hash);
    }
  }
}
