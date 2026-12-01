/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Browser tests without npm: launches the installed Chrome or Edge headless,
// drives it over the DevTools Protocol with Node's built-in WebSocket, and
// runs the suites in tests/browser/. The app is served under /mnemos/, as on
// GitHub Pages. Any 404, request to another origin or console error fails.
//   node scripts/test-browser.mjs
// Set CHROME_PATH to use a specific browser.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, startServer } from "./serve.mjs";

const BASE_PATH = "/mnemos/";
const SUITES = [
  // A page that runs its own tests and sets window.__testResults.
  { name: "storage (IndexedDB)", url: "tests/browser/store.html" },
  // The app, driven by an injected script that resolves to results.
  { name: "app: deck, cards, keyboard study, export, import, backup", url: "?debug=1", script: "tests/browser/app.e2e.js" },
  // At a phone-sized viewport, with the decks the previous suite made.
  { name: "accessibility and small screens", url: "?debug=1", script: "tests/browser/a11y.e2e.js", mobile: true },
  // Last, because it shuts the server down: check the cache, stop the
  // server, reload, and run again from the service worker alone.
  { name: "offline", url: "?debug=1", script: "tests/browser/offline-1.e2e.js", offlineScript: "tests/browser/offline-2.e2e.js" },
];
const TIMEOUT_MS = 90_000;

/** Keys the page can press through window.__key(name). */
const KEYS = {
  " ": { key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32 },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
  Enter: { key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
  ...Object.fromEntries(["1", "2", "3", "4"].map((d) => [d, { key: d, code: `Digit${d}`, text: d, windowsVirtualKeyCode: 48 + Number(d) }])),
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(/** @type {string} */ (p)));
  if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
  return /** @type {string} */ (found);
}

class Cdp {
  /** @param {string} wsUrl */
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new Cdp(ws);
  }
  /** @param {WebSocket} ws */
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>} */
    this.pending = new Map();
    /** @type {((msg: any) => void)[]} */
    this.listeners = [];
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(String(e.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = /** @type {any} */ (this.pending.get(msg.id));
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  /** @param {string} expression */
  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = await startServer({ port: 0, base: BASE_PATH });
  const port = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
  const origin = `http://127.0.0.1:${port}`;
  const base = origin + BASE_PATH;

  let failed = 0;
  let passed = 0;
  /** @param {string} suite @param {{ name: string, ok: boolean, detail?: string }[]} results */
  const report = (suite, results) => {
    console.log(`\n${suite}`);
    for (const r of results) {
      console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
      r.ok ? passed++ : failed++;
    }
  };

  // The server itself: only the sub-path is served, like GitHub Pages.
  const noSlash = await fetch(origin + BASE_PATH.slice(0, -1), { redirect: "manual" });
  const root = await fetch(origin + "/");
  const dot = await fetch(base + ".git/config");
  report("server at a sub-path", [
    { name: `${BASE_PATH.slice(0, -1)} redirects to ${BASE_PATH}`, ok: noSlash.status === 301 && noSlash.headers.get("location") === BASE_PATH },
    { name: "nothing is served outside the sub-path", ok: root.status === 404 },
    { name: "dotfiles are never served", ok: dot.status === 404 },
  ]);

  // A throwaway browser profile outside the project, removed afterwards.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mnemos-test-"));
  const browserPath = findBrowser();
  const browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-sync",
      "--disable-background-networking",
      "--disable-component-update",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Browser didn't start")), TIMEOUT_MS);
    browser.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    browser.once("exit", (code) => reject(new Error(`Browser exited (${code})`)));
  });
  const debugPort = new URL(wsUrl).port;

  try {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const page = targets.find((/** @type {any} */ t) => t.type === "page");
    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Network.enable");
    await cdp.send("Runtime.addBinding", { name: "__key" });
    /** @type {string[]} */
    const problems = [];
    let offline = false;
    cdp.listeners.push((msg) => {
      if (msg.method === "Runtime.exceptionThrown") problems.push(`exception: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
      if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) {
        problems.push(`console ${msg.params.type}: ${msg.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(" ")}`);
      }
      if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") problems.push(`browser log: ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`);
      if (msg.method === "Network.requestWillBeSent") {
        const url = msg.params.request.url;
        if (!url.startsWith(base) && !/^(data|blob|about|chrome-extension):/.test(url)) problems.push(`request outside ${base}: ${url}`);
      }
      if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
        problems.push(`HTTP ${msg.params.response.status}: ${msg.params.response.url}`);
      }
      if (msg.method === "Network.loadingFailed" && !offline && !msg.params.canceled) problems.push(`request failed: ${msg.params.errorText}`);
      if (msg.method === "Runtime.bindingCalled" && msg.params.name === "__key") {
        const k = KEYS[/** @type {keyof KEYS} */ (msg.params.payload)];
        (async () => {
          if (!k) return problems.push(`unknown test key ${msg.params.payload}`);
          await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...k });
          await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...k, text: undefined });
          await cdp.send("Runtime.evaluate", { expression: "window.__keyDone = (window.__keyDone ?? 0) + 1" });
        })().catch((err) => problems.push(`key ${msg.params.payload}: ${err.message}`));
      }
    });
    await cdp.send("Log.enable");

    console.log(`Browser: ${browserPath}`);
    for (const suite of SUITES) {
      problems.length = 0;
      const url = base + suite.url;
      /** @type {{ name: string, ok: boolean, detail?: string }[]} */
      let results;
      try {
        if (suite.mobile) {
          await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
        } else {
          await cdp.send("Emulation.clearDeviceMetricsOverride");
        }
        await cdp.send("Page.navigate", { url });
        const deadline = Date.now() + TIMEOUT_MS;
        const loaded = `document.readyState === "complete" && location.href === ${JSON.stringify(url)}`;
        while (!(await cdp.evaluate(loaded).catch(() => false))) {
          if (Date.now() > deadline) throw new Error("page didn't load");
          await sleep(100);
        }
        if (suite.script) {
          results = await cdp.evaluate(fs.readFileSync(path.join(ROOT, suite.script), "utf8"));
          if (suite.offlineScript) {
            offline = true;
            server.closeAllConnections();
            await new Promise((r) => server.close(r));
            const down = await fetch(base).then(() => false, () => true);
            results.push({ name: "the local server is stopped", ok: down });
            await cdp.send("Page.reload", { ignoreCache: true });
            await sleep(500);
            while (!(await cdp.evaluate(loaded).catch(() => false))) {
              if (Date.now() > deadline) throw new Error("page didn't load offline");
              await sleep(100);
            }
            results.push(...(await cdp.evaluate(fs.readFileSync(path.join(ROOT, suite.offlineScript), "utf8"))));
          }
        } else {
          while (!(results = await cdp.evaluate("window.__testResults"))) {
            if (Date.now() > deadline) throw new Error("timed out");
            await sleep(100);
          }
        }
      } catch (err) {
        results = [{ name: "suite ran to the end", ok: false, detail: err instanceof Error ? err.message : String(err) }];
      }
      await sleep(100);
      results.push(...problems.map((p) => ({ name: "no 404s, outside requests or console errors", ok: false, detail: p })));
      if (!problems.length) results.push({ name: "no 404s, outside requests or console errors", ok: true });
      report(suite.name, results);
    }
    cdp.close();
  } finally {
    const exited = new Promise((r) => browser.once("exit", r));
    browser.kill();
    server.close();
    await Promise.race([exited, sleep(5000)]);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
