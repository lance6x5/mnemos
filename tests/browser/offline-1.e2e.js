/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Offline, part 1: wait until the service worker controls the page and has
// cached the app. scripts/test-browser.mjs then stops the server, reloads,
// and runs offline-2.e2e.js.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : String(detail ?? "") });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 15000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = await fn();
      if (v) return v;
      await sleep(50);
    }
    return null;
  };
  await waitFor(() => window.__mnemos?.ready);
  await navigator.serviceWorker.ready;
  check("the service worker controls the page", await waitFor(() => navigator.serviceWorker.controller));
  const keys = await caches.keys();
  const name = keys.find((k) => k === `mnemos-${window.__mnemos.VERSION}`);
  check("the cache is named after the version", name, keys.join(", "));
  const cache = name ? await caches.open(name) : null;
  const cached = cache ? (await cache.keys()).map((r) => new URL(r.url).pathname) : [];
  check("the app shell is cached", cached.includes("/mnemos/") && cached.includes("/mnemos/src/app/main.js") && cached.includes("/mnemos/icons/icon-192.png"), cached.join(", "));
  check("decks exist before going offline", window.__mnemos.data.decks.length === 3, window.__mnemos.data.decks.length);
  return results;
})();
