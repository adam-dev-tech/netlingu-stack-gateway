const express = require("express");

const { attachGuest, requireAccount } = require("../auth");
const { quizScope, canViewQuiz, isAdmin } = require("../access");
const { HttpError, integer, parseJson } = require("../util");

function mapQuestion(row) {
  return {
    id: Number(row.id),
    prompt: row.prompt,
    choices: parseJson(row.choices),
    explanation: row.explanation,
    tags: row.tags,
    correctIndex: Number(row.correct_index),
  };
}

function attemptTiming(db, attempt) {
  const quiz = db
    .prepare("SELECT mode, timed_minutes FROM quizzes WHERE id = ?")
    .get(attempt.quiz_id);
  const timedMinutes =
    quiz && quiz.mode === "exam" ? Number(quiz.timed_minutes || 0) : 0;
  return {
    timedMinutes,
    overtime: Boolean(
      timedMinutes &&
        Number(attempt.completed_at) >
          Number(attempt.started_at) + timedMinutes * 60 * 1000 + 60 * 1000,
    ),
  };
}

function loadAttemptResults(db, attempt, viewer) {
  if (!attempt) throw new HttpError(404, "Attempt not found");
  if (attempt.user_id !== viewer.id && !isAdmin(viewer)) {
    throw new HttpError(403, "You cannot view this attempt");
  }
  if (!attempt.completed_at) {
    throw new HttpError(409, "This attempt has not been submitted yet");
  }
  const rows = db
    .prepare(
      `SELECT qq.id, qq.prompt, qq.choices, qq.correct_index, qq.explanation, qq.tags,
              qa.selected_index, qa.correct
       FROM quiz_answers qa
       JOIN quiz_questions qq ON qq.id = qa.question_id
       WHERE qa.attempt_id = ?
       ORDER BY qq.order_index, qq.id`,
    )
    .all(attempt.id);
  return {
    attempt: {
      id: Number(attempt.id),
      quizId: Number(attempt.quiz_id),
      score: Number(attempt.score || 0),
      total: Number(attempt.total),
      startedAt: Number(attempt.started_at),
      completedAt: Number(attempt.completed_at),
      started_at: Number(attempt.started_at),
      completed_at: Number(attempt.completed_at),
      ...attemptTiming(db, attempt),
      percentage: attempt.total
        ? Math.round((Number(attempt.score || 0) / Number(attempt.total)) * 100)
        : 0,
    },
    questions: rows.map((row) => ({
      ...mapQuestion(row),
      selectedIndex:
        row.selected_index == null ? null : Number(row.selected_index),
      correct: Boolean(row.correct),
    })),
  };
}

module.exports = function quizRoutes({ db }) {
  const router = express.Router();
  router.use(attachGuest);

  router.get("/", (req, res) => {
    const scope = quizScope(req.user, "q");
    const rows = db
      .prepare(
        `SELECT q.id, q.owner_id, q.title, q.description, q.visibility, q.mode,
                q.timed_minutes, q.source, q.created_at,
                (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count,
                (SELECT count(*) FROM quiz_attempts a
                 WHERE a.quiz_id = q.id AND a.user_id = ? AND a.completed_at IS NOT NULL) AS attempt_count,
                (SELECT avg(a.score * 100.0 / a.total) FROM quiz_attempts a
                 WHERE a.quiz_id = q.id AND a.user_id = ? AND a.completed_at IS NOT NULL AND a.total > 0) AS average
         FROM quizzes q
         WHERE ${scope.sql}
         ORDER BY CASE q.visibility WHEN 'public' THEN 0 WHEN 'private' THEN 1 ELSE 2 END,
                  q.title COLLATE NOCASE`,
      )
      .all(req.user.id, req.user.id, ...scope.params);
    res.json({
      quizzes: rows.map((quiz) => ({
        ...quiz,
        id: Number(quiz.id),
        owner_id: quiz.owner_id == null ? null : Number(quiz.owner_id),
        mode: quiz.mode === "exam" ? "exam" : "quiz",
        timed_minutes: Number(quiz.timed_minutes || 0),
        question_count: Number(quiz.question_count),
        attempt_count: Number(quiz.attempt_count),
        average: quiz.average == null ? null : Math.round(Number(quiz.average)),
      })),
    });
  });

  router.get("/:id", (req, res) => {
    const quiz = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(req.params.id);
    if (!quiz || !canViewQuiz(req.user, quiz)) {
      throw new HttpError(404, "Quiz not found");
    }
    const count = Number(
      db
        .prepare("SELECT count(*) AS n FROM quiz_questions WHERE quiz_id = ?")
        .get(quiz.id).n,
    );
    const attempts = db
      .prepare(
        `SELECT id, score, total, started_at, completed_at
         FROM quiz_attempts
         WHERE quiz_id = ? AND user_id = ? AND completed_at IS NOT NULL
         ORDER BY completed_at DESC LIMIT 10`,
      )
      .all(quiz.id, req.user.id);
    res.json({
      quiz: {
        ...quiz,
        id: Number(quiz.id),
        owner_id: quiz.owner_id == null ? null : Number(quiz.owner_id),
        mode: quiz.mode === "exam" ? "exam" : "quiz",
        timed_minutes: Number(quiz.timed_minutes || 0),
        question_count: count,
      },
      attempts: attempts.map((attempt) => ({
        ...attempt,
        id: Number(attempt.id),
        score: Number(attempt.score || 0),
        total: Number(attempt.total),
        started_at: Number(attempt.started_at),
        completed_at: Number(attempt.completed_at),
      })),
    });
  });

  // Content-only question bank, including answer keys. Anonymous clients use
  // this to score attempts locally; nothing is written server-side.
  router.get("/:id/study", (req, res) => {
    const quiz = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(req.params.id);
    if (!quiz || !canViewQuiz(req.user, quiz)) {
      throw new HttpError(404, "Quiz not found");
    }
    const questions = db
      .prepare(
        "SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY order_index, id",
      )
      .all(quiz.id);
    res.json({
      quiz: {
        id: Number(quiz.id),
        title: quiz.title,
        description: quiz.description,
        mode: quiz.mode === "exam" ? "exam" : "quiz",
        timedMinutes: Number(quiz.timed_minutes || 0),
        questionCount: questions.length,
      },
      questions: questions.map(mapQuestion),
    });
  });

  router.post("/:id/attempts", requireAccount, (req, res) => {
    const quiz = db.prepare("SELECT * FROM quizzes WHERE id = ?").get(req.params.id);
    if (!quiz || !canViewQuiz(req.user, quiz)) {
      throw new HttpError(404, "Quiz not found");
    }
    const questions = db
      .prepare(
        "SELECT id, prompt, choices FROM quiz_questions WHERE quiz_id = ? ORDER BY order_index, id",
      )
      .all(quiz.id);
    if (questions.length === 0) {
      throw new HttpError(400, "This quiz has no questions");
    }
    const startedAt = Date.now();
    const result = db
      .prepare(
        "INSERT INTO quiz_attempts (quiz_id, user_id, started_at, total) VALUES (?, ?, ?, ?)",
      )
      .run(quiz.id, req.user.id, startedAt, questions.length);
    const timedMinutes = Number(quiz.timed_minutes || 0);
    res.status(201).json({
      attemptId: Number(result.lastInsertRowid),
      quiz: {
        id: Number(quiz.id),
        title: quiz.title,
        description: quiz.description,
        mode: quiz.mode === "exam" ? "exam" : "quiz",
        timedMinutes,
      },
      startedAt,
      deadlineAt: timedMinutes ? startedAt + timedMinutes * 60 * 1000 : null,
      questions: questions.map((question) => ({
        id: Number(question.id),
        prompt: question.prompt,
        choices: parseJson(question.choices),
      })),
    });
  });

  router.post("/attempts/:id/submit", requireAccount, (req, res) => {
    const attempt = db
      .prepare("SELECT * FROM quiz_attempts WHERE id = ?")
      .get(req.params.id);
    if (!attempt) throw new HttpError(404, "Attempt not found");
    if (Number(attempt.user_id) !== req.user.id) {
      throw new HttpError(403, "You cannot submit this attempt");
    }
    if (attempt.completed_at) {
      throw new HttpError(409, "This attempt was already submitted");
    }

    const submitted = req.body?.answers;
    const answerMap = new Map();
    if (Array.isArray(submitted)) {
      for (const answer of submitted) {
        if (!answer) continue;
        answerMap.set(
          String(answer.questionId ?? answer.question_id),
          answer.selectedIndex ?? answer.selected_index,
        );
      }
    } else if (submitted && typeof submitted === "object") {
      for (const [questionId, selected] of Object.entries(submitted)) {
        answerMap.set(String(questionId), selected);
      }
    }

    const questions = db
      .prepare(
        "SELECT id, correct_index FROM quiz_questions WHERE quiz_id = ? ORDER BY order_index, id",
      )
      .all(attempt.quiz_id);
    if (questions.length === 0) throw new HttpError(400, "This quiz has no questions");

    let score = 0;
    const insertAnswer = db.prepare(
      "INSERT INTO quiz_answers (attempt_id, question_id, selected_index, correct) VALUES (?, ?, ?, ?)",
    );
    db.exec("BEGIN");
    try {
      for (const question of questions) {
        const raw = answerMap.get(String(question.id));
        const selected =
          raw === undefined || raw === null || raw === ""
            ? null
            : Number(raw);
        const valid =
          selected !== null &&
          Number.isInteger(selected) &&
          selected >= 0 &&
          selected <= 7;
        const correct =
          valid && selected === Number(question.correct_index) ? 1 : 0;
        if (correct) score += 1;
        insertAnswer.run(
          attempt.id,
          question.id,
          valid ? selected : null,
          correct,
        );
      }
      db.prepare(
        "UPDATE quiz_attempts SET completed_at = ?, score = ?, total = ? WHERE id = ?",
      ).run(Date.now(), score, questions.length, attempt.id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    const updated = db
      .prepare("SELECT * FROM quiz_attempts WHERE id = ?")
      .get(attempt.id);
    res.json(loadAttemptResults(db, updated, req.user));
  });

  router.get("/attempts/:id", requireAccount, (req, res) => {
    const attempt = db
      .prepare("SELECT * FROM quiz_attempts WHERE id = ?")
      .get(req.params.id);
    res.json(loadAttemptResults(db, attempt, req.user));
  });

  return router;
};
