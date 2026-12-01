/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Time helpers. Days follow the device's local calendar, so "due today"
// means before local midnight, and daylight-saving changes don't shift cards.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Local midnight at the start of the day containing `t`. @param {number} t */
export function startOfDay(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `days` calendar days after the day containing `t`. @param {number} t @param {number} days */
export function addDays(t, days) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** The last millisecond of the day containing `t`. @param {number} t */
export function endOfDay(t) {
  return addDays(t, 1) - 1;
}

/** "2026-11-30" in local time. @param {number} t */
export function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Whole calendar days from the day of `a` to the day of `b`. @param {number} a @param {number} b */
export function daysBetween(a, b) {
  return Math.round((startOfDay(b) - startOfDay(a)) / DAY);
}

/** A short random id, unique enough for one person's cards. */
export function uid() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);
}
