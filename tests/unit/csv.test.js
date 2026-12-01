/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { detectDelimiter, parseDelimited, rowsToCards, toDelimited } from "../../src/core/csv.js";

test("simple rows, with and without a final newline", () => {
  assert.deepEqual(parseDelimited("a,b\nc,d"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(parseDelimited("a,b\nc,d\n"), [["a", "b"], ["c", "d"]]);
});

test("CRLF line endings and blank lines", () => {
  assert.deepEqual(parseDelimited("a,b\r\n\r\nc,d\r\n"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(parseDelimited("a,b\rc,d"), [["a", "b"], ["c", "d"]], "old Mac CR endings");
});

test("quoted fields with commas, doubled quotes and newlines", () => {
  const text = '"Paris, France","She said ""bonjour""","line one\nline two"\nx,y,z';
  assert.deepEqual(parseDelimited(text), [
    ["Paris, France", 'She said "bonjour"', "line one\nline two"],
    ["x", "y", "z"],
  ]);
  assert.deepEqual(parseDelimited('"a\r\nb",c'), [["a\r\nb", "c"]], "CRLF inside quotes is kept");
});

test("empty fields and quoted empty fields", () => {
  assert.deepEqual(parseDelimited('a,,c\n"",b,""'), [["a", "", "c"], ["", "b", ""]]);
});

test("a byte-order mark is ignored", () => {
  assert.deepEqual(parseDelimited("﻿front,back\nhola,hello"), [["front", "back"], ["hola", "hello"]]);
  assert.equal(detectDelimiter("﻿a\tb"), "\t");
});

test("delimiter detection: tabs, semicolons, commas, ignoring quoted ones", () => {
  assert.equal(detectDelimiter("a\tb, c\n"), "\t");
  assert.equal(detectDelimiter("a;b;c"), ";");
  assert.equal(detectDelimiter("a,b"), ",");
  assert.equal(detectDelimiter('"x;y;z",b'), ",");
  assert.deepEqual(parseDelimited("hola\thello, hi\tspanish"), [["hola", "hello, hi", "spanish"]]);
});

test("quotes inside an unquoted field are kept literally", () => {
  assert.deepEqual(parseDelimited('5" screen,small'), [['5" screen', "small"]]);
});

test("rowsToCards: header, tags and skipped rows", () => {
  const rows = parseDelimited("Front,Back,Tags\nhola,hello,spanish greetings\n,orphan back\ngato,cat\n");
  const { cards, skipped, header } = rowsToCards(rows);
  assert.equal(header, true);
  assert.equal(skipped, 1);
  assert.deepEqual(cards, [
    { front: "hola", back: "hello", tags: ["spanish", "greetings"] },
    { front: "gato", back: "cat", tags: [] },
  ]);
  assert.equal(rowsToCards(parseDelimited("a,b")).header, false);
});

test("rowsToCards: tags split on spaces, commas or semicolons, without duplicates", () => {
  const { cards } = rowsToCards([["q", "a", "one;two, three  one #four"]]);
  assert.deepEqual(cards[0].tags, ["one", "two", "three", "four"]);
});

test("toDelimited quotes only what needs it, and round-trips", () => {
  const rows = [["front", "back", "tags"], ["a, b", 'say "hi"', "x y"], ["line\nbreak", " padded ", ""]];
  const text = toDelimited(rows);
  assert.equal(text.split("\r\n")[1], '"a, b","say ""hi""",x y');
  assert.deepEqual(parseDelimited(text), rows);
  assert.deepEqual(parseDelimited("﻿" + toDelimited(rows, "\t"), "\t"), rows);
});
