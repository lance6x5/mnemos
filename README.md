<!-- Mnemos · © 2026 Silverlight DevTech. All rights reserved. -->
# Mnemos

Private spaced-repetition flashcards: a light, friendly alternative to Anki, from the
**Learn** collection by Silverlight DevTech. Your decks stay in your browser on your device;
nothing is uploaded and there's no account.

**Use it online: https://lance6x5.github.io/mnemos/**

## What it does

- **Decks and cards.** Basic cards (front and back) and cloze cards: `{{c1::Paris}} is the capital
  of {{c2::France}}` makes two cards; `{{c1::Paris::city}}` adds a hint. Simple formatting:
  `**bold**`, `*italics*`, `` `code` `` and line breaks. Tags, and search across all cards
  (`tag:spanish` matches a tag).
- **Study.** Again, Hard, Good and Easy with the keyboard: <kbd>Space</kbd> shows the answer (and
  answers Good once it's shown), <kbd>1</kbd>–<kbd>4</kbd> answer. Each deck has a daily new-card
  limit (20 by default). Due counts per deck, and a summary at the end of each session.
- **Progress.** Streak, cards due today, tomorrow and this week, and a 30-day retention chart
  (plain SVG, with a table version for screen readers).
- **Import and export.** CSV or TSV (`front,back[,tags]`) with a preview before importing; export
  any deck as CSV; download a full JSON backup and restore it. Three sample decks to try.
- **Offline and installable.** A service worker keeps a copy of the app, and the manifest lets
  you install it from the browser's menu.

## Where your cards are kept

In this browser's IndexedDB, on this device only. That's private, but it also means
**clearing the site's data in the browser deletes your decks**, and they don't move between
browsers or devices by themselves. The app reminds you to download a backup (Import & backup →
Download backup) if you haven't for a week. Restoring a backup on another browser moves
everything, schedules and history included.

## Scheduling: SM-2

Mnemos uses SM-2 (the SuperMemo 2 algorithm) with Anki-style learning steps. The code and its
constants are in `src/core/scheduler.js`.

| Card | Again | Hard | Good | Easy |
| --- | --- | --- | --- | --- |
| New or learning (steps 1 min, 10 min) | back to step 1 (1 min) | repeat the step (first step: 5.5 min) | next step; after the last, review in 1 day | review in 4 days |
| Review (interval *I*, ease *E*, starts at 2.5) | lapse: *E* − 0.20, *I* halved, relearn in 10 min | *I* × 1.2, *E* − 0.15 | *I* × *E* | *I* × *E* × 1.3, *E* + 0.15 |
| Relearning (step 10 min) | stays at 10 min | 10 min | back to review at the halved interval | review at that interval + 1 day |

Each answer is at least a day longer than the next-lower button's, ease never falls below 1.3,
and intervals are capped at 100 years. Review cards fall due at local midnight, so a card is
due for the whole day. Learning cards due within 20 minutes are shown early instead of waiting.

## Run it on your computer

It needs a local web server (browsers don't run module scripts from `file://`).

- **Windows:** double-click `start.cmd`. It uses Node.js if installed, otherwise PowerShell's
  built-in server, and opens http://localhost:5186/.
- **Mac or Linux:** double-click `start.command` (or run `./start.command`). Needs Node.js 22+.
- **Any system with Node.js 22+:** `node scripts/serve.mjs` and open http://localhost:5186/.
  `--port=5200` picks another port, `--open` opens the browser, and `--base=mnemos` serves
  the app under a sub-path, as on GitHub Pages: http://localhost:5186/mnemos/. (`--base=/mnemos/`
  works too, except in Git Bash, which rewrites arguments that start with `/`.)

There's nothing to install: no npm packages, no build step, no frameworks or CDNs. Plain ES
modules with `// @ts-check` and JSDoc types.

## Test

```sh
node --test "tests/unit/**/*.test.js"   # or: npm test
node scripts/typecheck.mjs              # uses the TypeScript inside VS Code; set TYPESCRIPT_PATH otherwise
node scripts/test-browser.mjs           # headless Chrome or Edge; set CHROME_PATH otherwise
```

- Unit tests (Node's built-in runner): the scheduler (intervals, ease, lapses, due dates),
  cloze parsing, CSV parsing (quotes, commas, line breaks, BOM), the backup round trip, safe
  rendering (no HTML injection), the version numbers, the offline file list, colour contrast
  and the copyright headers.
- Browser tests serve the app at `/mnemos/`, like GitHub Pages, then create a deck, add cards,
  study with the keyboard, export and import CSV, back up and restore, check accessibility
  basics, and reload with the server stopped to check offline use. Any 404, request to another
  origin, or console error fails the run.

## Publish

The app is static and every URL in it is relative, so it works from any sub-path. GitHub Pages
serves the repository root (`.nojekyll` turns off Jekyll). When the app's files change, bump
the version in `package.json`, `src/app/version.js` and `sw.js` together (a test checks they
match), and add a `CHANGELOG.md` entry.

## Layout

```
index.html, manifest.webmanifest, sw.js   the app shell, install manifest, offline cache
src/core/    scheduler, cloze, formatting, CSV, backup, stats, samples (no DOM; unit tested)
src/app/     the UI (main.js), IndexedDB storage, DOM helpers, version
src/ui/      styles.css: light and dark themes
icons/       app icons (scripts/make-icons.mjs draws them)
scripts/     local server, type check, browser tests, icon drawing
tests/       unit/ for node --test, browser/ for headless Chrome
```

## License

© 2026 Silverlight DevTech. All rights reserved. See `LICENSE`.
