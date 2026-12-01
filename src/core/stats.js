/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Progress figures, worked out from cards and the review log.

import { addDays, dayKey, endOfDay, startOfDay } from "./time.js";

/** @typedef {import("./model.js").Card} Card */
/** @typedef {import("./model.js").Review} Review */
/** @typedef {{ day: string, start: number, answers: number, reviews: number, passed: number, rate: number | null }} DayStat */

/**
 * Days in a row with at least one review, ending today (or yesterday, so a
 * streak isn't lost before today's reviews are done).
 * @param {Review[]} reviews @param {number} now
 */
export function streak(reviews, now) {
  const days = new Set(reviews.map((r) => dayKey(r.time)));
  let day = days.has(dayKey(now)) ? startOfDay(now) : addDays(now, -1);
  let n = 0;
  while (days.has(dayKey(day))) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/**
 * Cards already studied that come due today, tomorrow, and within the next
 * seven days (today included). New cards aren't counted.
 * @param {Card[]} cards @param {number} now
 */
export function forecast(cards, now) {
  const today = endOfDay(now);
  const tomorrow = addDays(now, 2) - 1;
  const week = addDays(now, 7) - 1;
  const seen = cards.filter((c) => c.state !== "new");
  return {
    today: seen.filter((c) => c.due <= today).length,
    tomorrow: seen.filter((c) => c.due > today && c.due <= tomorrow).length,
    week: seen.filter((c) => c.due <= week).length,
  };
}

/**
 * Daily retention for the last `days` days: of answers to review cards (not
 * new or learning ones), the share that weren't Again.
 * @param {Review[]} reviews @param {number} now @param {number} [days]
 * @returns {DayStat[]}
 */
export function retentionSeries(reviews, now, days = 30) {
  const out = [];
  const from = addDays(now, -(days - 1));
  /** @type {Map<string, { answers: number, reviews: number, passed: number }>} */
  const byDay = new Map();
  for (const r of reviews) {
    if (r.time < from) continue;
    const k = dayKey(r.time);
    const e = byDay.get(k) ?? { answers: 0, reviews: 0, passed: 0 };
    e.answers++;
    if (r.prevState === "review") {
      e.reviews++;
      if (r.grade > 1) e.passed++;
    }
    byDay.set(k, e);
  }
  for (let i = 0; i < days; i++) {
    const start = addDays(from, i);
    const e = byDay.get(dayKey(start)) ?? { answers: 0, reviews: 0, passed: 0 };
    out.push({ day: dayKey(start), start, ...e, rate: e.reviews ? e.passed / e.reviews : null });
  }
  return out;
}

/** Overall retention over a series, or null with no reviews. @param {DayStat[]} series */
export function overallRetention(series) {
  const reviews = series.reduce((s, d) => s + d.reviews, 0);
  const passed = series.reduce((s, d) => s + d.passed, 0);
  return reviews ? passed / reviews : null;
}

/** Answers given today. @param {Review[]} reviews @param {number} now */
export function answeredToday(reviews, now) {
  const start = startOfDay(now);
  const end = endOfDay(now);
  return reviews.filter((r) => r.time >= start && r.time <= end).length;
}
