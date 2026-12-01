/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Small DOM helpers. h() only ever sets text and attributes, never HTML;
// the one place card HTML is inserted is setSafeHtml(), and only with the
// output of src/core/format.js, which escapes everything the user typed.

/** @typedef {Node | string | number | null | undefined | false} Child */

const PROPS = new Set(["value", "checked", "disabled", "hidden", "selected", "type"]);

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, any>} [props]
 * @param {...(Child | Child[])} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) /** @type {any} */ (el)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c != null && c !== false) el.append(typeof c === "number" ? String(c) : c);
  }
  return el;
}

/** @param {string} tag @param {Record<string, string | number>} [attrs] @returns {SVGElement} */
export function svg(tag, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/**
 * @template {HTMLElement} [T=HTMLElement]
 * @param {string} id
 * @returns {T}
 */
export function byId(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return /** @type {T} */ (el);
}

/** Only for HTML from formatText(), renderCloze() or cardFaces(). @param {Element} el @param {string} safeHtml */
export function setSafeHtml(el, safeHtml) {
  el.innerHTML = safeHtml;
}

/** @param {Element} el @param {...(Child | Child[])} children */
export function fill(el, ...children) {
  el.replaceChildren(...children.flat().filter((c) => c != null && c !== false).map((c) => (typeof c === "number" ? String(c) : /** @type {Node | string} */ (c))));
}
