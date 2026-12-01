/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Safe rendering of card text. Everything the user typed is HTML-escaped
// first; only then are our own few tags added, so card text can never inject
// markup, scripts or event handlers. Supported formatting:
//   **bold**   *italics*   `code`   and line breaks.

const ESCAPES = /** @type {Record<string, string>} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" });

/** @param {string} text */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** Bold and italics on text that is already escaped. @param {string} escaped */
function emphasis(escaped) {
  return escaped
    .replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(?=\S)([^*\n]*?\S)\*/g, "<em>$1</em>");
}

/**
 * Card text to safe HTML.
 * @param {string} text
 * @returns {string}
 */
export function formatText(text) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n");
  let out = "";
  let last = 0;
  // `code` spans first, so * inside code stays literal.
  for (const m of src.matchAll(/`([^`\n]+)`/g)) {
    out += emphasis(escapeHtml(src.slice(last, m.index)));
    out += `<code>${escapeHtml(m[1])}</code>`;
    last = /** @type {number} */ (m.index) + m[0].length;
  }
  out += emphasis(escapeHtml(src.slice(last)));
  return out.replace(/\n/g, "<br>");
}

/** Card text as plain text without formatting marks, for previews and search. @param {string} text */
export function plainText(text) {
  return String(text ?? "")
    .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
