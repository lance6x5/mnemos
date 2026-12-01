/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// Injected at a phone-sized viewport after app.e2e.js, so there are decks to
// look at. Checks labels, names, target sizes, overflow and keyboard focus.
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
  const key = async (k) => {
    const before = window.__keyDone ?? 0;
    window.__key(k);
    await waitFor(() => (window.__keyDone ?? 0) > before, 5000);
    await sleep(60);
  };
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const describe = (el) => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 30)}"`;

  if (!(await waitFor(() => window.__mnemos?.ready))) return [{ name: "app loaded", ok: false }];

  const nameOf = (el) => (el.getAttribute("aria-label") || el.textContent || "").trim();
  const unlabeled = $$("input, select, textarea").filter((el) => el.type !== "hidden" && !el.labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby"));
  check("every form control has a label", unlabeled.length === 0, unlabeled.map(describe).join(", "));
  const nameless = $$("button, a[href]").filter((el) => !nameOf(el));
  check("every button and link has a name", nameless.length === 0, nameless.map(describe).join(", "));
  check("the page has one main landmark and a skip link", $$("main").length === 1 && $(".skip-link")?.getAttribute("href") === "#main");

  /** Interactive targets on screen that are smaller than 44 by 44 CSS pixels. */
  const small = () =>
    // Radio buttons count by their whole label; the restore input is hidden behind its label button.
    $$("button, .btn, .nav a, .brand, .crumb a, .deck h2 a, input:not([type=radio]):not(.visually-hidden), select, textarea, summary, .segmented label")
      .filter(shown)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height < 44 || r.width < 44;
      })
      .map((el) => `${describe(el)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
  const noOverflow = () => document.documentElement.scrollWidth <= window.innerWidth + 1;

  for (const [hash, view] of [["#/decks", "view-decks"], ["#/progress", "view-progress"], ["#/data", "view-data"], ["#/help", "view-help"]]) {
    location.hash = hash;
    await waitFor(() => !$(`#${view}`).hidden);
    await sleep(50);
    check(`${hash}: targets are at least 44 px`, small().length === 0, small().join("; "));
    check(`${hash}: nothing overflows sideways on a phone`, noOverflow(), `${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  }

  location.hash = "#/decks";
  await waitFor(() => !$("#view-decks").hidden);
  const firstDeck = $("#deck-list .deck h2 a");
  firstDeck.click();
  await waitFor(() => !$("#view-deck").hidden);
  await sleep(50);
  check("deck view: targets are at least 44 px", small().length === 0, small().join("; "));
  check("deck view: nothing overflows sideways", noOverflow());

  $("#btn-add-card").click();
  await waitFor(() => $("#dlg-card").open);
  check("card dialog: targets are at least 44 px", small().length === 0, small().join("; "));
  await key("Escape");
  check("Escape closes a dialog", !$("#dlg-card").open);

  // Keyboard focus is visible.
  document.activeElement?.blur();
  location.hash = "#/decks";
  await waitFor(() => !$("#view-decks").hidden);
  $("#decks-title").focus();
  await key("Tab");
  const focused = document.activeElement;
  const style = focused ? getComputedStyle(focused) : null;
  check("Tab moves focus to a control", focused && focused !== document.body && focused.matches("button, a, input, select, textarea"), focused && describe(focused));
  check("keyboard focus has a visible outline", style && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2, style && `${style.outlineStyle} ${style.outlineWidth}`);

  // Study a sample deck with a few cards due, using only the keyboard.
  const deck = window.__mnemos.data.decks.find((d) => d.name === "World capitals");
  if (deck) {
    location.hash = `#/study/${deck.id}`;
    await waitFor(() => !$("#view-study").hidden && !$("#btn-show").hidden);
    check("study view: targets are at least 44 px", small().length === 0, small().join("; "));
    await key(" ");
    check("study view after Space: answer buttons fit the phone", noOverflow() && small().length === 0, small().join("; "));
    await key("3");
  }
  return results;
})();
