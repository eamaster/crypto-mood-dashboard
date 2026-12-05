import { base, build, files, version } from "$service-worker";

const prefix = "crypto-mood:" + self.registration.scope + ":";
const cacheName = prefix + version;
const offline = base + "/offline.html";
const assets = new Set([...build, ...files].filter(path => !path.split("/").some(segment => segment.startsWith("."))));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets])));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cached = await (await caches.open(cacheName)).match(offline);
      // A host can redirect offline.html to a clean URL. Navigations need a fresh, non-redirected response.
      return new Response(cached.body, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }));
  } else if (assets.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.pathname)) || fetch(request)));
  }
});
