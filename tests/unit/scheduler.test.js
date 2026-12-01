/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  schedule, newSchedule, previewIntervals, formatDays, formatWait,
  START_EASE, MIN_EASE, MAX_INTERVAL, LEARN_STEPS, RELEARN_STEPS,
} from "../../src/core/scheduler.js";
import { MINUTE, addDays, daysBetween, startOfDay } from "../../src/core/time.js";

// A fixed moment in the afternoon, local time, so day maths is predictable.
const NOW = new Date(2026, 10, 30, 14, 0, 0).getTime();

/** A review card with the given interval and ease, due now. */
const reviewCard = (interval, ease = START_EASE) => ({ ...newSchedule(NOW), state: "review", interval, ease, due: NOW, reps: 5 });

test("new card: Again starts the first learning step", () => {
  const s = schedule(newSchedule(NOW), 1, NOW);
  assert.equal(s.state, "learning");
  assert.equal(s.step, 0);
  assert.equal(s.due, NOW + LEARN_STEPS[0] * MINUTE);
  assert.equal(s.reps, 1);
});

test("new card: Good walks the learning steps, then graduates to 1 day", () => {
  let s = schedule(newSchedule(NOW), 3, NOW);
  assert.equal(s.state, "learning");
  assert.equal(s.step, 1);
  assert.equal(s.due, NOW + LEARN_STEPS[1] * MINUTE);
  const later = s.due;
  s = schedule(s, 3, later);
  assert.equal(s.state, "review");
  assert.equal(s.interval, 1);
  assert.equal(s.due, addDays(later, 1), "due at local midnight one day later");
  assert.equal(s.ease, START_EASE, "learning doesn't change ease");
});

test("new card: Hard on the first step waits halfway to the second", () => {
  const s = schedule(newSchedule(NOW), 2, NOW);
  assert.equal(s.state, "learning");
  assert.equal(s.due, NOW + ((LEARN_STEPS[0] + LEARN_STEPS[1]) / 2) * MINUTE);
});

test("new card: Easy graduates straight to 4 days", () => {
  const s = schedule(newSchedule(NOW), 4, NOW);
  assert.equal(s.state, "review");
  assert.equal(s.interval, 4);
  assert.equal(daysBetween(NOW, s.due), 4);
  assert.equal(s.due, startOfDay(s.due), "review due dates fall at midnight");
});

test("review: Good multiplies the interval by the ease", () => {
  const s = schedule(reviewCard(10), 3, NOW);
  assert.equal(s.interval, 25);
  assert.equal(s.ease, START_EASE);
  assert.equal(daysBetween(NOW, s.due), 25);
});

test("review: Hard grows by 1.2 and lowers ease by 0.15", () => {
  const s = schedule(reviewCard(10), 2, NOW);
  assert.equal(s.interval, 12);
  assert.equal(s.ease, 2.35);
});

test("review: Easy adds the bonus and raises ease by 0.15", () => {
  const s = schedule(reviewCard(10), 4, NOW);
  assert.equal(s.interval, Math.round(10 * 2.5 * 1.3));
  assert.equal(s.ease, 2.65);
});

test("review: answers are ordered Hard < Good < Easy, even for short intervals", () => {
  for (const ivl of [1, 2, 3, 5, 8]) {
    for (const ease of [MIN_EASE, 1.5, 2.5, 3]) {
      const [h, g, e] = [2, 3, 4].map((gr) => schedule(reviewCard(ivl, ease), gr, NOW).interval);
      assert.ok(h > ivl && h < g && g < e, `ivl ${ivl} ease ${ease}: ${h} ${g} ${e}`);
    }
  }
});

test("lapse: Again on a review card relearns, halves the interval and lowers ease", () => {
  const s = schedule(reviewCard(20), 1, NOW);
  assert.equal(s.state, "relearning");
  assert.equal(s.lapses, 1);
  assert.equal(s.ease, 2.3);
  assert.equal(s.interval, 10);
  assert.equal(s.due, NOW + RELEARN_STEPS[0] * MINUTE);
  // Good after relearning returns to review at the halved interval.
  const back = schedule(s, 3, s.due);
  assert.equal(back.state, "review");
  assert.equal(back.interval, 10);
  assert.equal(back.lapses, 1);
  assert.equal(daysBetween(s.due, back.due), 10);
});

test("lapse: Again while relearning stays on the relearning step", () => {
  const s = schedule(schedule(reviewCard(20), 1, NOW), 1, NOW + 10 * MINUTE);
  assert.equal(s.state, "relearning");
  assert.equal(s.lapses, 1, "only review-card failures count as lapses");
});

test("ease never drops below the minimum", () => {
  let s = reviewCard(4, 1.4);
  for (let i = 0; i < 5; i++) s = schedule({ ...s, state: "review" }, 1, NOW);
  assert.equal(s.ease, MIN_EASE);
  s = schedule(reviewCard(4, MIN_EASE), 2, NOW);
  assert.equal(s.ease, MIN_EASE);
});

test("a lapse never sets the interval below 1 day", () => {
  assert.equal(schedule(reviewCard(1), 1, NOW).interval, 1);
});

test("intervals are capped", () => {
  assert.equal(schedule(reviewCard(30000, 3), 4, NOW).interval, MAX_INTERVAL);
});

test("schedule is pure and rejects bad grades", () => {
  const card = reviewCard(10);
  const copy = { ...card };
  schedule(card, 3, NOW);
  assert.deepEqual(card, copy);
  assert.throws(() => schedule(card, 5, NOW), RangeError);
  assert.throws(() => schedule(card, 0, NOW), RangeError);
});

test("extra fields on a card are kept", () => {
  const card = { ...newSchedule(NOW), id: "n1:0", noteId: "n1", deckId: "d1", ord: 0, created: NOW };
  const s = schedule(card, 3, NOW);
  assert.equal(s.id, "n1:0");
  assert.equal(s.deckId, "d1");
});

test("due dates follow the local calendar across a month end", () => {
  const late = new Date(2026, 0, 31, 23, 30).getTime();
  const s = schedule(reviewCard(1), 3, late);
  const due = new Date(s.due);
  assert.equal(s.interval, 3);
  assert.deepEqual([due.getMonth(), due.getDate(), due.getHours(), due.getMinutes()], [1, 3, 0, 0]);
});

test("button labels preview the waits", () => {
  assert.deepEqual(previewIntervals(newSchedule(NOW), NOW), { 1: "1 min", 2: "6 min", 3: "10 min", 4: "4 d" });
  assert.deepEqual(previewIntervals(reviewCard(10), NOW), { 1: "10 min", 2: "12 d", 3: "25 d", 4: "1.1 mo" });
  assert.equal(formatDays(45), "1.5 mo");
  assert.equal(formatDays(400), "1.1 y");
  assert.equal(formatWait(90 * MINUTE), "2 h");
});
