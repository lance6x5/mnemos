/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  afterAnswer, buildQueue, dueCounts, emptyData, makeDeck, makeNote, nextCard,
  normalizeTags, searchNotes, sessionCounts, startSession, syncCards,
} from "../../src/core/model.js";
import { schedule } from "../../src/core/scheduler.js";
import { answeredToday, forecast, overallRetention, retentionSeries, streak } from "../../src/core/stats.js";
import { MINUTE, addDays } from "../../src/core/time.js";
import { SAMPLE_DECKS } from "../../src/core/samples.js";

const NOW = new Date(2026, 10, 30, 10).getTime();

/** A deck with `n` new basic cards. */
function deckWith(n, newPerDay = 20) {
  const data = emptyData();
  const deck = makeDeck("D", NOW, newPerDay);
  data.decks.push(deck);
  for (let i = 0; i < n; i++) {
    const note = makeNote({ deckId: deck.id, front: `q${i}`, back: `a${i}` }, NOW + i);
    data.notes.push(note);
    data.cards.push(...syncCards(note, [], NOW + i).add);
  }
  return { data, deck };
}

/** Answer a card in `data` at time t, logging a review. */
function answer(data, card, grade, t) {
  const updated = schedule(card, grade, t);
  data.cards = data.cards.map((c) => (c.id === card.id ? updated : c));
  data.reviews.push({ id: `r${data.reviews.length}`, cardId: card.id, deckId: card.deckId, time: t, grade, prevState: card.state, prevInterval: card.interval, interval: updated.interval, due: updated.due });
  return updated;
}

test("the daily new-card limit applies, counting cards already started today", () => {
  const { data, deck } = deckWith(8, 5);
  assert.equal(dueCounts(data, deck.id, NOW).new, 5);
  const q = buildQueue(data, deck.id, NOW);
  assert.deepEqual(q.map((c) => c.created), [0, 1, 2, 3, 4].map((i) => NOW + i), "oldest first");
  answer(data, q[0], 4, NOW);
  answer(data, q[1], 4, NOW);
  assert.equal(dueCounts(data, deck.id, NOW).new, 3);
  // Tomorrow the limit resets.
  assert.equal(dueCounts(data, deck.id, addDays(NOW, 1) + 8 * 3600_000).new, 5);
});

test("queue order: due learning cards, then reviews due today, then new", () => {
  const { data, deck } = deckWith(3);
  const [a, b] = data.cards;
  answer(data, a, 1, NOW); // learning, due in 1 min
  const r = answer(data, b, 4, addDays(NOW, -4)); // review, due today
  assert.equal(r.state, "review");
  const q = buildQueue(data, deck.id, NOW + 2 * MINUTE);
  assert.deepEqual(q.map((c) => c.state), ["learning", "review", "new"]);
  assert.deepEqual(dueCounts(data, deck.id, NOW + 2 * MINUTE), { new: 1, learn: 1, review: 1, total: 3 });
});

test("reviews due later aren't in today's queue", () => {
  const { data, deck } = deckWith(1);
  answer(data, data.cards[0], 4, NOW);
  assert.equal(dueCounts(data, deck.id, NOW).total, 0);
  assert.equal(dueCounts(data, deck.id, addDays(NOW, 4)).review, 1);
});

test("a session brings learning cards back until they graduate", () => {
  const { data, deck } = deckWith(2);
  const session = startSession(buildQueue(data, deck.id, NOW));
  let t = NOW;
  const seen = [];
  for (let i = 0; i < 10; i++) {
    const map = new Map(data.cards.map((c) => [c.id, c]));
    const card = nextCard(session, map, t);
    if (!card) break;
    seen.push(card.id);
    const updated = answer(data, card, 3, t);
    afterAnswer(session, updated, t);
    t += 30_000;
  }
  // Each new card: Good (to the 10-minute step), Good (graduates).
  assert.equal(seen.length, 4);
  assert.ok(data.cards.every((c) => c.state === "review"));
  assert.deepEqual(sessionCounts(session, new Map(data.cards.map((c) => [c.id, c]))), { new: 0, learn: 0, review: 0 });
});

test("all-decks queue respects each deck's limit", () => {
  const one = deckWith(4, 2);
  const two = deckWith(4, 3);
  const data = { ...one.data, decks: [...one.data.decks, ...two.data.decks], notes: [...one.data.notes, ...two.data.notes], cards: [...one.data.cards, ...two.data.cards] };
  assert.equal(dueCounts(data, null, NOW).new, 5);
});

test("search matches every word in text or tags, and tag: exactly", () => {
  const notes = [
    makeNote({ deckId: "d", front: "el perro", back: "dog", tags: "animals nouns" }, 0),
    makeNote({ deckId: "d", front: "el gato", back: "cat", tags: "animals" }, 0),
    makeNote({ deckId: "d", front: "comer", back: "to eat", tags: "verbs" }, 0),
  ];
  assert.equal(searchNotes(notes, "").length, 3);
  assert.deepEqual(searchNotes(notes, "EL dog").map((n) => n.back), ["dog"]);
  assert.deepEqual(searchNotes(notes, "tag:animals").map((n) => n.back), ["dog", "cat"]);
  assert.deepEqual(searchNotes(notes, "tag:anim").length, 0);
  assert.deepEqual(searchNotes(notes, "verb").map((n) => n.back), ["to eat"]);
});

test("normalizeTags trims, drops # and duplicates (case-insensitively)", () => {
  assert.deepEqual(normalizeTags(" #Spanish spanish, verbs;; "), ["Spanish", "verbs"]);
  assert.deepEqual(normalizeTags(["a", " b ", ""]), ["a", "b"]);
});

test("stats: streak, forecast and retention", () => {
  const { data } = deckWith(3);
  const day = (n) => addDays(NOW, n) + 9 * 3600_000;
  // Reviews on the last three days, not before.
  answer(data, data.cards[0], 4, day(-2));
  answer(data, data.cards[1], 4, day(-1));
  assert.equal(streak(data.reviews, day(0)), 2, "today's reviews may still come");
  answer(data, data.cards[2], 4, day(0));
  assert.equal(streak(data.reviews, day(0)), 3);
  assert.equal(streak(data.reviews, day(2)), 0);
  assert.equal(answeredToday(data.reviews, day(0)), 1);

  // cards[0] graduated 4 days from day -2, so it's due on day 2.
  const f = forecast(data.cards, day(0));
  assert.deepEqual(f, { today: 0, tomorrow: 0, week: 3 });
  assert.deepEqual(forecast(data.cards, day(1)), { today: 0, tomorrow: 1, week: 3 });

  // Retention counts only review-card answers: two passes and a lapse.
  const c0 = data.cards.find((c) => c.id === data.cards[0].id);
  answer(data, c0, 3, day(2));
  const c1 = data.cards.find((c) => c.id === data.cards[1].id);
  answer(data, c1, 1, day(3));
  const c2 = data.cards.find((c) => c.id === data.cards[2].id);
  answer(data, c2, 3, day(4));
  const series = retentionSeries(data.reviews, day(4), 30);
  assert.equal(series.length, 30);
  assert.equal(series.at(-1).reviews, 1);
  assert.equal(series.filter((d) => d.answers).length, 6);
  assert.equal(overallRetention(series), 2 / 3);
  assert.equal(overallRetention(retentionSeries([], NOW)), null);
});

test("sample decks are well formed", () => {
  assert.equal(SAMPLE_DECKS.length, 3);
  for (const s of SAMPLE_DECKS) {
    assert.ok(s.cards.length >= 10, s.name);
    for (const c of s.cards) {
      const note = makeNote({ deckId: "d", front: c.front, back: c.back, tags: c.tags }, 0);
      assert.ok(syncCards(note, [], 0).add.length >= 1, c.front);
      if (note.type === "basic") assert.ok(c.back, `${c.front} has a back`);
    }
  }
});
