const express = require("express");

const { attachGuest, requireAccount } = require("../auth");
const {
  isAdmin,
  deckScope,
  canManageDeck,
  canViewDeck,
  labScope,
} = require("../access");
const { schedule } = require("../sm2");
const {
  text,
  optionalText,
  oneOf,
  integer,
  HttpError,
  startOfToday,
  computeStreak,
} = require("../util");

const VISIBILITIES = ["public", "private", "admin"];

function parseTags(value) {
  return String(value || "")
    .split(/[,\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 20)
    .join(",");
}

module.exports = function studyRoutes({ db }) {
  const router = express.Router();
  router.use(attachGuest);

  router.get("/dashboard", requireAccount, (req, res) => {
    const user = req.user;
    const now = Date.now();
    const scope = deckScope(user, "d");
    const labScopeValue = labScope(user, "l");

    const due = Number(
      db
        .prepare(
          `SELECT count(*) AS n
           FROM cards c
           JOIN decks d ON d.id = c.deck_id
           LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
           WHERE c.status = 'published' AND ${scope.sql}
             AND (p.due_at IS NULL OR p.due_at <= ?)`,
        )
        .get(user.id, ...scope.params, now).n,
    );

    const reviewedToday = Number(
      db
        .prepare(
          "SELECT count(*) AS n FROM card_progress WHERE user_id = ? AND last_reviewed_at >= ?",
        )
        .get(user.id, startOfToday(now)).n,
    );

    const quizStats = db
      .prepare(
        `SELECT count(*) AS attempts, avg(score * 100.0 / total) AS average
         FROM quiz_attempts
         WHERE user_id = ? AND completed_at IS NOT NULL AND total > 0`,
      )
      .get(user.id);

    const labTotals = db
      .prepare(
        `SELECT count(*) AS total,
                sum(CASE WHEN lp.status = 'completed' THEN 1 ELSE 0 END) AS completed
         FROM labs l
         LEFT JOIN lab_progress lp ON lp.lab_id = l.id AND lp.user_id = ?
         WHERE ${labScopeValue.sql}`,
      )
      .get(user.id, ...labScopeValue.params);

    const notesCount = Number(
      db.prepare("SELECT count(*) AS n FROM notes WHERE user_id = ?").get(user.id)
        .n,
    );

    const activityTimestamps = [
      ...db
        .prepare(
          "SELECT last_reviewed_at AS t FROM card_progress WHERE user_id = ? AND last_reviewed_at IS NOT NULL",
        )
        .all(user.id)
        .map((row) => Number(row.t)),
      ...db
        .prepare(
          "SELECT completed_at AS t FROM quiz_attempts WHERE user_id = ? AND completed_at IS NOT NULL",
        )
        .all(user.id)
        .map((row) => Number(row.t)),
      ...db
        .prepare(
          "SELECT updated_at AS t FROM lab_progress WHERE user_id = ? AND status != 'not_started'",
        )
        .all(user.id)
        .map((row) => Number(row.t)),
    ];

    const tagRows = db
      .prepare(
        `SELECT qq.tags AS tags, sum(qa.correct) AS correct, count(*) AS total
         FROM quiz_answers qa
         JOIN quiz_attempts a ON a.id = qa.attempt_id
         JOIN quiz_questions qq ON qq.id = qa.question_id
         WHERE a.user_id = ? AND a.completed_at IS NOT NULL AND qq.tags != ''
         GROUP BY qq.tags`,
      )
      .all(user.id);

    const topicMap = new Map();
    for (const row of tagRows) {
      for (const tag of String(row.tags).split(/[,\s]+/).filter(Boolean)) {
        const entry = topicMap.get(tag) || { tag, correct: 0, total: 0 };
        entry.correct += Number(row.correct);
        entry.total += Number(row.total);
        topicMap.set(tag, entry);
      }
    }
    const weakTopics = [...topicMap.values()]
      .filter((entry) => entry.total >= 3 && entry.correct / entry.total < 0.7)
      .map((entry) => ({
        tag: entry.tag,
        accuracy: Math.round((entry.correct / entry.total) * 100),
        total: entry.total,
      }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 5);

    const recentReviews = db
      .prepare(
        `SELECT c.front AS title, p.last_reviewed_at AS t, 'review' AS type
         FROM card_progress p
         JOIN cards c ON c.id = p.card_id
         WHERE p.user_id = ? AND p.last_reviewed_at IS NOT NULL
         ORDER BY p.last_reviewed_at DESC LIMIT 5`,
      )
      .all(user.id);
    const recentAttempts = db
      .prepare(
        `SELECT q.title AS title, a.completed_at AS t, 'quiz' AS type,
                a.score AS score, a.total AS total
         FROM quiz_attempts a
         JOIN quizzes q ON q.id = a.quiz_id
         WHERE a.user_id = ? AND a.completed_at IS NOT NULL
         ORDER BY a.completed_at DESC LIMIT 5`,
      )
      .all(user.id);
    const recentLabs = db
      .prepare(
        `SELECT l.title AS title, lp.updated_at AS t, 'lab' AS type, lp.status AS status
         FROM lab_progress lp
         JOIN labs l ON l.id = lp.lab_id
         WHERE lp.user_id = ? AND lp.status != 'not_started'
         ORDER BY lp.updated_at DESC LIMIT 5`,
      )
      .all(user.id);
    const recent = [...recentReviews, ...recentAttempts, ...recentLabs]
      .sort((a, b) => Number(b.t) - Number(a.t))
      .slice(0, 8)
      .map((row) => ({
        ...row,
        t: Number(row.t),
        score:
          row.type === "quiz" && row.total
            ? Math.round((Number(row.score) / Number(row.total)) * 100)
            : null,
      }));

    res.json({
      stats: {
        dueCards: due,
        reviewedToday,
        quizAverage:
          quizStats.average == null ? null : Math.round(Number(quizStats.average)),
        quizAttempts: Number(quizStats.attempts),
        labsTotal: Number(labTotals.total || 0),
        labsCompleted: Number(labTotals.completed || 0),
        notes: notesCount,
      },
      streak: computeStreak(activityTimestamps, now),
      weakTopics,
      recent,
    });
  });

  router.get("/decks", (req, res) => {
    const user = req.user;
    const scope = deckScope(user, "d");
    const now = Date.now();
    const rows = db
      .prepare(
        `SELECT d.id, d.owner_id, d.name, d.description, d.visibility, d.source, d.created_at,
                (SELECT count(*) FROM cards c WHERE c.deck_id = d.id AND c.status = 'published') AS card_count,
                (SELECT count(*) FROM cards c
                 JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
                 WHERE c.deck_id = d.id AND c.status = 'published'
                   AND (p.due_at IS NULL OR p.due_at <= ?)) AS due_count
         FROM decks d
         WHERE ${scope.sql}
         ORDER BY CASE d.visibility WHEN 'public' THEN 0 WHEN 'private' THEN 1 ELSE 2 END,
                  d.name COLLATE NOCASE`,
      )
      .all(user.id, now, ...scope.params);

    res.json({
      decks: rows.map((deck) => ({
        ...deck,
        id: Number(deck.id),
        owner_id: deck.owner_id == null ? null : Number(deck.owner_id),
        card_count: Number(deck.card_count),
        due_count: Number(deck.due_count),
        can_manage: canManageDeck(user, deck),
      })),
    });
  });

  router.post("/decks", requireAccount, (req, res) => {
    const user = req.user;
    const name = text(req.body?.name, { min: 1, max: 120, field: "name" });
    const description = optionalText(req.body?.description, {
      max: 1000,
      field: "description",
    });
    let visibility = "private";
    if (isAdmin(user) && req.body?.visibility) {
      visibility = oneOf(req.body.visibility, VISIBILITIES, "visibility");
    }
    const result = db
      .prepare(
        "INSERT INTO decks (owner_id, name, description, visibility, source, created_at) VALUES (?, ?, ?, ?, 'manual', ?)",
      )
      .run(user.id, name, description, visibility, Date.now());
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch("/decks/:id", requireAccount, (req, res) => {
    const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(req.params.id);
    if (!deck) throw new HttpError(404, "Deck not found");
    if (!canManageDeck(req.user, deck)) {
      throw new HttpError(403, "You cannot edit this deck");
    }
    const name =
      req.body?.name === undefined
        ? deck.name
        : text(req.body.name, { min: 1, max: 120, field: "name" });
    const description =
      req.body?.description === undefined
        ? deck.description
        : optionalText(req.body.description, { max: 1000, field: "description" });
    let visibility = deck.visibility;
    if (req.body?.visibility !== undefined) {
      visibility = oneOf(req.body.visibility, VISIBILITIES, "visibility");
      if (!isAdmin(req.user) && visibility !== "private") {
        throw new HttpError(403, "Only admins can publish a shared deck");
      }
    }
    db.prepare(
      "UPDATE decks SET name = ?, description = ?, visibility = ? WHERE id = ?",
    ).run(name, description, visibility, deck.id);
    res.json({ ok: true });
  });

  router.delete("/decks/:id", requireAccount, (req, res) => {
    const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(req.params.id);
    if (!deck) throw new HttpError(404, "Deck not found");
    if (!canManageDeck(req.user, deck)) {
      throw new HttpError(403, "You cannot delete this deck");
    }
    db.prepare("DELETE FROM decks WHERE id = ?").run(deck.id);
    res.json({ ok: true });
  });

  router.get("/decks/:id/cards", (req, res) => {
    const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(req.params.id);
    if (!deck || !canViewDeck(req.user, deck)) {
      throw new HttpError(404, "Deck not found");
    }
    const canManage = canManageDeck(req.user, deck);
    const statusClause = canManage ? "1 = 1" : "c.status = 'published'";
    const rows = db
      .prepare(
        `SELECT c.id, c.front, c.back, c.tags, c.status, c.created_at,
                p.due_at, p.interval_days, p.ease, p.reps, p.state
         FROM cards c
         LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
         WHERE c.deck_id = ? AND ${statusClause}
         ORDER BY c.id`,
      )
      .all(req.user.id, deck.id);
    res.json({
      deck: { ...deck, can_manage: canManage },
      cards: rows.map((card) => ({
        ...card,
        id: Number(card.id),
        due_at: card.due_at == null ? null : Number(card.due_at),
        interval_days: Number(card.interval_days || 0),
        ease: Number(card.ease || 2.5),
        reps: Number(card.reps || 0),
      })),
    });
  });

  router.post("/decks/:id/cards", requireAccount, (req, res) => {
    const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(req.params.id);
    if (!deck) throw new HttpError(404, "Deck not found");
    if (!canManageDeck(req.user, deck)) {
      throw new HttpError(403, "You cannot add cards to this deck");
    }
    const front = text(req.body?.front, { min: 1, max: 2000, field: "front" });
    const back = optionalText(req.body?.back, { max: 10000, field: "back" });
    const tags = parseTags(req.body?.tags);
    const status =
      req.body?.status === "draft" && isAdmin(req.user) ? "draft" : "published";
    const result = db
      .prepare(
        "INSERT INTO cards (deck_id, front, back, tags, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(deck.id, front, back, tags, status, req.user.id, Date.now());
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch("/cards/:id", requireAccount, (req, res) => {
    const card = db
      .prepare(
        `SELECT c.*, d.owner_id, d.visibility AS deck_visibility
         FROM cards c JOIN decks d ON d.id = c.deck_id WHERE c.id = ?`,
      )
      .get(req.params.id);
    if (!card) throw new HttpError(404, "Card not found");
    if (!canManageDeck(req.user, card)) {
      throw new HttpError(403, "You cannot edit this card");
    }
    const front =
      req.body?.front === undefined
        ? card.front
        : text(req.body.front, { min: 1, max: 2000, field: "front" });
    const back =
      req.body?.back === undefined
        ? card.back
        : optionalText(req.body.back, { max: 10000, field: "back" });
    const tags =
      req.body?.tags === undefined ? card.tags : parseTags(req.body.tags);
    let status = card.status;
    if (req.body?.status !== undefined) {
      status = oneOf(req.body.status, ["draft", "published"], "status");
    }
    db.prepare(
      "UPDATE cards SET front = ?, back = ?, tags = ?, status = ? WHERE id = ?",
    ).run(front, back, tags, status, card.id);
    res.json({ ok: true });
  });

  router.delete("/cards/:id", requireAccount, (req, res) => {
    const card = db
      .prepare(
        `SELECT c.id, d.owner_id FROM cards c JOIN decks d ON d.id = c.deck_id WHERE c.id = ?`,
      )
      .get(req.params.id);
    if (!card) throw new HttpError(404, "Card not found");
    if (!canManageDeck(req.user, card)) {
      throw new HttpError(403, "You cannot delete this card");
    }
    db.prepare("DELETE FROM cards WHERE id = ?").run(card.id);
    res.json({ ok: true });
  });

  // Content-only card list. Anonymous clients use it to build their review
  // queue from progress stored in the browser.
  router.get("/review/cards", (req, res) => {
    const scope = deckScope(req.user, "d");
    const rows = db
      .prepare(
        `SELECT c.id, c.front, c.back, c.tags, c.deck_id, d.name AS deck_name
         FROM cards c
         JOIN decks d ON d.id = c.deck_id
         WHERE c.status = 'published' AND ${scope.sql}
         ORDER BY c.id`,
      )
      .all(...scope.params);
    res.json({
      cards: rows.map((card) => ({
        ...card,
        id: Number(card.id),
        deck_id: Number(card.deck_id),
      })),
    });
  });

  router.get("/review/queue", requireAccount, (req, res) => {
    const user = req.user;
    const now = Date.now();
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(req.query.limit || "20", 10) || 20),
    );
    const scope = deckScope(user, "d");
    const cards = db
      .prepare(
        `SELECT c.id, c.front, c.back, c.tags, c.deck_id, d.name AS deck_name,
                p.due_at, p.interval_days, p.ease, p.reps, p.state
         FROM cards c
         JOIN decks d ON d.id = c.deck_id
         LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
         WHERE c.status = 'published' AND ${scope.sql}
           AND (p.due_at IS NULL OR p.due_at <= ?)
         ORDER BY CASE WHEN p.due_at IS NULL THEN 0 ELSE p.due_at END, c.id
         LIMIT ?`,
      )
      .all(user.id, ...scope.params, now, limit);
    const total = Number(
      db
        .prepare(
          `SELECT count(*) AS n
           FROM cards c
           JOIN decks d ON d.id = c.deck_id
           LEFT JOIN card_progress p ON p.card_id = c.id AND p.user_id = ?
           WHERE c.status = 'published' AND ${scope.sql}
             AND (p.due_at IS NULL OR p.due_at <= ?)`,
        )
        .get(user.id, ...scope.params, now).n,
    );
    res.json({
      cards: cards.map((card) => ({
        ...card,
        id: Number(card.id),
        deck_id: Number(card.deck_id),
        ease: Number(card.ease || 2.5),
        interval_days: Number(card.interval_days || 0),
        reps: Number(card.reps || 0),
      })),
      dueTotal: total,
    });
  });

  router.post("/review/:cardId", requireAccount, (req, res) => {
    const rating = integer(req.body?.rating, {
      min: 0,
      max: 3,
      field: "rating",
    });
    const card = db
      .prepare(
        `SELECT c.*, d.visibility AS deck_visibility, d.owner_id AS deck_owner
         FROM cards c JOIN decks d ON d.id = c.deck_id
         WHERE c.id = ?`,
      )
      .get(req.params.cardId);
    if (
      !card ||
      !canViewDeck(req.user, {
        visibility: card.deck_visibility,
        owner_id: card.deck_owner,
      }) ||
      card.status !== "published"
    ) {
      throw new HttpError(404, "Card not found");
    }
    const current = db
      .prepare(
        "SELECT * FROM card_progress WHERE user_id = ? AND card_id = ?",
      )
      .get(req.user.id, card.id);
    const next = schedule(current || {}, rating);
    db.prepare(
      `INSERT INTO card_progress
       (user_id, card_id, due_at, interval_days, ease, reps, lapses, state, last_rating, last_reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, card_id) DO UPDATE SET
         due_at = excluded.due_at,
         interval_days = excluded.interval_days,
         ease = excluded.ease,
         reps = excluded.reps,
         lapses = excluded.lapses,
         state = excluded.state,
         last_rating = excluded.last_rating,
         last_reviewed_at = excluded.last_reviewed_at`,
    ).run(
      req.user.id,
      card.id,
      next.due_at,
      next.interval_days,
      next.ease,
      next.reps,
      next.lapses,
      next.state,
      next.last_rating,
      next.last_reviewed_at,
    );
    res.json(next);
  });

  return router;
};
