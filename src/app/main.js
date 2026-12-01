/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The app: views, dialogs and study sessions. All data lives in `data` in
// memory and in IndexedDB (src/app/store.js); every change goes to both.

import { byId, fill, h, setSafeHtml, svg } from "./dom.js";
import { openStore } from "./store.js";
import { VERSION } from "./version.js";
import { fromBackup, toBackup } from "../core/backup.js";
import { parseCloze, renderCloze } from "../core/cloze.js";
import { detectDelimiter, parseDelimited, rowsToCards, toDelimited } from "../core/csv.js";
import { formatText, plainText } from "../core/format.js";
import {
  afterAnswer, buildQueue, cardFaces, clampNewPerDay, dueCounts, emptyData, makeDeck, makeNote,
  newSeenToday, normalizeTags, nextCard, searchNotes, sessionCounts, startSession, syncCards,
} from "../core/model.js";
import { SAMPLE_DECKS } from "../core/samples.js";
import { GRADE_NAMES, formatDays, formatWait, previewIntervals, schedule } from "../core/scheduler.js";
import { answeredToday, forecast, overallRetention, retentionSeries, streak } from "../core/stats.js";
import { DAY, daysBetween, endOfDay, uid } from "../core/time.js";

/** @typedef {import("../core/model.js").Data} Data */
/** @typedef {import("../core/model.js").Deck} Deck */
/** @typedef {import("../core/model.js").Note} Note */
/** @typedef {import("../core/model.js").Card} Card */
/** @typedef {import("../core/model.js").Review} Review */
/** @typedef {import("../core/model.js").Session} Session */
/** @typedef {import("../core/scheduler.js").Grade} Grade */
/** @typedef {import("./store.js").Store} Store */
/** @typedef {import("./store.js").Changes} Changes */

const DEBUG = new URLSearchParams(location.search).has("debug");
const BACKUP_NUDGE_DAYS = 7;

/** @type {Data} */
let data = emptyData();
/** @type {Store} */
let store;
/** @type {{ lastBackupAt: number | null, nudgeSnoozedUntil: number }} */
const meta = { lastBackupAt: null, nudgeSnoozedUntil: 0 };

const now = () => Date.now();

// ---------------------------------------------------------------- data

/** @param {Changes} changes */
async function commit(changes) {
  await store.apply(changes);
  for (const [name, list] of Object.entries(changes.put ?? {})) {
    const arr = /** @type {any[]} */ (data[/** @type {keyof Data} */ (name)]);
    for (const r of list) {
      const i = arr.findIndex((x) => x.id === r.id);
      if (i >= 0) arr[i] = r;
      else arr.push(r);
    }
  }
  for (const [name, ids] of Object.entries(changes.del ?? {})) {
    const set = new Set(ids);
    const key = /** @type {keyof Data} */ (name);
    data[key] = /** @type {any} */ (data[key].filter((/** @type {{ id: string }} */ x) => !set.has(x.id)));
  }
}

/** @param {string} id */
const deckById = (id) => data.decks.find((d) => d.id === id);
/** @param {string} id */
const noteById = (id) => data.notes.find((n) => n.id === id);
/** @param {string} noteId */
const cardsOf = (noteId) => data.cards.filter((c) => c.noteId === noteId);
const sortedDecks = () => [...data.decks].sort((a, b) => a.name.localeCompare(b.name));

/** Save a new or edited note and bring its cards in line. @param {Note} note */
async function saveNote(note) {
  const { add, remove, update } = syncCards(note, cardsOf(note.id), now());
  await commit({ put: { notes: [note], cards: [...add, ...update] }, del: { cards: remove.map((c) => c.id) } });
}

/** @param {Deck} deck @param {{ front: string, back?: string, tags?: string | string[] }[]} rows */
async function addNotes(deck, rows) {
  const t = now();
  /** @type {Note[]} */
  const notes = [];
  /** @type {Card[]} */
  const cards = [];
  rows.forEach((r, i) => {
    // Keep the file's order: later rows are introduced later.
    const note = makeNote({ deckId: deck.id, front: r.front, back: r.back, tags: r.tags }, t + i);
    if (note.type === "cloze" && !parseCloze(note.front).length) note.type = "basic";
    notes.push(note);
    cards.push(...syncCards(note, [], t + i).add);
  });
  await commit({ put: { decks: [deck], notes, cards } });
  return { notes: notes.length, cards: cards.length };
}

/** @param {string} deckId */
async function deleteDeck(deckId) {
  await commit({
    del: {
      decks: [deckId],
      notes: data.notes.filter((n) => n.deckId === deckId).map((n) => n.id),
      cards: data.cards.filter((c) => c.deckId === deckId).map((c) => c.id),
    },
  });
}

// ---------------------------------------------------------------- utilities

/** @param {string} message */
function toast(message) {
  const el = byId("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(Number(el.dataset.timer));
  el.dataset.timer = String(setTimeout(() => el.classList.remove("show"), 4000));
}

/** @param {string} name @param {string} text @param {string} type */
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** @param {string} name */
const fileSafe = (name) => name.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "deck";

/** @param {number} n @param {string} one @param {string} [many] */
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/**
 * A confirmation dialog. Resolves true when confirmed.
 * @param {{ title: string, text: string, ok: string, danger?: boolean }} opts
 * @returns {Promise<boolean>}
 */
function confirmAction({ title, text, ok, danger = true }) {
  const dlg = /** @type {HTMLDialogElement} */ (byId("dlg-confirm"));
  byId("dlg-confirm-title").textContent = title;
  byId("dlg-confirm-text").textContent = text;
  const okBtn = byId("btn-confirm-ok");
  okBtn.textContent = ok;
  okBtn.className = `btn ${danger ? "danger" : "primary"}`;
  dlg.returnValue = "";
  dlg.showModal();
  byId("btn-confirm-cancel").focus();
  return new Promise((resolve) => dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok"), { once: true }));
}

/** Any dialog with a [data-close] button closes on it. */
for (const btn of document.querySelectorAll("dialog [data-close]")) {
  btn.addEventListener("click", () => /** @type {HTMLDialogElement} */ (btn.closest("dialog")).close("cancel"));
}

/** Due-count badges for a deck. @param {{ new: number, learn: number, review: number }} c */
function countBadges(c) {
  return h(
    "span",
    { class: "badges" },
    h("span", { class: "badge new" }, h("strong", {}, c.new), " new"),
    h("span", { class: "badge learn" }, h("strong", {}, c.learn), " learning"),
    h("span", { class: "badge review" }, h("strong", {}, c.review), " to review"),
  );
}

// ---------------------------------------------------------------- routing

/** @type {string} */
let currentView = "";

function route() {
  const [, view = "decks", arg = ""] = location.hash.split("/");
  const name = ["decks", "deck", "study", "progress", "data", "help"].includes(view) ? view : "decks";
  const leavingStudy = currentView === "study" && name !== "study";
  if (leavingStudy) study = null;
  for (const v of document.querySelectorAll(".view")) /** @type {HTMLElement} */ (v).hidden = v.id !== `view-${name}`;
  for (const a of document.querySelectorAll("[data-nav]")) {
    const active = a.getAttribute("data-nav") === (name === "deck" || name === "study" ? "decks" : name);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const changed = currentView !== `${name}/${arg}`;
  currentView = name === "study" ? "study" : `${name}/${arg}`;
  if (name === "decks") renderDecks();
  else if (name === "deck") renderDeck(decodeURIComponent(arg));
  else if (name === "study") startStudy(arg ? decodeURIComponent(arg) : "all");
  else if (name === "progress") renderProgress();
  else if (name === "data") renderData();
  if (changed || name === "study") {
    const title = document.querySelector(`#view-${name} h1`);
    if (title instanceof HTMLElement) title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  const titles = { decks: "Decks", deck: deckById(decodeURIComponent(arg))?.name ?? "Deck", study: "Study", progress: "Progress", data: "Import & backup", help: "Help" };
  document.title = `${titles[/** @type {keyof typeof titles} */ (name)]} · Mnemos`;
}

/** Re-render the current view after a data change. */
function refresh() {
  const [, view = "decks", arg = ""] = location.hash.split("/");
  if (view === "deck") renderDeck(decodeURIComponent(arg));
  else if (view === "progress") renderProgress();
  else if (view === "data") renderData();
  else if (view !== "study" && view !== "help") renderDecks();
}

// ---------------------------------------------------------------- decks view

function renderDecks() {
  const t = now();
  const list = byId("deck-list");
  const decks = sortedDecks();
  byId("decks-empty").hidden = decks.length > 0;
  byId("btn-study-all").hidden = decks.length < 2;
  const allDue = dueCounts(data, null, t);
  /** @type {HTMLButtonElement} */ (byId("btn-study-all")).disabled = allDue.total === 0;
  fill(
    list,
    decks.map((d) => {
      const c = dueCounts(data, d.id, t);
      const total = data.cards.filter((x) => x.deckId === d.id).length;
      return h(
        "li",
        { class: "deck" },
        h(
          "div",
          { class: "deck-main" },
          h("h2", {}, h("a", { href: `#/deck/${encodeURIComponent(d.id)}` }, d.name)),
          h("p", { class: "muted" }, plural(total, "card"), c.total ? "" : " · Nothing due"),
        ),
        countBadges(c),
        h("button", {
          type: "button",
          class: c.total ? "btn primary" : "btn",
          disabled: c.total === 0,
          "aria-label": `Study ${d.name}`,
          onclick: () => (location.hash = `#/study/${encodeURIComponent(d.id)}`),
          text: "Study",
        }),
      );
    }),
  );
  const nudge = byId("backup-nudge");
  const stale = meta.lastBackupAt === null || t - meta.lastBackupAt > BACKUP_NUDGE_DAYS * DAY;
  nudge.hidden = !(data.cards.length > 0 && stale && t > meta.nudgeSnoozedUntil);
  renderSearch();
}

function renderSearch() {
  const q = /** @type {HTMLInputElement} */ (byId("search")).value.trim();
  const out = byId("search-results");
  byId("deck-list").hidden = Boolean(q);
  if (!q) return fill(out);
  const hits = searchNotes(data.notes, q);
  fill(
    out,
    h("p", { class: "muted" }, hits.length ? `${plural(hits.length, "card")} found` : "No cards match."),
    h("ul", { class: "note-list" }, hits.slice(0, 100).map((n) => noteItem(n, true))),
  );
}

// ---------------------------------------------------------------- one deck

/** @param {string} id */
function renderDeck(id) {
  const deck = deckById(id);
  if (!deck) {
    location.replace("#/decks");
    return;
  }
  const t = now();
  byId("deck-title").textContent = deck.name;
  const c = dueCounts(data, deck.id, t);
  const notes = data.notes.filter((n) => n.deckId === deck.id);
  const cards = data.cards.filter((x) => x.deckId === deck.id);
  const left = Math.max(0, deck.newPerDay - newSeenToday(data.reviews, deck.id, t));
  fill(
    byId("deck-summary"),
    countBadges(c),
    ` ${plural(cards.length, "card")} from ${plural(notes.length, "note")} · ${plural(cards.filter((x) => x.state === "new").length, "unseen card")} · new cards left today: ${left} of ${deck.newPerDay}`,
  );
  /** @type {HTMLButtonElement} */ (byId("btn-deck-study")).disabled = c.total === 0;
  byId("btn-deck-study").textContent = c.total ? `Study now (${c.total})` : "Nothing due";

  const tagSel = /** @type {HTMLSelectElement} */ (byId("deck-tag"));
  const tags = [...new Set(notes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b));
  const chosen = tags.includes(tagSel.value) ? tagSel.value : "";
  fill(tagSel, h("option", { value: "" }, "All tags"), tags.map((tg) => h("option", { value: tg }, tg)));
  tagSel.value = chosen;

  const q = /** @type {HTMLInputElement} */ (byId("deck-filter")).value;
  const shown = searchNotes(notes, q)
    .filter((n) => !chosen || n.tags.includes(chosen))
    .sort((a, b) => a.created - b.created);
  byId("deck-count").textContent = shown.length === notes.length ? plural(notes.length, "note") : `${shown.length} of ${plural(notes.length, "note")}`;
  fill(byId("note-list"), shown.length ? shown.map((n) => noteItem(n, false)) : h("li", { class: "empty-row" }, notes.length ? "No cards match." : "No cards yet. Add one, or import a CSV file."));
}

/** One note in a list. @param {Note} n @param {boolean} showDeck */
function noteItem(n, showDeck) {
  const cards = cardsOf(n.id);
  const first = cards[0];
  const faces = first ? cardFaces(n, first) : { front: "", back: "" };
  const front = h("div", { class: "face front" });
  const back = h("div", { class: "face back muted" });
  // Cloze notes show the full text with every answer filled in.
  setSafeHtml(front, n.type === "cloze" ? renderCloze(n.front, -1, true) : faces.front);
  setSafeHtml(back, n.type === "cloze" ? formatText(n.back) : faces.back);
  const t = now();
  const status = cards.length === 0 ? "No cards" :
    cards.every((c) => c.state === "new") ? "New" :
    cards.map((c) => (c.state === "new" ? "new" : c.due <= endOfDay(t) ? "due today" : `due in ${formatDays(Math.max(1, daysBetween(t, c.due)))}`)).filter((v, i, a) => a.indexOf(v) === i).join(", ");
  const label = plainText(n.front).slice(0, 60) || "card";
  return h(
    "li",
    { class: "note" },
    h("div", { class: "note-faces" }, front, back),
    h(
      "div",
      { class: "note-meta" },
      showDeck ? h("span", { class: "chip deck-chip" }, deckById(n.deckId)?.name ?? "") : null,
      n.type === "cloze" ? h("span", { class: "chip" }, `Cloze · ${plural(cards.length, "card")}`) : null,
      n.tags.map((tg) => h("span", { class: "chip tag" }, `#${tg}`)),
      h("span", { class: "muted small" }, status),
    ),
    h(
      "div",
      { class: "note-actions" },
      h("button", { type: "button", class: "btn small", "aria-label": `Edit “${label}”`, onclick: () => openCardDialog({ note: n }), text: "Edit" }),
      h("button", {
        type: "button",
        class: "btn small danger",
        "aria-label": `Delete “${label}”`,
        text: "Delete",
        onclick: async () => {
          const ok = await confirmAction({ title: "Delete this card?", text: `“${label}” and its review schedule will be deleted.`, ok: "Delete" });
          if (!ok) return;
          await commit({ del: { notes: [n.id], cards: cards.map((c) => c.id) } });
          toast("Card deleted.");
          refresh();
        },
      }),
    ),
  );
}

// ---------------------------------------------------------------- deck dialog

/** @type {Deck | null} */
let editingDeck = null;

/** @param {Deck | null} deck */
function openDeckDialog(deck) {
  editingDeck = deck;
  byId("dlg-deck-title").textContent = deck ? "Deck settings" : "New deck";
  /** @type {HTMLInputElement} */ (byId("deck-name")).value = deck?.name ?? "";
  /** @type {HTMLInputElement} */ (byId("deck-new-per-day")).value = String(deck?.newPerDay ?? 20);
  byId("deck-error").textContent = "";
  /** @type {HTMLDialogElement} */ (byId("dlg-deck")).showModal();
  byId("deck-name").focus();
}

byId("form-deck").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = /** @type {HTMLInputElement} */ (byId("deck-name")).value.trim();
  const perDay = Number(/** @type {HTMLInputElement} */ (byId("deck-new-per-day")).value);
  if (!name) {
    byId("deck-error").textContent = "Give the deck a name.";
    byId("deck-name").focus();
    return;
  }
  if (!Number.isFinite(perDay) || perDay < 0) {
    byId("deck-error").textContent = "New cards a day must be 0 or more.";
    byId("deck-new-per-day").focus();
    return;
  }
  const deck = editingDeck ? { ...editingDeck, name, newPerDay: clampNewPerDay(perDay) } : makeDeck(name, now(), perDay);
  await commit({ put: { decks: [deck] } });
  /** @type {HTMLDialogElement} */ (byId("dlg-deck")).close();
  if (editingDeck) {
    toast("Deck saved.");
    refresh();
  } else {
    toast(`Deck “${deck.name}” created.`);
    location.hash = `#/deck/${encodeURIComponent(deck.id)}`;
  }
});

// ---------------------------------------------------------------- card dialog

/** @type {Note | null} */
let editingNote = null;

/** @param {{ note?: Note, deckId?: string }} opts */
function openCardDialog({ note, deckId }) {
  if (!data.decks.length) {
    toast("Create a deck first.");
    return openDeckDialog(null);
  }
  editingNote = note ?? null;
  byId("dlg-card-title").textContent = note ? "Edit card" : "Add card";
  const sel = /** @type {HTMLSelectElement} */ (byId("card-deck"));
  fill(sel, sortedDecks().map((d) => h("option", { value: d.id }, d.name)));
  sel.value = note?.deckId ?? deckId ?? sortedDecks()[0].id;
  /** @type {HTMLInputElement} */ (byId(note?.type === "cloze" ? "card-type-cloze" : "card-type-basic")).checked = true;
  /** @type {HTMLTextAreaElement} */ (byId("card-front")).value = note?.front ?? "";
  /** @type {HTMLTextAreaElement} */ (byId("card-back")).value = note?.back ?? "";
  /** @type {HTMLInputElement} */ (byId("card-tags")).value = note?.tags.join(" ") ?? "";
  byId("btn-card-save-next").hidden = Boolean(note);
  byId("card-error").textContent = "";
  updateCardDialog();
  /** @type {HTMLDialogElement} */ (byId("dlg-card")).showModal();
  byId("card-front").focus();
}

/** @returns {"basic" | "cloze"} */
function cardType() {
  return /** @type {HTMLInputElement} */ (byId("card-type-cloze")).checked ? "cloze" : "basic";
}

function updateCardDialog() {
  const type = cardType();
  byId("card-front-label").textContent = type === "cloze" ? "Text with clozes" : "Front";
  byId("card-back-label").textContent = type === "cloze" ? "Extra (optional, shown with the answer)" : "Back";
  const front = /** @type {HTMLTextAreaElement} */ (byId("card-front")).value;
  const back = /** @type {HTMLTextAreaElement} */ (byId("card-back")).value;
  /** @type {Note} */
  const draft = { id: "preview", deckId: "", type, front, back, tags: [], created: 0, modified: 0 };
  const ords = type === "cloze" ? parseCloze(front) : [0];
  const faces = ords.length ? cardFaces(draft, /** @type {Card} */ ({ ord: ords[0] })) : { front: "", back: "" };
  setSafeHtml(byId("card-preview-front"), faces.front || '<span class="muted">Nothing to show yet.</span>');
  setSafeHtml(byId("card-preview-back"), faces.back);
  if (type === "cloze") {
    byId("card-format-help").textContent = ords.length ? `Makes ${plural(ords.length, "card")} (cloze ${ords.join(", ")}). Preview shows the first.` : "Wrap answers like {{c1::answer}}; use c2, c3 … for more cards.";
  } else {
    byId("card-format-help").textContent = "**bold**, *italics*, `code`. Line breaks are kept.";
  }
}

for (const id of ["card-front", "card-back", "card-type-basic", "card-type-cloze"]) {
  byId(id).addEventListener("input", updateCardDialog);
  byId(id).addEventListener("change", updateCardDialog);
}

/** @param {boolean} another */
async function saveCardDialog(another) {
  const type = cardType();
  const front = /** @type {HTMLTextAreaElement} */ (byId("card-front")).value.trim();
  const back = /** @type {HTMLTextAreaElement} */ (byId("card-back")).value.trim();
  const deckId = /** @type {HTMLSelectElement} */ (byId("card-deck")).value;
  const tags = normalizeTags(/** @type {HTMLInputElement} */ (byId("card-tags")).value);
  const error = byId("card-error");
  if (!front) {
    error.textContent = type === "cloze" ? "Write the text with at least one cloze." : "Write something on the front.";
    return byId("card-front").focus();
  }
  if (type === "cloze" && !parseCloze(front).length) {
    error.textContent = "A cloze card needs at least one {{c1::answer}}.";
    return byId("card-front").focus();
  }
  if (type === "basic" && !back) {
    error.textContent = "Write something on the back.";
    return byId("card-back").focus();
  }
  const t = now();
  const note = editingNote
    ? { ...editingNote, deckId, type, front, back, tags, modified: t }
    : makeNote({ deckId, type, front, back, tags }, t);
  const wasEditing = Boolean(editingNote);
  await saveNote(note);
  refresh();
  if (another) {
    toast("Card added.");
    /** @type {HTMLTextAreaElement} */ (byId("card-front")).value = "";
    /** @type {HTMLTextAreaElement} */ (byId("card-back")).value = "";
    error.textContent = "";
    updateCardDialog();
    byId("card-front").focus();
  } else {
    /** @type {HTMLDialogElement} */ (byId("dlg-card")).close();
    toast(wasEditing ? "Card saved." : "Card added.");
  }
}

byId("form-card").addEventListener("submit", (e) => {
  e.preventDefault();
  saveCardDialog(false);
});
byId("btn-card-save-next").addEventListener("click", () => saveCardDialog(true));

// ---------------------------------------------------------------- study

/**
 * @typedef {object} StudyState
 * @property {string} deckId "all" for every deck
 * @property {Session} session
 * @property {Card | null} card
 * @property {boolean} flipped
 * @property {number} started
 * @property {Record<Grade, number>} grades
 * @property {number} answered
 * @property {boolean} ended  ended early with the button
 */
/** @type {StudyState | null} */
let study = null;

/** @param {string} deckId */
function startStudy(deckId) {
  const deck = deckId === "all" ? null : deckById(deckId);
  if (deckId !== "all" && !deck) {
    location.replace("#/decks");
    return;
  }
  byId("study-title").textContent = deck ? deck.name : "All decks";
  const queue = buildQueue(data, deck ? deck.id : null, now());
  study = { deckId, session: startSession(queue), card: null, flipped: false, started: now(), grades: { 1: 0, 2: 0, 3: 0, 4: 0 }, answered: 0, ended: false };
  showNext();
}

const cardMap = () => new Map(data.cards.map((c) => [c.id, c]));

function showNext() {
  if (!study) return;
  const map = cardMap();
  study.card = nextCard(study.session, map, now());
  study.flipped = false;
  const area = byId("study-card-area");
  const summary = byId("study-summary");
  if (!study.card) {
    area.hidden = true;
    summary.hidden = false;
    renderSummary();
    return;
  }
  area.hidden = false;
  summary.hidden = true;
  const note = noteById(study.card.noteId);
  if (!note) {
    afterAnswer(study.session, study.card, now());
    return showNext();
  }
  const faces = cardFaces(note, study.card);
  setSafeHtml(byId("study-front"), faces.front);
  setSafeHtml(byId("study-back"), faces.back);
  byId("study-back").hidden = true;
  byId("study-divider").hidden = true;
  byId("btn-show").hidden = false;
  byId("grades").hidden = true;
  const intervals = previewIntervals(study.card, now());
  for (const btn of byId("grades").querySelectorAll("button")) {
    const g = /** @type {Grade} */ (Number(btn.dataset.grade));
    /** @type {HTMLElement} */ (btn.querySelector("small")).textContent = intervals[g];
    btn.setAttribute("aria-label", `${GRADE_NAMES[g]}, next in ${intervals[g].replace(" min", " minutes").replace(/ d$/, " days").replace(/ mo$/, " months").replace(/ y$/, " years").replace(/ h$/, " hours")}`);
  }
  const counts = sessionCounts(study.session, map);
  const cur = study.card.state === "new" ? "new" : study.card.state === "review" ? "review" : "learn";
  /** @type {Record<string, number>} */
  const c = { ...counts };
  c[cur]++;
  fill(byId("study-counts"), countBadges(/** @type {any} */ (c)));
  byId("study-card").setAttribute("aria-label", "Question");
  const showBtn = byId("btn-show");
  if (document.activeElement && byId("view-study").contains(document.activeElement) || document.activeElement === document.body) showBtn.focus({ preventScroll: true });
}

function flip() {
  if (!study?.card || study.flipped) return;
  study.flipped = true;
  byId("study-back").hidden = false;
  byId("study-divider").hidden = false;
  byId("btn-show").hidden = true;
  byId("grades").hidden = false;
  byId("study-card").setAttribute("aria-label", "Question and answer");
  /** @type {HTMLElement} */ (byId("grades").querySelector('[data-grade="3"]')).focus({ preventScroll: true });
}

/** @param {Grade} grade */
async function answer(grade) {
  if (!study?.card || !study.flipped) return;
  const s = study;
  const card = /** @type {Card} */ (s.card);
  s.card = null;
  const t = now();
  const updated = schedule(card, grade, t);
  /** @type {Review} */
  const review = { id: uid(), cardId: card.id, deckId: card.deckId, time: t, grade, prevState: card.state, prevInterval: card.interval, interval: updated.interval, due: updated.due };
  await commit({ put: { cards: [updated], reviews: [review] } });
  s.grades[grade]++;
  s.answered++;
  afterAnswer(s.session, updated, t);
  if (study === s) showNext();
}

function renderSummary() {
  if (!study) return;
  const s = study;
  const t = now();
  const minutes = Math.max(0, Math.round((t - s.started) / 60_000));
  const correct = s.answered ? Math.round(((s.answered - s.grades[1]) / s.answered) * 100) : 0;
  const deckCards = s.deckId === "all" ? data.cards : data.cards.filter((c) => c.deckId === s.deckId);
  const f = forecast(deckCards, t);
  byId("summary-title").textContent = s.ended ? "Session ended" : s.answered ? "Session complete" : "Nothing to study right now";
  /** @type {[string, string][]} */
  const tiles = s.answered
    ? [
        ["Answers", String(s.answered)],
        ["Remembered", `${correct}%`],
        ["Time", minutes < 1 ? "under a minute" : plural(minutes, "minute")],
        ["Again · Hard · Good · Easy", `${s.grades[1]} · ${s.grades[2]} · ${s.grades[3]} · ${s.grades[4]}`],
        ["Due tomorrow", String(f.tomorrow)],
      ]
    : [["Due tomorrow", String(f.tomorrow)], ["Due this week", String(f.week)]];
  fill(byId("summary-tiles"), tiles.map(([k, v]) => h("div", { class: "tile" }, h("dt", {}, k), h("dd", {}, v))));
  const decks = s.deckId === "all" ? data.decks : data.decks.filter((d) => d.id === s.deckId);
  const unseen = data.cards.some((c) => c.state === "new" && decks.some((d) => d.id === c.deckId));
  const limited = unseen && decks.every((d) => newSeenToday(data.reviews, d.id, t) >= d.newPerDay);
  byId("summary-note").textContent = limited
    ? "You've seen today's new cards. More unlock tomorrow, or raise the limit in Deck settings."
    : s.ended ? "The rest of today's cards are still waiting; study again whenever you like." : s.answered ? "Well done. Come back when cards are due; short daily sessions work best." : "Every card is scheduled for later. Add cards or come back later.";
  fill(byId("study-counts"));
  byId("summary-title").focus({ preventScroll: true });
}

byId("btn-show").addEventListener("click", flip);
byId("grades").addEventListener("click", (e) => {
  const btn = /** @type {HTMLElement} */ (e.target).closest("button[data-grade]");
  if (btn instanceof HTMLButtonElement) answer(/** @type {Grade} */ (Number(btn.dataset.grade)));
});
byId("btn-end-session").addEventListener("click", () => {
  if (!study) return;
  study.session = { queue: [], waiting: [] };
  study.card = null;
  study.ended = true;
  showNext();
});

document.addEventListener("keydown", (e) => {
  if (!study?.card || byId("view-study").hidden || document.querySelector("dialog[open]")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = /** @type {HTMLElement} */ (e.target);
  if (target.closest("input, textarea, select, [contenteditable]")) return;
  // Other buttons and links keep their usual Space and Enter behaviour.
  if (target.closest("button, a") && !target.closest("#btn-show, #grades")) return;
  if (e.key === " " || e.code === "Space") {
    e.preventDefault();
    if (e.repeat) return;
    if (study.flipped) answer(3);
    else flip();
  } else if (study.flipped && ["1", "2", "3", "4"].includes(e.key)) {
    e.preventDefault();
    answer(/** @type {Grade} */ (Number(e.key)));
  }
});

// ---------------------------------------------------------------- progress

function renderProgress() {
  const t = now();
  const f = forecast(data.cards, t);
  const series = retentionSeries(data.reviews, t, 30);
  const overall = overallRetention(series);
  const days = streak(data.reviews, t);
  /** @type {[string, string][]} */
  const tiles = [
    ["Streak", plural(days, "day")],
    ["Answered today", String(answeredToday(data.reviews, t))],
    ["Reviews due today", String(f.today)],
    ["New cards today", String(dueCounts(data, null, t).new)],
    ["Due tomorrow", String(f.tomorrow)],
    ["Due this week", String(f.week)],
    ["Retention (30 days)", overall === null ? "–" : `${Math.round(overall * 100)}%`],
  ];
  fill(byId("progress-tiles"), tiles.map(([k, v]) => h("div", { class: "tile" }, h("dt", {}, k), h("dd", {}, v))));
  byId("chart-caption").textContent = overall === null
    ? "Retention is the share of review cards you remembered. It appears once you've reviewed cards you studied on an earlier day."
    : `You remembered ${Math.round(overall * 100)}% of ${plural(series.reduce((s, d) => s + d.reviews, 0), "review")} in the last 30 days. Each bar is one day.`;
  drawRetention(byId("retention-chart"), series, overall);
  fill(
    byId("retention-table"),
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Day"), h("th", { scope: "col" }, "Answers"), h("th", { scope: "col" }, "Reviews"), h("th", { scope: "col" }, "Remembered"))),
      h("tbody", {}, series.filter((d) => d.answers).reverse().map((d) => h("tr", {}, h("td", {}, d.day), h("td", {}, d.answers), h("td", {}, d.reviews), h("td", {}, d.rate === null ? "–" : `${Math.round(d.rate * 100)}%`)))),
    ),
  );
  fill(
    byId("deck-table"),
    data.decks.length
      ? h(
          "table",
          {},
          h("thead", {}, h("tr", {}, ["Deck", "Cards", "Unseen", "Due today", "Due this week", "Retention (30 days)"].map((c) => h("th", { scope: "col" }, c)))),
          h(
            "tbody",
            {},
            sortedDecks().map((d) => {
              const cards = data.cards.filter((c) => c.deckId === d.id);
              const fd = forecast(cards, t);
              const r = overallRetention(retentionSeries(data.reviews.filter((x) => x.deckId === d.id), t, 30));
              return h("tr", {}, h("th", { scope: "row" }, d.name), h("td", {}, cards.length), h("td", {}, cards.filter((c) => c.state === "new").length), h("td", {}, fd.today), h("td", {}, fd.week), h("td", {}, r === null ? "–" : `${Math.round(r * 100)}%`));
            }),
          ),
        )
      : h("p", { class: "muted" }, "No decks yet."),
  );
}

/**
 * A bar chart of daily retention, drawn as SVG.
 * @param {HTMLElement} host @param {import("../core/stats.js").DayStat[]} series @param {number | null} overall
 */
function drawRetention(host, series, overall) {
  const W = 640, H = 220, L = 40, R = 8, T = 12, B = 28;
  const iw = W - L - R, ih = H - T - B;
  const bw = iw / series.length;
  const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": overall === null ? "Retention chart: no reviews yet." : `Retention chart: ${Math.round(overall * 100)}% over 30 days. The table below has each day.` });
  for (const p of [0, 0.5, 1]) {
    const y = T + ih * (1 - p);
    chart.append(svg("line", { x1: L, x2: W - R, y1: y, y2: y, class: "grid" }));
    const label = svg("text", { x: L - 6, y: y + 4, class: "axis", "text-anchor": "end" });
    label.textContent = `${p * 100}%`;
    chart.append(label);
  }
  series.forEach((d, i) => {
    const x = L + i * bw;
    if (d.rate !== null) {
      const bh = Math.max(2, ih * d.rate);
      const bar = svg("rect", { x: x + bw * 0.15, y: T + ih - bh, width: bw * 0.7, height: bh, rx: 2, class: "bar" });
      const title = svg("title");
      title.textContent = `${d.day}: ${Math.round(d.rate * 100)}% of ${plural(d.reviews, "review")}`;
      bar.append(title);
      chart.append(bar);
    } else if (d.answers) {
      chart.append(svg("circle", { cx: x + bw / 2, cy: T + ih - 3, r: 2.5, class: "dot" }));
    }
    if (i % 7 === (series.length - 1) % 7) {
      const tx = svg("text", { x: x + bw / 2, y: H - 8, class: "axis", "text-anchor": "middle" });
      tx.textContent = i === series.length - 1 ? "Today" : d.day.slice(5).replace("-", "/");
      chart.append(tx);
    }
  });
  fill(host, chart);
}

// ---------------------------------------------------------------- import / export / backup

/** @type {{ cards: import("../core/csv.js").ImportRow[], skipped: number, header: boolean } | null} */
let importParsed = null;

function renderData() {
  const decks = sortedDecks();
  const importSel = /** @type {HTMLSelectElement} */ (byId("import-deck"));
  const keep = importSel.value;
  fill(importSel, h("option", { value: "__new" }, "A new deck"), decks.map((d) => h("option", { value: d.id }, d.name)));
  importSel.value = decks.some((d) => d.id === keep) ? keep : "__new";
  byId("import-new-name-field").hidden = importSel.value !== "__new";

  const exportSel = /** @type {HTMLSelectElement} */ (byId("export-deck"));
  const keepExport = exportSel.value;
  fill(exportSel, decks.map((d) => h("option", { value: d.id }, d.name)));
  if (decks.some((d) => d.id === keepExport)) exportSel.value = keepExport;
  /** @type {HTMLButtonElement} */ (byId("btn-export")).disabled = decks.length === 0;
  /** @type {HTMLButtonElement} */ (byId("btn-erase")).disabled = decks.length === 0;

  byId("last-backup").textContent = meta.lastBackupAt
    ? `Last backup downloaded ${new Date(meta.lastBackupAt).toLocaleString()}.`
    : "You haven't downloaded a backup on this device yet.";

  fill(
    byId("sample-list"),
    SAMPLE_DECKS.map((s) => {
      const added = data.decks.some((d) => d.name === s.name);
      return h(
        "li",
        {},
        h("div", {}, h("strong", {}, s.name), h("p", { class: "muted" }, `${s.description} ${plural(s.cards.length, "note")}.`)),
        h("button", {
          type: "button",
          class: "btn",
          "aria-label": `Add the ${s.name} sample deck`,
          text: added ? "Add again" : "Add",
          onclick: async () => {
            const deck = makeDeck(s.name, now());
            const r = await addNotes(deck, s.cards);
            toast(`Added “${s.name}” with ${plural(r.cards, "card")}.`);
            renderData();
          },
        }),
      );
    }),
  );
  updateStorageStatus();
  updateImportPreview();
}

async function updateStorageStatus() {
  const el = byId("storage-status");
  const parts = [`${plural(data.decks.length, "deck")}, ${plural(data.cards.length, "card")}, ${plural(data.reviews.length, "review")} stored.`];
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) {
      parts.push("The browser has agreed to keep this data unless you clear it yourself.");
      /** @type {HTMLButtonElement} */ (byId("btn-persist")).hidden = true;
    }
  } catch {
    // Not available; nothing to add.
  }
  el.textContent = parts.join(" ");
}

function importDelimiter() {
  const v = /** @type {HTMLSelectElement} */ (byId("import-delimiter")).value;
  return v === "auto" ? undefined : v;
}

function updateImportPreview() {
  const text = /** @type {HTMLTextAreaElement} */ (byId("import-text")).value;
  const out = byId("import-preview");
  const btn = /** @type {HTMLButtonElement} */ (byId("btn-import"));
  if (!text.trim()) {
    importParsed = null;
    btn.disabled = true;
    btn.textContent = "Import";
    return fill(out);
  }
  const d = importDelimiter() ?? detectDelimiter(text);
  importParsed = rowsToCards(parseDelimited(text, d));
  const { cards, skipped, header } = importParsed;
  const cloze = cards.filter((c) => parseCloze(c.front).length).length;
  const dName = d === "\t" ? "tabs" : d === ";" ? "semicolons" : "commas";
  const notes = [
    `${plural(cards.length, "card")} found, columns separated by ${dName}.`,
    cloze ? `${plural(cloze, "is a cloze note", "are cloze notes")}.` : "",
    header ? "The header row is skipped." : "",
    skipped ? `${plural(skipped, "row")} without a front skipped.` : "",
  ].filter(Boolean).join(" ");
  fill(
    out,
    h("p", {}, notes),
    cards.length
      ? h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "preview-table" },
            h("caption", { class: "visually-hidden" }, "Import preview"),
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Front"), h("th", { scope: "col" }, "Back"), h("th", { scope: "col" }, "Tags"))),
            h("tbody", {}, cards.slice(0, 10).map((c) => h("tr", {}, h("td", {}, c.front), h("td", {}, c.back), h("td", {}, c.tags.join(" "))))),
          ),
        )
      : null,
    cards.length > 10 ? h("p", { class: "muted" }, `Showing the first 10 of ${cards.length}.`) : null,
  );
  btn.disabled = cards.length === 0;
  btn.textContent = cards.length ? `Import ${plural(cards.length, "card")}` : "Import";
}

byId("import-text").addEventListener("input", updateImportPreview);
byId("import-delimiter").addEventListener("change", updateImportPreview);
byId("import-deck").addEventListener("change", () => {
  byId("import-new-name-field").hidden = /** @type {HTMLSelectElement} */ (byId("import-deck")).value !== "__new";
});
byId("import-file").addEventListener("change", async () => {
  const input = /** @type {HTMLInputElement} */ (byId("import-file"));
  const file = input.files?.[0];
  if (!file) return;
  /** @type {HTMLTextAreaElement} */ (byId("import-text")).value = await file.text();
  if (/\.tsv$/i.test(file.name)) /** @type {HTMLSelectElement} */ (byId("import-delimiter")).value = "\t";
  const nameInput = /** @type {HTMLInputElement} */ (byId("import-new-name"));
  nameInput.value = file.name.replace(/\.(csv|tsv|txt)$/i, "") || nameInput.value;
  updateImportPreview();
});

byId("btn-import").addEventListener("click", async () => {
  if (!importParsed?.cards.length) return;
  const sel = /** @type {HTMLSelectElement} */ (byId("import-deck")).value;
  const deck = sel === "__new" ? makeDeck(/** @type {HTMLInputElement} */ (byId("import-new-name")).value, now()) : deckById(sel);
  if (!deck) return;
  const r = await addNotes(deck, importParsed.cards);
  /** @type {HTMLTextAreaElement} */ (byId("import-text")).value = "";
  /** @type {HTMLInputElement} */ (byId("import-file")).value = "";
  toast(`Imported ${plural(r.cards, "card")} into “${deck.name}”.`);
  location.hash = `#/deck/${encodeURIComponent(deck.id)}`;
});

/** @param {Deck} deck */
function exportDeck(deck) {
  const rows = [["front", "back", "tags"], ...data.notes.filter((n) => n.deckId === deck.id).sort((a, b) => a.created - b.created).map((n) => [n.front, n.back, n.tags.join(" ")])];
  // A byte-order mark so spreadsheet apps read the file as UTF-8.
  download(`${fileSafe(deck.name)}.csv`, "﻿" + toDelimited(rows), "text/csv;charset=utf-8");
  toast(`Exported “${deck.name}”.`);
}

byId("btn-export").addEventListener("click", () => {
  const deck = deckById(/** @type {HTMLSelectElement} */ (byId("export-deck")).value);
  if (deck) exportDeck(deck);
});

async function downloadBackup() {
  const t = now();
  const d = new Date(t);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  download(`mnemos-backup-${stamp}.json`, toBackup(data, t, VERSION), "application/json");
  meta.lastBackupAt = t;
  await store.setMeta("lastBackupAt", t);
  toast("Backup downloaded. Keep it somewhere safe.");
  refresh();
}

byId("btn-backup").addEventListener("click", downloadBackup);
byId("btn-nudge-backup").addEventListener("click", downloadBackup);
byId("btn-nudge-later").addEventListener("click", async () => {
  meta.nudgeSnoozedUntil = now() + 3 * DAY;
  await store.setMeta("nudgeSnoozedUntil", meta.nudgeSnoozedUntil);
  byId("backup-nudge").hidden = true;
  byId("search").focus();
});

byId("restore-file").addEventListener("change", async () => {
  const input = /** @type {HTMLInputElement} */ (byId("restore-file"));
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  let parsed;
  try {
    parsed = fromBackup(await file.text());
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err));
    return;
  }
  const { data: incoming, exportedAt } = parsed;
  const when = exportedAt ? ` from ${new Date(exportedAt).toLocaleString()}` : "";
  const ok = await confirmAction({
    title: "Restore this backup?",
    text: `The backup${when} has ${plural(incoming.decks.length, "deck")} and ${plural(incoming.cards.length, "card")}. It replaces everything in Mnemos now (${plural(data.decks.length, "deck")}, ${plural(data.cards.length, "card")}).`,
    ok: "Replace and restore",
  });
  if (!ok) return;
  await store.replaceAll(incoming);
  data = incoming;
  toast(`Restored ${plural(incoming.decks.length, "deck")}.`);
  refresh();
});

byId("btn-persist").addEventListener("click", async () => {
  let granted = false;
  try {
    granted = Boolean(await navigator.storage?.persist?.());
  } catch {
    granted = false;
  }
  toast(granted ? "The browser will keep your data unless you clear it." : "The browser didn't agree this time. Installing the app or using it often can help; backups always work.");
  updateStorageStatus();
});

byId("btn-erase").addEventListener("click", async () => {
  const ok = await confirmAction({ title: "Delete everything?", text: `All ${plural(data.decks.length, "deck")}, ${plural(data.cards.length, "card")} and the review history will be deleted from this browser. This can't be undone.`, ok: "Delete everything" });
  if (!ok) return;
  data = emptyData();
  await store.replaceAll(data);
  toast("Everything was deleted.");
  refresh();
});

// ---------------------------------------------------------------- wiring

byId("btn-new-deck").addEventListener("click", () => openDeckDialog(null));
byId("btn-empty-new").addEventListener("click", () => openDeckDialog(null));
byId("btn-study-all").addEventListener("click", () => (location.hash = "#/study/all"));
byId("search").addEventListener("input", renderSearch);
byId("deck-filter").addEventListener("input", refresh);
byId("deck-tag").addEventListener("change", refresh);
const currentDeck = () => deckById(decodeURIComponent(location.hash.split("/")[2] ?? ""));
byId("btn-add-card").addEventListener("click", () => openCardDialog({ deckId: currentDeck()?.id }));
byId("btn-deck-study").addEventListener("click", () => {
  const d = currentDeck();
  if (d) location.hash = `#/study/${encodeURIComponent(d.id)}`;
});
byId("btn-deck-export").addEventListener("click", () => {
  const d = currentDeck();
  if (d) exportDeck(d);
});
byId("btn-deck-settings").addEventListener("click", () => {
  const d = currentDeck();
  if (d) openDeckDialog(d);
});
byId("btn-deck-delete").addEventListener("click", async () => {
  const d = currentDeck();
  if (!d) return;
  const n = data.cards.filter((c) => c.deckId === d.id).length;
  const ok = await confirmAction({ title: `Delete “${d.name}”?`, text: `The deck and its ${plural(n, "card")} will be deleted. This can't be undone, unless you have a backup.`, ok: "Delete deck" });
  if (!ok) return;
  await deleteDeck(d.id);
  toast(`Deleted “${d.name}”.`);
  location.hash = "#/decks";
});

window.addEventListener("hashchange", route);

async function boot() {
  byId("boot-error").remove();
  byId("app-version").textContent = `v${VERSION}`;
  try {
    store = await openStore();
    data = await store.loadAll();
    meta.lastBackupAt = (await store.getMeta("lastBackupAt")) ?? null;
    meta.nudgeSnoozedUntil = (await store.getMeta("nudgeSnoozedUntil")) ?? 0;
  } catch (err) {
    document.body.prepend(h("div", { class: "boot-error show", role: "alert" }, h("p", {}, h("strong", {}, "Mnemos can't open its storage. ")), h("p", {}, "This browser may block storage for this site (for example in a private window). " + (err instanceof Error ? err.message : ""))));
    return;
  }
  route();
  if ("serviceWorker" in navigator && !DEBUG_NO_SW) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // Offline use just isn't available; the app works the same otherwise.
    });
  }
  if (DEBUG) /** @type {any} */ (window).__mnemos = { get data() { return data; }, ready: true, VERSION, formatWait };
}

const DEBUG_NO_SW = new URLSearchParams(location.search).has("nosw");

boot();
