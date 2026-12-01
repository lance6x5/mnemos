/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Decks, notes and cards, and building the day's study queue.
//
// A note is what you write: a front and back, or one cloze text. Each note
// makes one card (basic) or one card per cloze number, and each card keeps
// its own schedule. Every answer is kept in a review log, which the daily
// new-card limit, the streak and the retention chart are all worked out from.

import { parseCloze, renderCloze } from "./cloze.js";
import { formatText } from "./format.js";
import { newSchedule } from "./scheduler.js";
import { MINUTE, startOfDay, endOfDay, uid } from "./time.js";

/** @typedef {import("./scheduler.js").Schedule} Schedule */
/** @typedef {import("./scheduler.js").Grade} Grade */
/** @typedef {import("./scheduler.js").CardState} CardState */
/** @typedef {{ id: string, name: string, newPerDay: number, created: number }} Deck */
/** @typedef {{ id: string, deckId: string, type: "basic" | "cloze", front: string, back: string, tags: string[], created: number, modified: number }} Note */
/** @typedef {Schedule & { id: string, noteId: string, deckId: string, ord: number, created: number }} Card */
/** @typedef {{ id: string, cardId: string, deckId: string, time: number, grade: Grade, prevState: CardState, prevInterval: number, interval: number, due: number }} Review */
/** @typedef {{ decks: Deck[], notes: Note[], cards: Card[], reviews: Review[] }} Data */

export const DEFAULT_NEW_PER_DAY = 20;
/** Learning cards due within this window are shown rather than waited for. */
export const LEARN_AHEAD = 20 * MINUTE;

/** @returns {Data} */
export function emptyData() {
  return { decks: [], notes: [], cards: [], reviews: [] };
}

/**
 * Tags from "spanish verbs" or "a, b; c" or an array: trimmed, no duplicates.
 * @param {string | string[]} input
 * @returns {string[]}
 */
export function normalizeTags(input) {
  const parts = Array.isArray(input) ? input : String(input ?? "").split(/[\s,;]+/);
  const out = [];
  const seen = new Set();
  for (const p of parts) {
    const t = String(p).trim().replace(/^#/, "");
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

/** @param {string} name @param {number} now @param {number} [newPerDay] @returns {Deck} */
export function makeDeck(name, now, newPerDay = DEFAULT_NEW_PER_DAY) {
  return { id: uid(), name: name.trim() || "Untitled deck", newPerDay: clampNewPerDay(newPerDay), created: now };
}

/** @param {number} n */
export function clampNewPerDay(n) {
  return Number.isFinite(n) ? Math.min(9999, Math.max(0, Math.round(n))) : DEFAULT_NEW_PER_DAY;
}

/**
 * @param {{ deckId: string, type?: "basic" | "cloze", front: string, back?: string, tags?: string | string[] }} fields
 * @param {number} now
 * @returns {Note}
 */
export function makeNote(fields, now) {
  const type = fields.type ?? (parseCloze(fields.front).length ? "cloze" : "basic");
  return {
    id: uid(),
    deckId: fields.deckId,
    type,
    front: fields.front,
    back: fields.back ?? "",
    tags: normalizeTags(fields.tags ?? []),
    created: now,
    modified: now,
  };
}

/** Card numbers a note should have: [0] for basic, the cloze numbers otherwise. @param {Note} note */
export function cardOrds(note) {
  return note.type === "cloze" ? parseCloze(note.front) : [0];
}

/**
 * What to change so a note's cards match its text: new cards for new cloze
 * numbers, removal for numbers that are gone, and a deck change if moved.
 * Existing cards keep their schedules.
 * @param {Note} note @param {Card[]} existing this note's cards @param {number} now
 * @returns {{ add: Card[], remove: Card[], update: Card[] }}
 */
export function syncCards(note, existing, now) {
  const ords = cardOrds(note);
  const add = [];
  const remove = [];
  const update = [];
  for (const c of existing) {
    if (!ords.includes(c.ord)) remove.push(c);
    else if (c.deckId !== note.deckId) update.push({ ...c, deckId: note.deckId });
  }
  for (const ord of ords) {
    if (!existing.some((c) => c.ord === ord)) {
      add.push({ ...newSchedule(now), id: `${note.id}:${ord}`, noteId: note.id, deckId: note.deckId, ord, created: now });
    }
  }
  return { add, remove, update };
}

/**
 * Question and answer of a card, as safe HTML.
 * @param {Note} note @param {Card} card
 * @returns {{ front: string, back: string }}
 */
export function cardFaces(note, card) {
  if (note.type === "cloze") {
    const extra = note.back.trim() ? `<div class="extra">${formatText(note.back)}</div>` : "";
    return { front: renderCloze(note.front, card.ord, false), back: renderCloze(note.front, card.ord, true) + extra };
  }
  return { front: formatText(note.front), back: formatText(note.back) };
}

/** New cards first seen today in a deck. @param {Review[]} reviews @param {string} deckId @param {number} now */
export function newSeenToday(reviews, deckId, now) {
  const start = startOfDay(now);
  return reviews.filter((r) => r.deckId === deckId && r.prevState === "new" && r.time >= start).length;
}

/**
 * The cards to study now in one deck (or all decks when deckId is null):
 * learning cards that are due, then reviews due today, then new cards up to
 * each deck's daily limit.
 * @param {Data} data @param {string | null} deckId @param {number} now
 * @returns {Card[]}
 */
export function buildQueue(data, deckId, now) {
  const decks = data.decks.filter((d) => deckId === null || d.id === deckId);
  const ids = new Set(decks.map((d) => d.id));
  const end = endOfDay(now);
  const cards = data.cards.filter((c) => ids.has(c.deckId));
  const learning = cards.filter((c) => (c.state === "learning" || c.state === "relearning") && c.due <= now + LEARN_AHEAD);
  const reviews = cards.filter((c) => c.state === "review" && c.due <= end);
  learning.sort((a, b) => a.due - b.due);
  reviews.sort((a, b) => a.due - b.due);
  /** @type {Card[]} */
  const fresh = [];
  for (const d of decks) {
    const left = Math.max(0, d.newPerDay - newSeenToday(data.reviews, d.id, now));
    fresh.push(...cards.filter((c) => c.deckId === d.id && c.state === "new").sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).slice(0, left));
  }
  return [...learning, ...reviews, ...fresh];
}

/**
 * How many cards of each kind are waiting today.
 * @param {Data} data @param {string | null} deckId @param {number} now
 */
export function dueCounts(data, deckId, now) {
  const q = buildQueue(data, deckId, now);
  return {
    new: q.filter((c) => c.state === "new").length,
    learn: q.filter((c) => c.state === "learning" || c.state === "relearning").length,
    review: q.filter((c) => c.state === "review").length,
    total: q.length,
  };
}

/**
 * A study session: the queue, plus learning cards waiting to come back.
 * @typedef {{ queue: string[], waiting: string[] }} Session
 */

/** @param {Card[]} queue @returns {Session} */
export function startSession(queue) {
  return { queue: queue.map((c) => c.id), waiting: [] };
}

/**
 * The next card to show, removed from the session. Learning cards that are
 * due come first; when nothing else is left, waiting ones are shown early.
 * @param {Session} session @param {Map<string, Card>} cards @param {number} now
 * @returns {Card | null}
 */
export function nextCard(session, cards, now) {
  session.queue = session.queue.filter((id) => cards.has(id));
  session.waiting = session.waiting.filter((id) => cards.has(id));
  const byDue = (/** @type {string} */ a, /** @type {string} */ b) => /** @type {Card} */ (cards.get(a)).due - /** @type {Card} */ (cards.get(b)).due;
  session.waiting.sort(byDue);
  const first = session.waiting[0];
  if (first && /** @type {Card} */ (cards.get(first)).due <= now) return /** @type {Card} */ (cards.get(/** @type {string} */ (session.waiting.shift())));
  const id = session.queue.shift() ?? session.waiting.shift();
  return id ? /** @type {Card} */ (cards.get(id)) : null;
}

/** After answering: learning cards come back later in the session. @param {Session} session @param {Card} updated @param {number} now */
export function afterAnswer(session, updated, now) {
  if ((updated.state === "learning" || updated.state === "relearning") && updated.due <= endOfDay(now)) {
    session.waiting.push(updated.id);
  }
}

/** Counts left in a session, for the header. @param {Session} session @param {Map<string, Card>} cards */
export function sessionCounts(session, cards) {
  const all = [...session.queue, ...session.waiting].map((id) => cards.get(id)).filter((c) => c !== undefined);
  return {
    new: all.filter((c) => c.state === "new").length,
    learn: all.filter((c) => c.state === "learning" || c.state === "relearning").length,
    review: all.filter((c) => c.state === "review").length,
  };
}

/**
 * Notes matching a search: every word must appear in the front, back or tags.
 * "tag:spanish" matches a tag exactly.
 * @param {Note[]} notes @param {string} query
 * @returns {Note[]}
 */
export function searchNotes(notes, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return notes;
  return notes.filter((n) => {
    const hay = `${n.front}\n${n.back}`.toLowerCase();
    const tags = n.tags.map((t) => t.toLowerCase());
    return words.every((w) => (w.startsWith("tag:") ? tags.includes(w.slice(4)) : hay.includes(w) || tags.some((t) => t.includes(w))));
  });
}
