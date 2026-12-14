// @vitest-environment node
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { expect, it, vi } from "vitest";

it("routes an alert push to Alerts and still opens Chat for existing empty notifications", async () => {
  const origin = "https://dashboard.test";
  const listeners = {};
  const tab = {
    url: origin + "/alerts/",
    focus: vi.fn(),
    postMessage: vi.fn(),
  };
  const registration = { scope: origin, showNotification: vi.fn() };
  const clients = { matchAll: async () => [tab], openWindow: vi.fn() };
  const { outputFiles } = await build({
    entryPoints: ["src/service-worker.js"],
    bundle: true,
    write: false,
    plugins: [
      {
        name: "service-worker-manifest",
        setup(builder) {
          builder.onResolve({ filter: /^\$service-worker$/ }, () => ({
            path: "assets",
            namespace: "manifest",
          }));
          builder.onLoad({ filter: /.*/, namespace: "manifest" }, () => ({
            contents:
              'export const base="", build=[], files=[], version="test";',
          }));
        },
      },
    ],
  });
  const self = {
    location: { origin },
    registration,
    clients,
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
  };
  runInNewContext(outputFiles[0].text, { self, URL });
  const notify = async (data) => {
    let completion;
    const waitUntil = (promise) => {
      completion = promise;
    };
    listeners.push({ data, waitUntil });
    await completion;
    const [title, options] = registration.showNotification.mock.lastCall;
    listeners.notificationclick({
      notification: { ...options, close: vi.fn() },
      waitUntil,
    });
    await completion;
    return title;
  };
  expect(await notify({ text: () => "alerts" })).toBe("Market alert");
  expect(registration.showNotification.mock.lastCall[1]).toMatchObject({
    renotify: true,
    tag: "market-alerts",
  });
  expect(tab.focus).toHaveBeenCalledOnce();
  expect(tab.postMessage).toHaveBeenCalledWith({ type: "refresh-alerts" });
  expect(clients.openWindow).not.toHaveBeenCalled();
  expect(await notify()).toBe("Community chat");
  expect(clients.openWindow).toHaveBeenCalledWith(origin + "/chat");
  expect(await notify({ text: () => "test:alerts" })).toBe(
    "Market alert · Test",
  );
  expect(tab.postMessage).toHaveBeenCalledWith({
    type: "push-test",
    topic: "alerts",
    shown: true,
  });
  expect(registration.showNotification.mock.lastCall[1]).toMatchObject({
    tag: "test-market-alerts",
  });
  registration.showNotification.mockRejectedValueOnce(new Error("Blocked"));
  await notify({ text: () => "test:chat" });
  expect(tab.postMessage).toHaveBeenCalledWith({
    type: "push-test",
    topic: "chat",
    shown: false,
  });
  await notify({ text: () => "https://untrusted.test/" });
  expect(clients.openWindow).toHaveBeenLastCalledWith(origin + "/chat");
});
