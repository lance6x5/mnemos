/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Checks on the project as a whole: versions agree, the offline cache lists
// every app file, URLs are relative (for GitHub Pages), headers, contrast.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const pkg = JSON.parse(read("package.json"));

/** Every file under a folder, as forward-slash paths relative to ROOT. */
function walk(rel) {
  return fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${rel}/${e.name}`) : [`${rel}/${e.name}`],
  );
}

test("package.json is private, dependency-free and module-typed", () => {
  assert.equal(pkg.name, "mnemos");
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, "module");
  assert.equal(pkg.license, "UNLICENSED");
  assert.equal(pkg.author, "Silverlight DevTech");
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  for (const s of ["serve", "test", "typecheck"]) assert.ok(pkg.scripts[s], `script ${s}`);
});

test("the version is the same everywhere", () => {
  const sw = read("sw.js").match(/const VERSION = "([^"]+)"/)?.[1];
  const app = read("src/app/version.js").match(/export const VERSION = "([^"]+)"/)?.[1];
  const changelog = read("CHANGELOG.md").match(/^## (\S+) — /m)?.[1];
  assert.equal(sw, pkg.version, "sw.js VERSION");
  assert.equal(app, pkg.version, "src/app/version.js VERSION");
  assert.equal(changelog, pkg.version, "newest CHANGELOG.md entry");
});

test("the service worker caches every app file, and only files that exist", () => {
  const list = [...read("sw.js").matchAll(/^\s+"([^"]+)",$/gm)].map((m) => m[1]);
  const expected = ["index.html", "manifest.webmanifest", ...walk("src"), ...walk("icons")];
  for (const f of expected) assert.ok(list.includes(f), `${f} missing from sw.js ASSETS`);
  for (const f of list) if (f !== "./") assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} in sw.js doesn't exist`);
});

test("every URL is relative, so the app works under /mnemos/", () => {
  const html = read("index.html");
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    assert.ok(!m[1].startsWith("/") && !/^[a-z]+:\/\//i.test(m[1]), `index.html: ${m[1]}`);
  }
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.startsWith("/"), icon.src);
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)), icon.src);
  }
  assert.match(read("src/app/main.js"), /register\("sw\.js"\)/);
  for (const f of walk("src").filter((f) => f.endsWith(".js"))) {
    for (const m of read(f).matchAll(/^(?:import|export)\b[^;]*?\bfrom\s*"([^"]+)"/gm)) assert.ok(m[1].startsWith("."), `${f}: ${m[1]}`);
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(read(f)), `${f} makes no network requests`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, ".nojekyll")));
});

test("the page allows only its own origin", () => {
  const csp = read("index.html").match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self';/);
  assert.ok(!/https?:|\*|unsafe-inline|unsafe-eval/.test(csp), csp);
});

test("every first-party source file starts with the copyright header", () => {
  const files = [
    "index.html", "sw.js", "start.cmd", "start.command", "README.md", ".gitignore", ".gitattributes",
    ...walk("src"), ...walk("scripts"), ...walk("tests"), "icons/icon.svg",
  ].filter((f) => !f.endsWith(".png"));
  for (const f of files) {
    const head = read(f).split("\n").slice(0, 3).join("\n");
    assert.match(head, /Mnemos · © 2026 Silverlight DevTech\. All rights reserved\./, f);
  }
});

test("no stray names in the project", () => {
  // Built from character codes so this file doesn't contain them itself.
  const words = [[114, 178], [114, 45, 115, 113, 117, 97, 114, 101, 100], [114, 97, 106, 97, 110]].map((c) => String.fromCharCode(...c));
  const pattern = new RegExp(`${words.join("|")}|\\b${String.fromCharCode(114, 50)}\\b`, "i");
  const files = walk(".").filter((f) => !/\/(\.git|node_modules)\//.test(f) && !f.endsWith(".png"));
  for (const f of files) assert.ok(!pattern.test(read(f)), `${f} mentions a name it shouldn't`);
});

// WCAG 2.x contrast for the theme colours in styles.css.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("theme colours meet WCAG AA contrast in light and dark", () => {
  const css = read("src/ui/styles.css");
  const light = css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)"));
  const dark = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
  for (const [name, block] of [["light", light], ["dark", dark]]) {
    const v = Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
    const pairs = [
      ["text", "bg"], ["text", "surface"], ["text", "surface-2"], ["muted", "bg"], ["muted", "surface"], ["muted", "surface-2"],
      ["link", "bg"], ["link", "surface"], ["on-brand", "brand"], ["on-brand", "brand-hover"], ["danger", "surface"], ["on-danger", "danger"],
      ["again", "surface"], ["hard", "surface"], ["good", "surface"], ["easy", "surface"],
      ["new", "surface"], ["learn", "surface"], ["review", "surface"], ["on-mark", "mark"], ["text", "brand-soft"], ["muted", "brand-soft"],
    ];
    for (const [fg, bg] of pairs) {
      assert.ok(v[fg] && v[bg], `${name}: --${fg} and --${bg} defined`);
      const ratio = contrast(v[fg], v[bg]);
      assert.ok(ratio >= 4.5, `${name}: --${fg} on --${bg} is ${ratio.toFixed(2)}:1`);
    }
    // Focus ring and control borders against the page (non-text, 3:1).
    for (const [fg, bg] of [["focus", "bg"], ["focus", "surface"], ["border-strong", "surface"]]) {
      assert.ok(contrast(v[fg], v[bg]) >= 3, `${name}: --${fg} on --${bg}`);
    }
  }
});
