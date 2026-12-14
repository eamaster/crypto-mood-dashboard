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
  levels = { support: 90, resistance: 109 },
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
    levels,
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
    [{ ai: -1, news: 1 }, "conflict"],
    [{ ai: 1, news: -1 }, "conflict"],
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
  it.each([
    [1, 56, 97, 102, "BUY"],
    [-1, 44, 103, 98, "SELL"],
  ])(
    "accepts measured follow-through without optional feeds (%i)",
    (closeDirection, rsi, sma50, close, action) => {
      const context = {
        closeDirection,
        rsi,
        sma50,
        close,
        quote: close,
        ai: null,
        news: null,
      };
      expect(setup(context)).toMatchObject({
        action,
        supportVotes: ["momentum"],
      });
      expect(setup({ ...context, closeDirection: 0 }).action).toBe("WAIT");
      expect(setup({ ...context, ai: -closeDirection }).action).toBe(action);
      expect(
        setup({ ...context, ai: -closeDirection, news: 0.5 * closeDirection })
          .action,
      ).toBe(action);
    },
  );
  it("counts AI once when the trend, close and current pattern agree", () => {
    expect(setup({ ai: -1, news: 1, patterns: ["Hammer"] })).toMatchObject({
      action: "BUY",
      supportVotes: ["pattern", "news"],
    });
    expect(
      setup({
        ai: 0.6,
        news: null,
        patterns: ["Bearish Reversal"],
        quote: 98,
        close: 98,
        sma50: 104,
        rsi: 36,
      }),
    ).toMatchObject({
      action: "SELL",
      supportVotes: ["pattern"],
    });
  });
  it("explains the BTC screenshot's range break even with a contrary AI vote", () => {
    const scenario = {
      close: 47302.4,
      quote: 46873.97,
      sma20: 47663.33,
      sma50: 47793.7,
      rsi: 42.4,
      ai: 1,
      news: -0.11,
      bands: { lower: 47149.25, upper: 48177.4 },
      levels: { support: 47108.6, resistance: 48232.3 },
    };
    expect(setup(scenario)).toMatchObject({
      action: "WAIT",
      reason: "extended",
      watch: { price: 47149.25, op: ">" },
    });
  });
  it("shows only supporting inputs and carries the displayed price into the alert", () => {
    const inputs = { sma20: 100.33250000000001, news: -0.1, ai: 1 };
    expect(setup(inputs).reason).toBe("conflict");
    const plan = setup({ ...inputs, closeDirection: 1 });
    expect(plan.supportVotes).toEqual(["momentum", "ai"]);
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
