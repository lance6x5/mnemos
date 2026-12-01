/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Service worker: keeps a copy of the app so it opens offline. It caches only
// the app's own files; cards live in IndexedDB and are never fetched or sent.
// VERSION must equal package.json's version (a unit test checks). Bump it
// whenever the app's files change, so browsers pick up the new copy.

const VERSION = "0.1.1";
const CACHE = `mnemos-${VERSION}`;
const ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "src/ui/styles.css",
  "src/app/dom.js",
  "src/app/main.js",
  "src/app/store.js",
  "src/app/version.js",
  "src/core/backup.js",
  "src/core/cloze.js",
  "src/core/csv.js",
  "src/core/format.js",
  "src/core/model.js",
  "src/core/samples.js",
  "src/core/scheduler.js",
  "src/core/stats.js",
  "src/core/time.js",
];

/** @type {any} */
const sw = self;

sw.addEventListener("install", (/** @type {any} */ event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener("activate", (/** @type {any} */ event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mnemos-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener("fetch", (/** @type {any} */ event) => {
  /** @type {Request} */
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === "navigate") {
          const page = await cache.match("index.html");
          if (page) return page;
        }
        throw err;
      }
    })(),
  );
});
