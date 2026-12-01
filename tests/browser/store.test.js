/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The IndexedDB layer, in a throwaway database.
import { test, assert, run } from "./harness.js";
import { openStore, deleteDatabase } from "../../src/app/store.js";
import { fromBackup, toBackup } from "../../src/core/backup.js";
import { emptyData, makeDeck, makeNote, syncCards } from "../../src/core/model.js";

const NAME = `mnemos-test-${Date.now()}`;

test("a new database is empty", async () => {
  const store = await openStore(NAME);
  const data = await store.loadAll();
  store.close();
  assert(data.decks.length === 0 && data.cards.length === 0 && data.reviews.length === 0, "not empty");
});

test("apply() writes and deletes in one go, and survives reopening", async () => {
  const deck = makeDeck("Test", 1);
  const note = makeNote({ deckId: deck.id, front: "{{c1::a}} {{c2::b}}" }, 1);
  const cards = syncCards(note, [], 1).add;
  let store = await openStore(NAME);
  await store.apply({ put: { decks: [deck], notes: [note], cards } });
  await store.apply({ del: { cards: [cards[1].id] } });
  store.close();
  store = await openStore(NAME);
  const data = await store.loadAll();
  store.close();
  assert(data.decks[0]?.name === "Test", "deck saved");
  assert(data.cards.length === 1 && data.cards[0].id === cards[0].id, `cards: ${data.cards.map((c) => c.id)}`);
});

test("meta values round-trip", async () => {
  const store = await openStore(NAME);
  await store.setMeta("lastBackupAt", 12345);
  const v = await store.getMeta("lastBackupAt");
  const missing = await store.getMeta("nope");
  store.close();
  assert(v === 12345 && missing === undefined, `${v} ${missing}`);
});

test("replaceAll() with a restored backup replaces everything", async () => {
  const data = emptyData();
  const deck = makeDeck("Restored", 2);
  data.decks.push(deck);
  const note = makeNote({ deckId: deck.id, front: "q", back: "a" }, 2);
  data.notes.push(note);
  data.cards.push(...syncCards(note, [], 2).add);
  const restored = fromBackup(toBackup(data, 2, "test")).data;
  const store = await openStore(NAME);
  await store.replaceAll(restored);
  const back = await store.loadAll();
  store.close();
  assert(back.decks.length === 1 && back.decks[0].name === "Restored", "decks replaced");
  assert(JSON.stringify(back) === JSON.stringify(restored), "same data back");
});

test("the test database is deleted", async () => {
  await deleteDatabase(NAME);
  const dbs = (await indexedDB.databases?.()) ?? [];
  assert(!dbs.some((d) => d.name === NAME), "still there");
});

run();
