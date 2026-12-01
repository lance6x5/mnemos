/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Offline, part 2: runs after the server is stopped and the page reloaded.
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
  check("the app opens offline", await waitFor(() => window.__mnemos?.ready));
  check("decks are still there after reloading", window.__mnemos?.data.decks.length === 3, window.__mnemos?.data.decks.length);
  check("styles loaded offline", getComputedStyle(document.body).display === "flex");
  check("the decks list renders offline", document.querySelectorAll("#deck-list .deck").length === 3);
  return results;
})();
