const DAY_MS = 24 * 60 * 60 * 1000;

const RATINGS = {
  0: "again",
  1: "hard",
  2: "good",
  3: "easy",
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Simplified SM-2 scheduling.
 *
 * @param {object} current {ease, interval_days, reps, lapses, state}
 * @param {number} rating 0=again, 1=hard, 2=good, 3=easy
 * @param {number} now epoch milliseconds
 */
function schedule(current, rating, now = Date.now()) {
  const base = current || {};
  let ease = Number(base.ease ?? 2.5);
  let interval = Number(base.interval_days ?? 0);
  let reps = Number(base.reps ?? 0);
  let lapses = Number(base.lapses ?? 0);
  let state = base.state || "new";

  if (!Number.isInteger(rating) || !(rating in RATINGS)) {
    throw new RangeError("rating must be 0, 1, 2, or 3");
  }

  if (rating === 0) {
    ease = clamp(ease - 0.2, 1.3, 3);
    interval = 0;
    reps = 0;
    lapses += 1;
    state = "learning";
  } else if (rating === 1) {
    ease = clamp(ease - 0.15, 1.3, 3);
    interval = Math.max(1, interval * 1.2);
    reps += 1;
    state = "review";
  } else if (rating === 2) {
    interval = interval > 0 ? interval * ease : 1;
    reps += 1;
    state = "review";
  } else {
    ease = clamp(ease + 0.15, 1.3, 3);
    interval = interval > 0 ? interval * ease * 1.3 : 4;
    reps += 1;
    state = "review";
  }

  interval = clamp(round(interval), 0, 365);
  const delayMs = rating === 0 ? 10 * 60 * 1000 : interval * DAY_MS;

  return {
    due_at: Math.round(now + delayMs),
    interval_days: interval,
    ease: round(ease),
    reps,
    lapses,
    state,
    last_rating: rating,
    last_reviewed_at: Math.round(now),
  };
}

module.exports = { schedule, RATINGS, DAY_MS };
