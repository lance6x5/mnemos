/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, formatText, plainText } from "../../src/core/format.js";
import { cardFaces, makeNote, syncCards } from "../../src/core/model.js";

test("escapeHtml escapes the five special characters", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
});

test("formatting: bold, italics, code and line breaks", () => {
  assert.equal(formatText("**bold** and *it*"), "<strong>bold</strong> and <em>it</em>");
  assert.equal(formatText("a\nb\r\nc"), "a<br>b<br>c");
  assert.equal(formatText("use `a*b*c` here"), "use <code>a*b*c</code> here");
  assert.equal(formatText("2 * 3 * 4"), "2 * 3 * 4", "lone asterisks with spaces stay literal");
  assert.equal(formatText("**not closed"), "**not closed");
});

const ATTACKS = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  '"><svg onload=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  "**<b onclick=alert(1)>x</b>**",
  "`<script>`",
  "*<iframe src=//example.com>*",
  "</code><script>x</script>",
];

/** Tag names in an HTML string. @param {string} html */
const tagsIn = (html) => [...html.matchAll(/<\/?([a-z]+)/gi)].map((m) => m[1].toLowerCase());

test("no user text can inject markup", () => {
  for (const attack of ATTACKS) {
    const html = formatText(attack);
    assert.ok(tagsIn(html).every((t) => ["strong", "em", "code", "br"].includes(t)), `${attack} -> ${html}`);
    assert.ok(!/<[^>]*\son\w+=/i.test(html), `event handler in ${html}`);
  }
  assert.equal(formatText("&lt;script&gt;"), "&amp;lt;script&amp;gt;", "entities are escaped, not decoded");
});

test("card faces escape both sides of basic and cloze cards", () => {
  for (const attack of ATTACKS) {
    for (const front of [attack, `{{c1::${attack}}}`, `${attack} {{c1::x::${attack}}}`]) {
      const note = makeNote({ deckId: "d", front, back: attack }, 0);
      const [card] = syncCards(note, [], 0).add;
      const { front: f, back: b } = cardFaces(note, card);
      for (const html of [f, b]) {
        assert.ok(tagsIn(html).every((t) => ["strong", "em", "code", "br", "mark", "div"].includes(t)), `${front} -> ${html}`);
        assert.ok(!/<[^>]*\son\w+=/i.test(html), `event handler in ${html}`);
      }
    }
  }
});

test("plainText strips formatting and clozes", () => {
  assert.equal(plainText("**Hi** *there* `x`\n{{c1::Paris::city}}"), "Hi there x Paris");
});
