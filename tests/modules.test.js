import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { modules, navigation, extraTools } from "../src/config/modules";
import { analyzeSentimentWithKeywords } from "../src/core/headlines";
describe("workspace catalog", () => {
  it("resolves every tool to a SvelteKit page and includes each pinned tool exactly once", () => {
    for (const [slug, entry] of Object.entries(modules)) {
      expect(existsSync("src/routes/" + slug + "/+page.svelte")).toBe(true);
      if (entry.nav)
        expect(
          navigation.filter(([, path]) => path === "/" + slug),
        ).toHaveLength(1);
    }
    expect(modules.wallet.group).toBe(modules.chat.group);
  });
  it("includes every catalog entry exactly once in the menu", () => {
    const all = [...navigation, ...extraTools].map(([, path]) => path);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(
      ["/", "/modules", ...Object.keys(modules).map((key) => "/" + key)].sort(),
    );
  });
  it("scores pasted lines and provider headlines identically", () => {
    const titles = ["Bitcoin gains", "Crypto crash", "Market bulletin"];
    const result = analyzeSentimentWithKeywords(titles);
    expect(result.breakdown).toEqual({ positive: 1, negative: 1, neutral: 1 });
    expect(result).toEqual(
      analyzeSentimentWithKeywords(titles.map((title) => ({ title }))),
    );
  });
});
