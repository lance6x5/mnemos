/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Cloze deletions: "{{c1::Paris}} is the capital of {{c2::France}}" makes
// two cards. "{{c1::Paris::city}}" shows the hint "city" in the gap. Several
// gaps may share a number; they're hidden together on that card.

import { formatText } from "./format.js";

const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;
// Private-use markers that survive escaping and formatting, swapped for
// <mark> tags at the end. Any in the user's own text are removed first.
const OPEN = "";
const CLOSE = "";

/** Card numbers in the text, sorted, without duplicates. @param {string} text @returns {number[]} */
export function parseCloze(text) {
  const ords = new Set();
  for (const m of String(text ?? "").matchAll(CLOZE)) {
    const n = Number(m[1]);
    if (n > 0 && m[2].trim() !== "") ords.add(n);
  }
  return [...ords].sort((a, b) => a - b);
}

/** @param {string} text */
export function hasCloze(text) {
  return parseCloze(text).length > 0;
}

/**
 * The question (gaps for card `ord`) or the answer (gaps filled and marked),
 * as safe HTML. Other cards' gaps always show their answer.
 * @param {string} text @param {number} ord @param {boolean} reveal
 * @returns {string}
 */
export function renderCloze(text, ord, reveal) {
  const clean = String(text ?? "").replace(/[]/g, "");
  const marked = clean.replace(CLOZE, (_all, n, answer, hint) => {
    if (Number(n) !== ord) return answer;
    if (reveal) return OPEN + answer + CLOSE;
    return OPEN + (hint && hint.trim() ? `[${hint.trim()}]` : "[…]") + CLOSE;
  });
  const cls = reveal ? "cloze" : "cloze cloze-gap";
  return formatText(marked).replaceAll(OPEN, `<mark class="${cls}">`).replaceAll(CLOSE, "</mark>");
}

/** The answer text for card `ord`, e.g. "Paris". @param {string} text @param {number} ord */
export function clozeAnswers(text, ord) {
  return [...String(text ?? "").matchAll(CLOZE)].filter((m) => Number(m[1]) === ord).map((m) => m[2]);
}
