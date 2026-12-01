/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Injected into /mnemos/?debug=1 by scripts/test-browser.mjs. Drives the app
// like a person would: create a deck, add cards, study with real key presses
// (window.__key asks the test runner to press a key), export, import, back
// up and restore. Resolves to a list of results.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : String(detail ?? "") });
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = await fn();
      if (v) return v;
      await sleep(30);
    }
    return null;
  };
  const visible = (el) => Boolean(el && !el.closest("[hidden]") && el.getClientRects().length > 0);
  /** Press a real key through the DevTools protocol, and wait until it's done. */
  const key = async (k) => {
    const before = window.__keyDone ?? 0;
    window.__key(k);
    await waitFor(() => (window.__keyDone ?? 0) > before, 5000);
    await sleep(60);
  };
  const setValue = (el, v) => {
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const go = async (hash, viewId) => {
    location.hash = hash;
    return waitFor(() => !$(`#${viewId}`).hidden);
  };

  // Capture downloads: the app hands each file to URL.createObjectURL.
  const downloads = [];
  const createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    downloads.push(blob);
    return createObjectURL(blob);
  };

  const app = await waitFor(() => window.__mnemos?.ready);
  check("app loads under /mnemos/", app && location.pathname === "/mnemos/", location.pathname);
  if (!app) return results;
  const data = () => window.__mnemos.data;
  check("version is shown", $("#app-version").textContent === `v${window.__mnemos.VERSION}`, $("#app-version").textContent);
  const reg = await Promise.race([navigator.serviceWorker.ready, sleep(15000).then(() => null)]);
  check("service worker is active for the /mnemos/ scope", reg && new URL(reg.scope).pathname === "/mnemos/", reg?.scope);
  check("an empty start shows the welcome", visible($("#decks-empty")));

  // Create a deck.
  $("#btn-new-deck").click();
  check("New deck opens a dialog", $("#dlg-deck").open);
  check("focus moves into the dialog", document.activeElement === $("#deck-name"));
  setValue($("#deck-name"), "Test deck");
  $("#btn-deck-save").click();
  check("deck is created and opened", await waitFor(() => location.hash.startsWith("#/deck/") && $("#deck-title").textContent === "Test deck"), $("#deck-title").textContent);
  const deckHash = location.hash;

  // Add cards, including one that tries to inject HTML.
  const addCard = async (front, back, tags, cloze = false) => {
    $("#btn-add-card").click();
    await waitFor(() => $("#dlg-card").open);
    $(cloze ? "#card-type-cloze" : "#card-type-basic").click();
    setValue($("#card-front"), front);
    setValue($("#card-back"), back);
    setValue($("#card-tags"), tags);
    $("#btn-card-save").click();
    return waitFor(() => !$("#dlg-card").open);
  };
  await addCard("What is **2 + 2**?", "4", "math");
  await addCard('<img src=x onerror="window.__pwned=1"> tricky', "<script>window.__pwned=2<\/script>", "safety");
  $("#btn-add-card").click();
  await waitFor(() => $("#dlg-card").open);
  $("#card-type-basic").click();
  setValue($("#card-front"), "no back");
  $("#btn-card-save").click();
  await sleep(100);
  check("a card without a back is refused with a message", $("#dlg-card").open && $("#card-error").textContent.includes("back"), $("#card-error").textContent);
  $("#dlg-card [data-close]").click();
  await addCard("{{c1::Paris}} is the capital of {{c2::France}}", "", "geo", true);
  check("three notes are listed", $("#note-list").children.length === 3, $("#note-list").children.length);
  check("formatting is rendered", $("#note-list strong")?.textContent === "2 + 2");
  check("typed HTML shows as text", !$("#note-list img") && !$("#note-list script") && $("#note-list").textContent.includes("<img src=x"));
  await sleep(200);
  check("typed HTML never runs", window.__pwned === undefined, window.__pwned);
  check("the cloze note makes two cards", data().cards.length === 4, data().cards.length);
  check("the deck shows 4 cards due", /\b4\b/.test($("#btn-deck-study").textContent), $("#btn-deck-study").textContent);

  // Filter and search.
  setValue($("#deck-filter"), "tag:geo");
  check("filtering by tag", $("#note-list").children.length === 1);
  setValue($("#deck-filter"), "");

  // Study with the keyboard.
  $("#btn-deck-study").click();
  check("study opens on a question", await waitFor(() => !$("#view-study").hidden && visible($("#btn-show"))) && $("#study-back").hidden);
  check("the question has text", $("#study-front").textContent.trim().length > 0);
  await key(" ");
  check("Space shows the answer", visible($("#study-back")) && visible($("#grades")));
  check("answer buttons preview the waits", $('[data-grade="1"] small').textContent === "1 min" && $('[data-grade="4"] small').textContent === "4 d", $("#grades").textContent);
  check("focus moves to Good", document.activeElement === $('[data-grade="3"]'), document.activeElement?.outerHTML.slice(0, 60));
  await key("1");
  check("1 answers Again and shows the next question", await waitFor(() => data().reviews.length === 1 && $("#study-back").hidden), data().reviews.length);
  check("Again is logged", data().reviews[0]?.grade === 1);
  let rounds = 0;
  while (!visible($("#study-summary")) && rounds < 12) {
    await key(" ");
    await key("4");
    rounds++;
  }
  check("the session ends with a summary", visible($("#study-summary")), `after ${rounds} rounds`);
  const answers = data().reviews.length;
  check("every card was answered, the forgotten one twice", answers === 5, answers);
  check("no key press was handled twice", data().reviews.filter((r) => r.grade === 3).length === 0, data().reviews.map((r) => r.grade).join(","));
  check("the summary counts the answers", $("#summary-tiles dd")?.textContent === "5", $("#summary-tiles").textContent);
  check("all cards are now reviews", data().cards.every((c) => c.state === "review"));

  await go(deckHash, "view-deck");
  check("nothing is due afterwards", $("#btn-deck-study").disabled && $("#btn-deck-study").textContent === "Nothing due");

  // Export the deck as CSV.
  $("#btn-deck-export").click();
  const csvBlob = await waitFor(() => downloads[0]);
  const bytes = new Uint8Array(await csvBlob.arrayBuffer());
  const csv = new TextDecoder().decode(bytes);
  check("the CSV starts with a byte-order mark", bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf);
  check("the CSV has a header and every note", csv.startsWith("front,back,tags\r\n") && csv.split("\r\n").filter(Boolean).length === 4, JSON.stringify(csv));
  check("the CSV keeps the formatting marks", csv.includes("What is **2 + 2**?,4,math"));

  // Import it into a new deck.
  await go("#/data", "view-data");
  setValue($("#import-text"), "﻿" + csv);
  check("import preview shows the cards", $("#import-preview").textContent.includes("3 cards found") && $$("#import-preview tbody tr").length === 3, $("#import-preview").textContent);
  check("import preview notices the header and the cloze", /header row is skipped/.test($("#import-preview").textContent) && /1 is a cloze note/.test($("#import-preview").textContent), $("#import-preview").textContent);
  check("import preview shows HTML as text", !$("#import-preview img"));
  setValue($("#import-deck"), "__new");
  setValue($("#import-new-name"), "Imported");
  $("#btn-import").click();
  check("import opens the new deck", await waitFor(() => !$("#view-deck").hidden && $("#deck-title").textContent === "Imported"));
  const imported = data().decks.find((d) => d.name === "Imported");
  check("imported 3 notes making 4 new cards", imported && data().cards.filter((c) => c.deckId === imported.id && c.state === "new").length === 4);

  // Full backup, delete a deck, then restore.
  await go("#/data", "view-data");
  downloads.length = 0;
  $("#btn-backup").click();
  const backupBlob = await waitFor(() => downloads[0]);
  const backup = await backupBlob.text();
  const parsed = JSON.parse(backup);
  check("the backup has both decks and all reviews", parsed.app === "mnemos" && parsed.decks.length === 2 && parsed.reviews.length === 5);
  check("the last backup time is shown", await waitFor(() => /Last backup downloaded/.test($("#last-backup").textContent)), $("#last-backup").textContent);

  await go(`#/deck/${encodeURIComponent(imported.id)}`, "view-deck");
  $("#btn-deck-delete").click();
  check("deleting asks first", await waitFor(() => $("#dlg-confirm").open));
  $("#btn-confirm-ok").click();
  check("the deck is deleted", await waitFor(() => location.hash === "#/decks" && data().decks.length === 1));

  await go("#/data", "view-data");
  const input = $("#restore-file");
  const dt = new DataTransfer();
  dt.items.add(new File([backup], "mnemos-backup.json", { type: "application/json" }));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  check("restoring asks first", await waitFor(() => $("#dlg-confirm").open));
  $("#btn-confirm-ok").click();
  check("the backup is restored", await waitFor(() => data().decks.length === 2 && data().reviews.length === 5 && data().cards.length === 8));

  // A sample deck.
  const sampleBtn = $("#sample-list button");
  sampleBtn.click();
  check("a sample deck can be added", await waitFor(() => data().decks.length === 3));

  // Progress.
  await go("#/progress", "view-progress");
  const tiles = Object.fromEntries($$("#progress-tiles .tile").map((t) => [t.querySelector("dt").textContent, t.querySelector("dd").textContent]));
  check("progress shows a 1-day streak", tiles["Streak"] === "1 day", JSON.stringify(tiles));
  check("progress counts today's answers", tiles["Answered today"] === "5", tiles["Answered today"]);
  check("the retention chart is drawn as SVG", $("#retention-chart svg[role=img]") && $$("#retention-chart svg text").length >= 3);
  check("the per-deck table lists every deck", $$("#deck-table tbody tr").length === 3);

  // Decks list.
  await go("#/decks", "view-decks");
  check("the decks list shows due counts", $$("#deck-list .deck").length === 3 && $$("#deck-list .badges").length === 3);
  setValue($("#search"), "paris");
  check("search finds cards across decks", $$("#search-results .note").length === 2, $$("#search-results .note").length);
  setValue($("#search"), "");
  check("the backup reminder is hidden right after a backup", $("#backup-nudge").hidden);

  return results;
})();
