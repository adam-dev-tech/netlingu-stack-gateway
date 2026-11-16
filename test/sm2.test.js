const { test } = require("node:test");
const assert = require("node:assert/strict");

const { schedule, DAY_MS } = require("../src/sm2");

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

test("new card rated good enters review with a one-day interval", () => {
  const next = schedule({}, 2, NOW);
  assert.equal(next.interval_days, 1);
  assert.equal(next.reps, 1);
  assert.equal(next.lapses, 0);
  assert.equal(next.state, "review");
  assert.equal(next.last_rating, 2);
  assert.equal(next.due_at, NOW + DAY_MS);
});

test("again resets the interval and records a lapse", () => {
  const current = {
    ease: 2.5,
    interval_days: 12,
    reps: 4,
    lapses: 0,
    state: "review",
  };
  const next = schedule(current, 0, NOW);
  assert.equal(next.interval_days, 0);
  assert.equal(next.reps, 0);
  assert.equal(next.lapses, 1);
  assert.equal(next.state, "learning");
  assert.equal(next.ease, 2.3);
  assert.equal(next.due_at, NOW + 10 * 60 * 1000);
});

test("good multiplies the interval by ease", () => {
  const current = {
    ease: 2.5,
    interval_days: 10,
    reps: 3,
    lapses: 0,
    state: "review",
  };
  const next = schedule(current, 2, NOW);
  assert.equal(next.interval_days, 25);
  assert.equal(next.ease, 2.5);
  assert.equal(next.reps, 4);
});

test("easy grows ease and boosts the interval", () => {
  const current = {
    ease: 2.5,
    interval_days: 10,
    reps: 3,
    lapses: 0,
    state: "review",
  };
  const next = schedule(current, 3, NOW);
  assert.equal(next.ease, 2.65);
  assert.equal(next.interval_days, 34.45);
  assert.equal(next.reps, 4);
});

test("hard shrinks ease and grows the interval slowly", () => {
  const current = {
    ease: 2.5,
    interval_days: 10,
    reps: 3,
    lapses: 0,
    state: "review",
  };
  const next = schedule(current, 1, NOW);
  assert.equal(next.ease, 2.35);
  assert.equal(next.interval_days, 12);
  assert.equal(next.reps, 4);
});

test("easy on a new card schedules four days", () => {
  const next = schedule({}, 3, NOW);
  assert.equal(next.interval_days, 4);
  assert.equal(next.ease, 2.65);
  assert.equal(next.due_at, NOW + 4 * DAY_MS);
});

test("intervals clamp to one year", () => {
  const next = schedule(
    { ease: 3, interval_days: 340, reps: 9, lapses: 0, state: "review" },
    3,
    NOW,
  );
  assert.equal(next.interval_days, 365);
});

test("ease clamps to its bounds", () => {
  const low = schedule(
    { ease: 1.3, interval_days: 5, reps: 1, lapses: 0, state: "review" },
    0,
    NOW,
  );
  assert.equal(low.ease, 1.3);

  const high = schedule(
    { ease: 3, interval_days: 5, reps: 1, lapses: 0, state: "review" },
    3,
    NOW,
  );
  assert.equal(high.ease, 3);
});

test("invalid ratings are rejected", () => {
  assert.throws(() => schedule({}, 4, NOW), RangeError);
  assert.throws(() => schedule({}, -1, NOW), RangeError);
  assert.throws(() => schedule({}, "2", NOW), RangeError);
});
