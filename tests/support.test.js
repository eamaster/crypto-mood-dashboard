import { readFileSync } from "node:fs";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { donationPage, support } from "../src/config/support";
import ProjectSupport from "../src/ui/ProjectSupport.svelte";

// jsdom does not implement the native dialog methods.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value() {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value() {
        this.open = false;
        this.dispatchEvent(new Event("close"));
      },
    },
  });
});
afterEach(() => {
  cleanup();
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([true, false])(
  "opens only on request and identifies the hosted recipient (compact %s)",
  async (compact) => {
    render(ProjectSupport, { compact });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: support.label })).toBeNull();
    const trigger = screen.getByRole("button", {
      name: compact ? "Support" : "Support this project",
    });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: support.title });
    expect(dialog).toHaveAccessibleDescription(support.description);
    const link = within(dialog).getByRole("link", { name: support.label });
    expect(link).toHaveAttribute("href", support.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleDescription(/Dreamwebapp.*new tab/);
    expect(fetch).not.toHaveBeenCalled();
    await fireEvent.click(
      within(dialog).getByRole("button", { name: "Not now" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  },
);

it("removes the payment link offline and restores it on reconnect", async () => {
  render(ProjectSupport);
  await fireEvent.click(screen.getByRole("button"));
  const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await fireEvent.offline(window);
  expect(screen.getByRole("status")).toHaveTextContent(support.offline);
  expect(screen.queryByRole("link")).toBeNull();
  network.mockReturnValue(true);
  await fireEvent.online(window);
  expect(screen.getByRole("link", { name: support.label })).toHaveAttribute(
    "href",
    support.url,
  );
  expect(
    within(screen.getByRole("dialog")).getByRole("link", {
      name: /^Star on GitHub/,
    }),
  ).toHaveAttribute("href", support.repository);
});

it("accepts only one donation handle and keeps the app, GitHub and README aligned", () => {
  for (const value of [
    "",
    null,
    "../other",
    "%2F",
    "recipient?next=evil",
    "https://example.org",
    "a#b",
    "a/b",
  ])
    expect(donationPage(value)).toBeNull();
  const url = new URL(support.url);
  expect(url.origin).toBe("https://nowpayments.io");
  expect(url.pathname).toBe("/donation/hesam_innovation");
  expect(url.search + url.hash + url.username + url.password).toBe("");
  expect(readFileSync(".github/FUNDING.yml", "utf8").trim()).toBe(
    'custom: ["' + url.href + '"]',
  );
  const readme = readFileSync("README.md", "utf8");
  expect(readme.split(url.href)).toHaveLength(2);
  expect(readme).toContain("[" + support.label + "](" + url.href + ")");
});

it("links to the public repository without any tracking or automatic star action", async () => {
  render(ProjectSupport);
  const match = { name: /^Star on GitHub/ };
  const footerLink = screen.getByRole("link", match);
  await fireEvent.click(screen.getByRole("button", { name: support.label }));
  const dialogLink = within(screen.getByRole("dialog")).getByRole(
    "link",
    match,
  );
  expect(dialogLink).toHaveAccessibleName(
    support.starLabel + " " + support.starHint,
  );
  for (const link of [footerLink, dialogLink]) {
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/eamaster/crypto-mood-dashboard",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(readFileSync("README.md", "utf8")).toContain(
    "](" + support.repository + ")",
  );
});
