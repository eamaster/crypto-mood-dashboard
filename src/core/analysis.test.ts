import { it, expect } from "vitest";
import { rsiWilder, sma, bollinger } from "./indicators";
import { consensus, indicators, patterns } from "./analysis";
it("seeds Wilder once and smooths each later close", () => {
  expect(rsiWilder([1, 2, 3, 2, 3], 2)).toBeCloseTo(75);
  expect(rsiWilder(Array(16).fill(90))).toBe(50);
  expect(sma([1, NaN], 2)).toBeNull();
  expect(bollinger([1, 2], 0)).toBeNull();
});
it("recognizes candle bodies and wicks", () => {
  const c = { time: 1, open: 10, close: 11, high: 11.1, low: 7 };
  expect(patterns(c)).toContain("Hammer");
  expect(patterns({ ...c, open: 11 })).toEqual(["Doji"]);
  expect(patterns({ ...c, low: 9.9, high: 14 })).toContain("Shooting Star");
});
it("renormalizes when news or AI are absent", () => {
  const candles = Array.from({ length: 60 }, (_, i) => ({
    time: i,
    open: 100 + i,
    close: 100 + i,
    low: 99 + i,
    high: 101 + i,
  }));
  const ta = indicators(candles);
  expect(ta.sma50).toBe(134.5);
  expect(ta.sma20).toBe(149.5);
  expect(consensus(ta, null, null).score).toBeCloseTo(1 / 6);
  expect(consensus(ta, -1, -1).label).toBe("Bearish");
});

it("finds the latest visible match without carrying an earlier vote forward", () => {
  const hammer = { time: 1, open: 10, close: 11, high: 11.1, low: 7 };
  const plain = { time: 2, open: 11, close: 12, high: 13, low: 10 };
  const ta = indicators([hammer,plain]);
  expect(ta.latestPattern).toEqual({time:1,names:["Hammer"]});
  expect(ta.patterns).toEqual([]);
  expect(consensus(ta,null,null).votes.pattern).toBe(0);
  expect(indicators([hammer,plain],1).latestPattern).toBeNull();
  expect(indicators([]).latestPattern).toBeNull();
});

it("recognizes engulfing reversals in both directions and balances contradictory patterns", () => {
  const down = { time: 1, open: 11, close: 10, low: 9, high: 12 };
  const up = { time: 2, open: 10, close: 11, low: 9, high: 12 };
  expect(patterns(up, down)).toEqual(["Bullish Reversal"]);
  expect(patterns(down, up)).toEqual(["Bearish Reversal"]);
  expect(patterns({ ...down, close: 10.25 }, up)).toEqual([]);
  const ta = indicators([up, down]);
  expect(consensus(ta, null, null).votes.pattern).toBe(-1);
  expect(consensus({ ...ta, patterns: ["Hammer", ...ta.patterns] }, null, null).votes.pattern).toBe(0);
});
