import { describe, expect, it } from "vitest";
import { practice } from "../src/config/practice";
import { settings } from "../src/config/constants";
import {
  observedRange,
  priceTrigger,
  ruleDraft,
} from "../src/core/market-guide";
import { normalizeArticles } from "../src/worker/headline-feed";

describe("market drafts", () => {
  const recent = Array.from({ length: settings.levelCandles }, () => ({
    low: 95,
    high: 104,
  }));
  const guide = {
    coin: "bitcoin",
    asOf: 10000,
    price: { price: 100, timestampMs: 9999 },
    ...observedRange([{ low: 1, high: 1000 }, ...recent]),
  };
  const user = { cash: 246.78, holdings: [{ coin: "bitcoin", quantity: 1 }] };
  it("uses recent extremes and sizes purchases and sales from the correct balance after fees", () => {
    expect(ruleDraft(guide, "buy", user)).toMatchObject({
      price: 95,
      value: 24.67,
    });
    expect(ruleDraft(guide, "sell", user)).toMatchObject({
      price: 104,
      value: 10.38,
    });
    expect(ruleDraft(guide, "buy", { ...user, cash: 20000 }).value).toBe(
      practice.maxBotCash,
    );
    expect(
      ruleDraft(guide, "sell", { ...user, holdings: [] }).value,
    ).toBeUndefined();
    expect(
      ruleDraft(guide, "buy", { ...user, cash: 0.04 }).value,
    ).toBeUndefined();
  });
  it("handles breakouts, fractional assets, missing range and stale quotes without inventing a trigger", () => {
    const below = { ...guide, price: { price: 94 } };
    expect(priceTrigger(below, true).price).toBe(85);
    expect(priceTrigger({ ...below, averageRange: 0 }, true)).toBeNull();
    expect(priceTrigger({ ...below, averageRange: 100 }, true)).toBeNull();
    expect(
      priceTrigger(
        { ...guide, price: { price: 0.48 }, averageRange: 0.004 },
        true,
      ).price,
    ).toBe(0.476);
    expect(
      ruleDraft(
        { ...guide, asOf: guide.asOf + settings.marketTTL * 1000 },
        "buy",
        user,
      ),
    ).toBeNull();
    expect(ruleDraft(null, "sell", user)).toBeNull();
  });
});

it("keeps one safe brief per story and filters duplicate and multi-story RSS text", () => {
  const first = {
    source: "Market &amp; Co",
    url: "https://publisher.test/story",
    publishedAt: "2026-02-02T12:00:00Z",
    title: "New &amp; old",
    description:
      "<script>ignore</script><b>Two reports</b> &#x26; more. [+20 chars]",
  };
  const news = normalizeArticles([
    null,
    first,
    { ...first, title: "Same link", url: first.url + "#other" },
    { ...first, url: "https://other.test" },
    { ...first, title: "Invalid", url: "javascript:alert(1)" },
    {
      ...first,
      title: "Only a title",
      url: first.url + "2",
      publishedAt: "2026-02-03",
      description: "&lt;ol&gt;unrelated stories&lt;/ol&gt;",
    },
    {
      ...first,
      title: "Third",
      url: first.url + "3",
      description: "Third",
      content: "word ".repeat(90),
    },
  ], null, Date.parse("2026-02-03T01:00:00Z"));
  expect(news).toHaveLength(3);
  expect(news[0]).toMatchObject({ title: "Only a title", brief: "" });
  expect(news[1]).toMatchObject({
    title: "New & old",
    source: "Market & Co",
    brief: "Two reports & more.",
  });
  expect(news[2].brief.length).toBeLessThanOrEqual(240);
  expect(news[2].brief.endsWith("…")).toBe(true);
});
