import { describe, expect, it } from "vitest";
import { consensus } from "../src/core/analysis";
import { priceLabel } from "../src/ui/market-display";
import { tradePlan } from "../src/core/trade-plan";
import {
  predictionPoints,
  resultLabel,
  settlementTime,
} from "../src/core/quest";
import { frames, settings } from "../src/config/constants";

const now = Date.UTC(2026, 0, 2);
function setup({
  frame = "7D",
  quote = 102,
  close = 102,
  age = 0,
  lag = 0,
  news = 0.5,
  ai = 1,
  ...overrides
} = {}) {
  const ta = {
    sma20: 100,
    sma50: 97,
    rsi: 54,
    patterns: [],
    bands: { lower: 92, upper: 108 },
    ...overrides,
  };
  const context = {
    frame,
    ta,
    asOf: now,
    price: { price: quote, timestampMs: now - age },
    levels: { support: 90, resistance: 109 },
    signal: consensus(ta, news, ai),
  };
  return tradePlan(context, {
    time: now - frames[frame].minutes * 60000 - lag,
    close,
  });
}
describe("paper trading signal", () => {
  it.each(Object.keys(frames))(
    "uses the selected %s candle, not a fixed time window",
    (frame) => {
      expect(setup({ frame })).toMatchObject({
        action: "BUY",
        reason: "confirmed",
        pivot: 100,
        floor: 92,
        ceiling: 108,
        closedAt: now,
        nextClose: now + frames[frame].minutes * 60000,
        watch: { price: 100, op: "<" },
      });
    },
  );
  it("recognizes a confirmed exit and a reminder above the quote", () => {
    expect(
      setup({ sma50: 103, ai: -1, news: -0.5, quote: 98, close: 98 }),
    ).toMatchObject({ action: "SELL", watch: { price: 100, op: ">" } });
  });
  it("needs confirmation even when the trend alone produces a bullish consensus", () => {
    const partial = {
      ai: null,
      news: null,
      latestPattern: { names: ["Hammer"] },
    };
    expect(setup(partial)).toMatchObject({
      action: "WAIT",
      reason: "unconfirmed",
    });
    expect(setup({ ...partial, patterns: ["Hammer"] }).action).toBe("BUY");
    expect(setup({ ...partial, news: 0.4 }).action).toBe("BUY");
  });
  it.each([
    [{ ai: -1, news: 1, patterns: ["Hammer"] }, "ai"],
    [{ ai: 1, news: 1, patterns: ["Bearish Reversal"] }, "pattern"],
    [{ ai: 1, news: 1, rsi: 75 }, "momentum"],
    [{ quote: 99 }, "cross"],
    [{ close: 99 }, "cross"],
    [{ quote: 108 }, "extended"],
    [{ close: 110 }, "extended"],
    [{ ai: -1, news: -1 }, "mixed"],
    [{ sma50: 100 }, "trend"],
    [{ bands: null }, "incomplete"],
    [{ rsi: null }, "incomplete"],
    [{ age: -1000 }, "stale"],
    [{ age: settings.marketTTL * 1000 + 1 }, "stale"],
    [{ lag: frames["7D"].minutes * 60000 }, "stale"],
    [{ lag: -1 }, "stale"],
  ])("waits for %o (%s)", (options, reason) => {
    const plan = setup(options);
    expect(plan).toMatchObject({ action: "WAIT", reason });
    if (["stale", "incomplete"].includes(reason))
      expect(plan.watch).toBeUndefined();
  });
  it("shows only supporting inputs and carries the displayed price into the alert", () => {
    const plan = setup({ sma20: 100.33250000000001, news: -0.1, ai: 1 });
    expect(plan.supportVotes).toEqual(["ai"]);
    expect(plan.watch).toEqual({ price: 100.33, op: "<" });
    expect(priceLabel(plan.pivot)).toBe("$" + plan.watch.price);
    expect(priceLabel(0.14324501)).toBe("$0.14325");
  });
  it("watches for a return inside the range after an extreme", () => {
    expect(setup({ quote: 92 }).watch).toEqual({ price: 92, op: ">" });
    expect(setup({ quote: 109 }).watch).toEqual({ price: 108, op: "<" });
  });
});

describe("prediction feedback", () => {
  it("uses the first quarter-hour close on or after the selected horizon", () => {
    expect(settlementTime(now, 1)).toBe(now + 3600000);
    expect(settlementTime(now + 1, 4)).toBe(now + 4 * 3600000 + 900000);
  });
  it("uses actual credits for historical predictions and distinguishes ties and missed data", () => {
    const pick = { direction: "UP", result: "UP", ai: "BEARISH" };
    expect(predictionPoints(pick)).toBe(
      settings.points.correct + settings.points.beatAI,
    );
    expect(predictionPoints({ ...pick, ai: "BULLISH" })).toBe(
      settings.points.correct,
    );
    expect(resultLabel({ ...pick, awarded: 10 })).toBe("Correct · +10 pts");
    for (const result of ["FLAT", "VOID", "DOWN", null])
      expect(predictionPoints({ ...pick, result })).toBe(0);
    expect(resultLabel({ ...pick, result: "VOID" })).toContain("Void");
    expect(resultLabel({ ...pick, result: "FLAT" })).toContain("Tie");
  });
});
