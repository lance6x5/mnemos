/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { toBackup, fromBackup } from "../../src/core/backup.js";
import { emptyData, makeDeck, makeNote, syncCards } from "../../src/core/model.js";
import { schedule } from "../../src/core/scheduler.js";

const NOW = new Date(2026, 10, 30, 9).getTime();

function sampleData() {
  const data = emptyData();
  const deck = makeDeck("Spanish", NOW, 15);
  data.decks.push(deck);
  const basic = makeNote({ deckId: deck.id, front: "hola", back: "hello", tags: "greetings" }, NOW);
  const cloze = makeNote({ deckId: deck.id, front: "{{c1::Buenos}} {{c2::días}}", back: "good morning" }, NOW + 1);
  data.notes.push(basic, cloze);
  data.cards.push(...syncCards(basic, [], NOW).add, ...syncCards(cloze, [], NOW).add);
  const studied = schedule(data.cards[0], 4, NOW);
  data.cards[0] = studied;
  data.reviews.push({ id: "r1", cardId: studied.id, deckId: deck.id, time: NOW, grade: 4, prevState: "new", prevInterval: 0, interval: studied.interval, due: studied.due });
  return data;
}

test("backup round trip keeps everything", () => {
  const data = sampleData();
  const text = toBackup(data, NOW, "9.9.9");
  const meta = JSON.parse(text);
  assert.equal(meta.app, "mnemos");
  assert.equal(meta.version, "9.9.9");
  assert.equal(meta.exportedAt, new Date(NOW).toISOString());
  const { data: back, dropped, exportedAt } = fromBackup(text);
  assert.deepEqual(back, data);
  assert.equal(dropped, 0);
  assert.equal(exportedAt, new Date(NOW).toISOString());
  assert.equal(back.cards.length, 3);
});

test("a byte-order mark before the JSON is fine", () => {
  assert.equal(fromBackup("﻿" + toBackup(sampleData(), NOW, "1")).data.decks.length, 1);
});

test("restoring rejects files that aren't backups", () => {
  assert.throws(() => fromBackup("not json"), /valid JSON/);
  assert.throws(() => fromBackup("{}"), /isn't a Mnemos backup/);
  assert.throws(() => fromBackup('{"app":"other","format":1}'), /isn't a Mnemos backup/);
  assert.throws(() => fromBackup('{"app":"mnemos","format":99,"decks":[],"notes":[],"cards":[],"reviews":[]}'), /newer version/);
  assert.throws(() => fromBackup('{"app":"mnemos","format":1,"decks":[]}'), /damaged/);
});

test("malformed, duplicate and orphaned records are dropped", () => {
  const raw = JSON.parse(toBackup(sampleData(), NOW, "1"));
  raw.decks.push({ id: 42, name: "bad id" }, null, raw.decks[0]);
  raw.notes.push({ id: "orphan", deckId: "missing", front: "x" });
  raw.cards.push({ id: "c-orphan", noteId: "orphan", state: "new", due: 0 }, { id: "c-bad", noteId: raw.notes[0].id, state: "weird", due: 0 });
  raw.reviews.push({ id: "r-bad", grade: 7 });
  const { data, dropped } = fromBackup(JSON.stringify(raw));
  assert.equal(data.decks.length, 1);
  assert.equal(data.notes.length, 2);
  assert.equal(data.cards.length, 3);
  assert.equal(data.reviews.length, 1);
  assert.equal(dropped, 7);
});

test("missing optional fields get defaults, and a card's deck follows its note", () => {
  const raw = {
    app: "mnemos",
    format: 1,
    decks: [{ id: "d", name: "D" }],
    notes: [{ id: "n", deckId: "d", front: "q", tags: ["a", 5, "a"] }],
    cards: [{ id: "n:0", noteId: "n", deckId: "elsewhere", state: "new", due: 5 }],
    reviews: [],
  };
  const { data } = fromBackup(JSON.stringify(raw));
  assert.equal(data.decks[0].newPerDay, 20);
  assert.deepEqual(data.notes[0].tags, ["a"]);
  assert.equal(data.notes[0].back, "");
  assert.equal(data.cards[0].deckId, "d");
  assert.equal(data.cards[0].ease, 2.5);
});
