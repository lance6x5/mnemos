/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Full backups as JSON: every deck, note, card schedule and review. Restoring
// checks each record and drops anything malformed or orphaned, so a damaged
// file can't leave the app in a broken state.

import { DEFAULT_NEW_PER_DAY, normalizeTags } from "./model.js";
import { START_EASE } from "./scheduler.js";

/** @typedef {import("./model.js").Data} Data */
/** @typedef {import("./model.js").Deck} Deck */
/** @typedef {import("./model.js").Note} Note */
/** @typedef {import("./model.js").Card} Card */
/** @typedef {import("./model.js").Review} Review */

export const BACKUP_APP = "mnemos";
export const BACKUP_FORMAT = 1;

/**
 * @param {Data} data @param {number} now @param {string} version
 * @returns {string}
 */
export function toBackup(data, now, version) {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      version,
      exportedAt: new Date(now).toISOString(),
      decks: data.decks,
      notes: data.notes,
      cards: data.cards,
      reviews: data.reviews,
    },
    null,
    1,
  );
}

const STATES = ["new", "learning", "review", "relearning"];
/** @param {unknown} v */
const isStr = (v) => typeof v === "string";
/** @param {unknown} v */
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
/** @param {unknown} v @param {number} d */
const num = (v, d) => (isNum(v) ? /** @type {number} */ (v) : d);

/**
 * Parse and check a backup file's text.
 * @param {string} text
 * @returns {{ data: Data, exportedAt: string | null, dropped: number }}
 */
export function fromBackup(text) {
  /** @type {any} */
  let raw;
  try {
    raw = JSON.parse(String(text).replace(/^﻿/, ""));
  } catch {
    throw new Error("This file isn't valid JSON, so it can't be a Mnemos backup.");
  }
  if (!raw || typeof raw !== "object" || raw.app !== BACKUP_APP) throw new Error("This file isn't a Mnemos backup.");
  if (!isNum(raw.format) || raw.format > BACKUP_FORMAT) throw new Error("This backup comes from a newer version of Mnemos. Update the app, then try again.");
  for (const k of ["decks", "notes", "cards", "reviews"]) {
    if (!Array.isArray(raw[k])) throw new Error(`This backup is damaged: "${k}" is missing.`);
  }
  let dropped = 0;
  /** @template T @param {any[]} list @param {(r: any) => T | null} fn @returns {T[]} */
  const keep = (list, fn) => {
    /** @type {T[]} */
    const out = [];
    const ids = new Set();
    for (const r of list) {
      const v = r && typeof r === "object" ? fn(r) : null;
      const id = v && /** @type {any} */ (v).id;
      if (v && !ids.has(id)) {
        ids.add(id);
        out.push(v);
      } else dropped++;
    }
    return out;
  };

  /** @type {Deck[]} */
  const decks = keep(raw.decks, (d) =>
    isStr(d.id) && isStr(d.name) ? { id: d.id, name: d.name, newPerDay: num(d.newPerDay, DEFAULT_NEW_PER_DAY), created: num(d.created, 0) } : null,
  );
  const deckIds = new Set(decks.map((d) => d.id));
  /** @type {Note[]} */
  const notes = keep(raw.notes, (n) =>
    isStr(n.id) && deckIds.has(n.deckId) && isStr(n.front)
      ? {
          id: n.id,
          deckId: n.deckId,
          type: n.type === "cloze" ? "cloze" : "basic",
          front: n.front,
          back: isStr(n.back) ? n.back : "",
          tags: Array.isArray(n.tags) ? normalizeTags(n.tags.filter(isStr)) : [],
          created: num(n.created, 0),
          modified: num(n.modified, num(n.created, 0)),
        }
      : null,
  );
  const noteDeck = new Map(notes.map((n) => [n.id, n.deckId]));
  /** @type {Card[]} */
  const cards = keep(raw.cards, (c) =>
    isStr(c.id) && noteDeck.has(c.noteId) && STATES.includes(c.state) && isNum(c.due)
      ? {
          id: c.id,
          noteId: c.noteId,
          deckId: /** @type {string} */ (noteDeck.get(c.noteId)),
          ord: num(c.ord, 0),
          state: c.state,
          due: c.due,
          interval: num(c.interval, 0),
          ease: num(c.ease, START_EASE),
          step: num(c.step, 0),
          reps: num(c.reps, 0),
          lapses: num(c.lapses, 0),
          created: num(c.created, 0),
        }
      : null,
  );
  /** @type {Review[]} */
  const reviews = keep(raw.reviews, (r) =>
    isStr(r.id) && isStr(r.cardId) && isStr(r.deckId) && isNum(r.time) && [1, 2, 3, 4].includes(r.grade) && STATES.includes(r.prevState)
      ? { id: r.id, cardId: r.cardId, deckId: r.deckId, time: r.time, grade: r.grade, prevState: r.prevState, prevInterval: num(r.prevInterval, 0), interval: num(r.interval, 0), due: num(r.due, r.time) }
      : null,
  );
  return { data: { decks, notes, cards, reviews }, exportedAt: isStr(raw.exportedAt) ? raw.exportedAt : null, dropped };
}
