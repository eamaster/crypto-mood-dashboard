import { frames, settings } from "../config/constants";

export const settlementFrame = "24H";
export const settlementInterval = frames[settlementFrame].minutes * 60000;
export function settlementTime(now, hours) {
  return (
    Math.ceil((now + hours * 3600000) / settlementInterval) * settlementInterval
  );
}
export function predictionPoints({ direction, ai, result }) {
  if (!result || result !== direction) return 0;
  const beatAI =
    (ai === "BEARISH" && result === "UP") ||
    (ai === "BULLISH" && result === "DOWN");
  return settings.points.correct + (beatAI ? settings.points.beatAI : 0);
}
export const patternEvent = (coin, frame, time, pattern) =>
  ["pattern", coin, frame, time, pattern].join(":");

export function resultLabel(pick) {
  if (!pick.result) return "Pending";
  if (pick.result === "VOID") return "No closing price · Void";
  if (pick.result === "FLAT") return "Tie · 0 pts";
  return pick.result === pick.direction
    ? "Correct · +" + (pick.awarded ?? predictionPoints(pick)) + " pts"
    : "Closed " + pick.result.toLowerCase() + " · 0 pts";
}
