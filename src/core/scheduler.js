/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Spaced-repetition scheduling: SM-2 (the SuperMemo 2 algorithm), with the
// short learning steps and four answer buttons that Anki popularized.
//
//  - New cards go through learning steps (1 min, then 10 min). Good moves to
//    the next step; after the last one the card "graduates" with a 1-day
//    interval. Easy graduates at once with 4 days. Again goes back to step 1.
//  - Review cards: Good multiplies the interval by the card's ease (starts at
//    2.5). Hard multiplies by 1.2 and lowers ease by 0.15. Easy multiplies by
//    ease × 1.3 and raises ease by 0.15. Ease never drops below 1.3.
//  - Again on a review card is a lapse: ease drops by 0.20, the interval is
//    halved, and the card is relearned with one 10-minute step.
//  - Review due dates fall at local midnight, so a card is due for the whole
//    day; intervals are capped at 100 years.

import { MINUTE, DAY, addDays } from "./time.js";

export const LEARN_STEPS = [1, 10]; // minutes
export const RELEARN_STEPS = [10]; // minutes
export const GRADUATING_INTERVAL = 1; // days
export const EASY_INTERVAL = 4; // days
export const START_EASE = 2.5;
export const MIN_EASE = 1.3;
export const HARD_FACTOR = 1.2;
export const EASY_BONUS = 1.3;
export const LAPSE_FACTOR = 0.5;
export const MAX_INTERVAL = 36500;

/** @typedef {1 | 2 | 3 | 4} Grade 1 Again, 2 Hard, 3 Good, 4 Easy */
/** @typedef {"new" | "learning" | "review" | "relearning"} CardState */
/**
 * @typedef {object} Schedule
 * @property {CardState} state
 * @property {number} due      ms timestamp when the card is next shown
 * @property {number} interval days; for relearning cards, the interval to return to
 * @property {number} ease
 * @property {number} step     index into the (re)learning steps
 * @property {number} reps     answers so far
 * @property {number} lapses   times a review card was forgotten
 */

export const GRADE_NAMES = /** @type {const} */ ({ 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" });

/** @param {number} now @returns {Schedule} */
export function newSchedule(now) {
  return { state: "new", due: now, interval: 0, ease: START_EASE, step: 0, reps: 0, lapses: 0 };
}

/** @param {number} x */
const round2 = (x) => Math.round(x * 100) / 100;
/** @param {number} days */
const clampInterval = (days) => Math.min(MAX_INTERVAL, Math.max(1, Math.round(days)));

/**
 * The card's schedule after answering it with `grade` at time `now`.
 * Pure: returns a new object and leaves `s` unchanged.
 * @template {Schedule} T
 * @param {T} s
 * @param {Grade} grade
 * @param {number} now
 * @returns {T}
 */
export function schedule(s, grade, now) {
  if (![1, 2, 3, 4].includes(grade)) throw new RangeError(`grade must be 1 to 4, not ${grade}`);
  const next = { ...s, reps: s.reps + 1 };
  if (s.state === "review") return review(next, grade, now);
  return learn(next, grade, now, s.state === "relearning");
}

/**
 * @template {Schedule} T
 * @param {T} c @param {Grade} grade @param {number} now @param {boolean} relearning
 * @returns {T}
 */
function learn(c, grade, now, relearning) {
  const steps = relearning ? RELEARN_STEPS : LEARN_STEPS;
  const learningState = relearning ? "relearning" : "learning";
  const step = Math.min(c.step, steps.length - 1);
  /** @param {number} days */
  const graduate = (days) => {
    const interval = clampInterval(days);
    return { ...c, state: /** @type {CardState} */ ("review"), step: 0, interval, due: addDays(now, interval) };
  };
  switch (grade) {
    case 1:
      return { ...c, state: learningState, step: 0, due: now + steps[0] * MINUTE };
    case 2: {
      // Repeat this step; on the first step, wait halfway to the second.
      const minutes = step === 0 && steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[step];
      return { ...c, state: learningState, step, due: now + minutes * MINUTE };
    }
    case 3:
      if (step + 1 < steps.length) {
        return { ...c, state: learningState, step: step + 1, due: now + steps[step + 1] * MINUTE };
      }
      return graduate(relearning ? c.interval : GRADUATING_INTERVAL);
    default:
      return graduate(relearning ? c.interval + 1 : EASY_INTERVAL);
  }
}

/**
 * @template {Schedule} T
 * @param {T} c @param {Grade} grade @param {number} now
 * @returns {T}
 */
function review(c, grade, now) {
  const ivl = Math.max(1, c.interval);
  if (grade === 1) {
    return {
      ...c,
      state: "relearning",
      step: 0,
      lapses: c.lapses + 1,
      ease: round2(Math.max(MIN_EASE, c.ease - 0.2)),
      interval: clampInterval(ivl * LAPSE_FACTOR),
      due: now + RELEARN_STEPS[0] * MINUTE,
    };
  }
  const hard = clampInterval(Math.max(ivl + 1, ivl * HARD_FACTOR));
  const good = clampInterval(Math.max(hard + 1, ivl * c.ease));
  const easy = clampInterval(Math.max(good + 1, ivl * c.ease * EASY_BONUS));
  const interval = grade === 2 ? hard : grade === 3 ? good : easy;
  const ease = grade === 2 ? Math.max(MIN_EASE, c.ease - 0.15) : grade === 4 ? c.ease + 0.15 : c.ease;
  return { ...c, state: "review", step: 0, ease: round2(ease), interval, due: addDays(now, interval) };
}

/**
 * Human-readable wait for each answer button, e.g. { 1: "1 min", 3: "4 d" }.
 * @param {Schedule} s @param {number} now
 * @returns {Record<Grade, string>}
 */
export function previewIntervals(s, now) {
  /** @type {Record<Grade, string>} */
  const out = { 1: "", 2: "", 3: "", 4: "" };
  for (const g of /** @type {Grade[]} */ ([1, 2, 3, 4])) {
    const n = schedule(s, g, now);
    out[g] = n.state === "review" ? formatDays(n.interval) : formatWait(n.due - now);
  }
  return out;
}

/** @param {number} ms */
export function formatWait(ms) {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (ms < DAY) return `${Math.round(minutes / 60)} h`;
  return formatDays(Math.round(ms / DAY));
}

/** @param {number} days */
export function formatDays(days) {
  if (days < 30) return `${days} d`;
  if (days < 365) return `${trim(days / 30.4)} mo`;
  return `${trim(days / 365)} y`;
}

/** @param {number} x */
const trim = (x) => (x < 10 ? x.toFixed(1).replace(/\.0$/, "") : String(Math.round(x)));
