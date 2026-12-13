import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import HeadlineList from "../src/ui/HeadlineList.svelte";

afterEach(cleanup);
const stories = Array.from({ length: 8 }, (_, index) => ({
  title: (index % 2 ? "Market crash " : "Bitcoin gains ") + index,
  brief: "A short publisher summary " + index,
  publishedAt: new Date(Date.UTC(2026, 0, 2, 12 - index)).toISOString(),
  url: "https://example.org/story/" + index,
  source: "Example",
}));
it("keeps the feed short, reveals more articles and filters all stories by tone", async () => {
  render(HeadlineList, { asset: "bitcoin", articles: stories });
  expect(screen.getAllByRole("link")).toHaveLength(5);
  const first = screen.getAllByRole("link")[0];
  expect(first).toHaveAttribute("href", stories[0].url);
  expect(first).toHaveAttribute("rel", "noopener noreferrer");
  await fireEvent.click(screen.getByRole("button", { name: /Show 3 more/ }));
  expect(screen.getAllByRole("link")).toHaveLength(stories.length);
  await fireEvent.click(screen.getByRole("button", { name: /negative/i }));
  expect(screen.getAllByRole("link")).toHaveLength(4);
  expect(screen.queryByText(/Bitcoin gains/)).toBeNull();
  await fireEvent.click(screen.getByRole("button", { name: /neutral/i }));
  await fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(screen.getAllByRole("link")).toHaveLength(5);
});
it("explains an empty asset feed without inventing headlines or sentiment", () => {
  render(HeadlineList, { asset: "ethereum", articles: [] });
  expect(
    screen.getByText(/No recent headlines available for Ethereum/),
  ).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
});
