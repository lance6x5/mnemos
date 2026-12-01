/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// CSV and TSV, as spreadsheets write them (RFC 4180): fields in double quotes
// may contain the delimiter, line breaks and doubled quotes (""). A leading
// byte-order mark is ignored, and both CRLF and LF line endings work.

import { normalizeTags } from "./model.js";

/**
 * The likely delimiter, from the first line (outside quotes): tab, semicolon or comma.
 * @param {string} text
 * @returns {"\t" | ";" | ","}
 */
export function detectDelimiter(text) {
  const src = stripBom(text);
  let tabs = 0, semis = 0, commas = 0, quoted = false;
  for (const ch of src) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch === "\t") tabs++;
    else if (!quoted && ch === ";") semis++;
    else if (!quoted && ch === ",") commas++;
  }
  if (tabs > 0) return "\t";
  if (semis > commas) return ";";
  return ",";
}

/** @param {string} text */
function stripBom(text) {
  return String(text ?? "").replace(/^﻿/, "");
}

/**
 * Rows of fields. Blank lines are dropped.
 * @param {string} text
 * @param {string} [delimiter] detected when not given
 * @returns {string[][]}
 */
export function parseDelimited(text, delimiter) {
  const src = stripBom(text);
  const d = delimiter ?? detectDelimiter(src);
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = "";
  let quoted = false;
  let wasQuoted = false;
  const endField = () => {
    row.push(field);
    field = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "" && !wasQuoted) {
      quoted = true;
      wasQuoted = true;
    } else if (ch === d) {
      endField();
    } else if (ch === "\r") {
      if (src[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") {
      endRow();
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0 || wasQuoted) endRow();
  return rows;
}

/**
 * @typedef {object} ImportRow
 * @property {string} front
 * @property {string} back
 * @property {string[]} tags
 */

/**
 * Turn parsed rows (front, back[, tags]) into cards to import. A first row of
 * "front,back[,tags]" is treated as a header. Rows without a front are skipped.
 * @param {string[][]} rows
 * @returns {{ cards: ImportRow[], skipped: number, header: boolean }}
 */
export function rowsToCards(rows) {
  const first = rows[0]?.map((f) => f.trim().toLowerCase());
  const header = Boolean(first && first[0] === "front" && first[1] === "back");
  /** @type {ImportRow[]} */
  const cards = [];
  let skipped = 0;
  for (const r of header ? rows.slice(1) : rows) {
    const front = (r[0] ?? "").trim();
    if (!front || r.every((f) => f.trim() === "")) {
      skipped++;
      continue;
    }
    cards.push({ front, back: (r[1] ?? "").trim(), tags: normalizeTags(r[2] ?? "") });
  }
  return { cards, skipped, header };
}

/** @param {string} field @param {string} d */
function quote(field, d) {
  const s = String(field ?? "");
  return s.includes(d) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Rows to CSV text with CRLF line endings.
 * @param {string[][]} rows @param {string} [delimiter]
 */
export function toDelimited(rows, delimiter = ",") {
  return rows.map((r) => r.map((f) => quote(f, delimiter)).join(delimiter)).join("\r\n") + "\r\n";
}
