import { frames } from "../config/constants";
import { currentGuide, displayLevel } from "./market-guide";

// These are conditions for a simulated setup, never instructions for the order engine.
// The weighted consensus picks a direction. Independent checks can only veto it.
export function tradePlan({ ta, signal, levels, price, frame, asOf }, last) {
  const interval = frames[frame].minutes * 60000;
  const closedAt = last?.time + interval;
  const nextClose = closedAt + interval;
  const wait = (reason) => ({ action: "WAIT", reason, closedAt, nextClose });
  if (
    !Number.isFinite(asOf) ||
    !currentGuide({ price }, asOf) ||
    !Number.isFinite(closedAt) ||
    closedAt > asOf ||
    nextClose <= asOf
  )
    return wait("stale");

  const { support, resistance } = levels ?? {};
  const { sma20: pivot, sma50, bands, rsi } = ta;
  if (
    ![
      support,
      resistance,
      pivot,
      sma50,
      bands?.lower,
      bands?.upper,
      last.close,
    ].every((n) => Number.isFinite(n) && n > 0) ||
    !Number.isFinite(rsi) ||
    rsi < 0 ||
    rsi > 100 ||
    support >= resistance
  )
    return wait("incomplete");

  // Only use levels inside both the recent trading range and the volatility bands.
  const floor = Math.max(support, bands.lower);
  const ceiling = Math.min(resistance, bands.upper);
  if (floor >= pivot || pivot >= ceiling) return wait("incomplete");
  const { votes } = signal;
  const side =
    signal.label === "Bullish" ? 1 : signal.label === "Bearish" ? -1 : 0;
  const quote = price.price;
  const sameSide = (value) => (value - pivot) * side > 0;
  const stretched = (value) => (side > 0 ? value >= ceiling : value <= floor);
  const supportVotes = ["ai", "pattern", "news"].filter(
    (key) => votes[key] * side > 0,
  );
  let reason;
  if (!side) reason = "mixed";
  else if (votes.trend !== side) reason = "trend";
  else if (votes.ai === -side) reason = "ai";
  else if (votes.pattern === -side) reason = "pattern";
  else if (votes.momentum === -side) reason = "momentum";
  else if (!sameSide(last.close) || !sameSide(quote)) reason = "cross";
  else if (stretched(quote) || stretched(last.close)) reason = "extended";
  else if (!supportVotes.length) reason = "unconfirmed";

  // An alert is a reminder to reassess a level. A quote alone cannot confirm a close.
  const boundary =
    quote >= ceiling
      ? ceiling
      : quote <= floor
        ? floor
        : quote === pivot
          ? side < 0
            ? floor
            : ceiling
          : pivot;
  const watch = displayLevel(boundary);
  return {
    ...(reason
      ? wait(reason)
      : {
          action: side > 0 ? "BUY" : "SELL",
          reason: "confirmed",
          supportVotes,
          closedAt,
          nextClose,
        }),
    pivot,
    floor,
    ceiling,
    watch: {
      price: watch,
      op:
        watch > quote ||
        (watch === quote && (boundary > quote || quote === floor))
          ? ">"
          : "<",
    },
  };
}
