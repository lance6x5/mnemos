/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { parseCloze, renderCloze, clozeAnswers, hasCloze } from "../../src/core/cloze.js";
import { makeNote, syncCards, cardFaces } from "../../src/core/model.js";

test("parseCloze finds each number once, sorted", () => {
  assert.deepEqual(parseCloze("{{c2::b}} and {{c1::a}} and {{c2::again}}"), [1, 2]);
  assert.deepEqual(parseCloze("{{c10::x}} {{c3::y}}"), [3, 10]);
  assert.deepEqual(parseCloze("no clozes here"), []);
  assert.deepEqual(parseCloze("{{c1::}} is empty"), []);
  assert.deepEqual(parseCloze("{{c0::zero}} {{x1::bad}} {c1::single}"), []);
  assert.equal(hasCloze("{{c1::yes}}"), true);
});

test("parseCloze handles hints and multi-line answers", () => {
  assert.deepEqual(parseCloze("{{c1::Paris::city}}"), [1]);
  assert.deepEqual(clozeAnswers("{{c1::Paris::city}} {{c1::France}}", 1), ["Paris", "France"]);
  assert.deepEqual(clozeAnswers("{{c1::line one\nline two}}", 1), ["line one\nline two"]);
});

test("the question hides only this card's gaps", () => {
  const text = "{{c1::Paris}} is the capital of {{c2::France}}";
  assert.equal(renderCloze(text, 1, false), '<mark class="cloze cloze-gap">[…]</mark> is the capital of France');
  assert.equal(renderCloze(text, 2, false), 'Paris is the capital of <mark class="cloze cloze-gap">[…]</mark>');
});

test("the answer marks this card's gaps", () => {
  assert.equal(renderCloze("{{c1::Paris}} is in {{c2::France}}", 1, true), '<mark class="cloze">Paris</mark> is in France');
});

test("hints show in the gap", () => {
  assert.equal(renderCloze("{{c1::Paris::city}}", 1, false), '<mark class="cloze cloze-gap">[city]</mark>');
  assert.equal(renderCloze("{{c1::Paris::city}}", 1, true), '<mark class="cloze">Paris</mark>');
});

test("cloze text is escaped and formatted", () => {
  const html = renderCloze("**{{c1::<b>x</b>}}** `{{c2::y}}`", 1, true);
  assert.equal(html, '<strong><mark class="cloze">&lt;b&gt;x&lt;/b&gt;</mark></strong> <code>y</code>');
  assert.ok(!renderCloze("{{c1::<img src=x onerror=alert(1)>}}", 1, false).includes("<img"));
  assert.ok(!renderCloze("{{c1::<img src=x onerror=alert(1)>}}", 1, true).includes("<img"));
});

test("the private marker characters in user text can't forge tags", () => {
  assert.equal(renderCloze("evil {{c1::a}}", 1, true), 'evil <mark class="cloze">a</mark>');
});

test("a cloze note makes one card per number, and edits keep schedules", () => {
  const now = 1_000;
  const note = makeNote({ deckId: "d", front: "{{c1::a}} {{c2::b}} {{c1::c}}" }, now);
  assert.equal(note.type, "cloze");
  const first = syncCards(note, [], now);
  assert.deepEqual(first.add.map((c) => c.ord), [1, 2]);
  assert.equal(first.add[0].id, `${note.id}:1`);
  const studied = first.add.map((c) => (c.ord === 1 ? { ...c, state: "review", interval: 5 } : c));
  const edited = { ...note, front: "{{c1::a}} {{c3::d}}" };
  const change = syncCards(edited, studied, now);
  assert.deepEqual(change.add.map((c) => c.ord), [3]);
  assert.deepEqual(change.remove.map((c) => c.ord), [2]);
  assert.equal(change.update.length, 0, "card 1 is untouched and keeps its schedule");
  const moved = syncCards({ ...edited, deckId: "other" }, studied, now);
  assert.deepEqual(moved.update.map((c) => [c.ord, c.deckId, c.interval]), [[1, "other", 5]]);
});

test("cardFaces for a cloze card appends the extra text", () => {
  const note = makeNote({ deckId: "d", front: "{{c1::Oslo}} is in Norway", back: "*Fjords*" }, 0);
  const [card] = syncCards(note, [], 0).add;
  const faces = cardFaces(note, card);
  assert.equal(faces.front, '<mark class="cloze cloze-gap">[…]</mark> is in Norway');
  assert.equal(faces.back, '<mark class="cloze">Oslo</mark> is in Norway<div class="extra"><em>Fjords</em></div>');
});
